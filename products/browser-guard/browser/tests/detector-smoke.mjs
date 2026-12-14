/*
 * Unit-level check of the detector against the fixture corpus, without a browser.
 * Verifies extraction (especially DOCX/PDF) and redaction quality.
 *
 *   node browser/tests/detector-smoke.mjs
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

// The detector is a classic script (it registers on the global object); load it
// the same way the extension does instead of pretending it is an ES module.
const source = await readFile(join(here, '..', 'extension', 'src', 'core', 'detector.js'), 'utf8');
const sandbox = { self: {} };
sandbox.self.self = sandbox.self;
new Function('self', 'module', source)(sandbox.self, { exports: {} });
const D = sandbox.self.PromptVeil && sandbox.self.PromptVeil.detector;
if (!D) throw new Error('detector.js did not register PromptVeil.detector');

const fixtures = [
  'clean.txt', 'secret.txt', 'clean.csv', 'secret.csv', 'clean.json', 'secret.json',
  'clean.docx', 'secret.docx', 'secret.pdf', 'secret-compressed.pdf',
  'random.bin', 'pixel.png', 'large.txt', 'secret-large.txt'
];

const config = { ...D.DEFAULT_CONFIG };
let failures = 0;

for (const name of fixtures) {
  const data = await readFile(join(here, '..', '..', 'test-data', name));
  const file = new File([data], name, { type: guessType(name) });
  const verdict = await D.inspectFile(file, config);
  const total = verdict.hits.length;
  const ruleList = verdict.summary.map((r) => `${r.ruleId}×${r.count}`).join(', ') || '—';

  // Redaction must remove every raw hit value but keep the surrounding text.
  let redactionOk = 'n/a';
  if (verdict.sanitizable) {
    const sanitized = D.redactText(verdict.text, verdict.hits);
    const leaked = verdict.hits.some((h) => sanitized.includes(h.text));
    redactionOk = leaked ? 'LEAK' : 'ok';
    if (leaked) failures++;
  }

  console.log(
    `${name.padEnd(22)} kind=${String(verdict.kind).padEnd(7)} ` +
      `inspectable=${String(verdict.inspectable).padEnd(5)} hits=${String(total).padEnd(2)} ` +
      `redact=${redactionOk} ${ruleList}`
  );
  if (verdict.reason) console.log(`${' '.repeat(22)} reason=${verdict.reason}`);
}

// CSV structural integrity after redaction.
{
  const data = await readFile(join(here, '..', '..', 'test-data', 'secret.csv'), 'utf8');
  const file = new File([data], 'secret.csv', { type: 'text/csv' });
  const verdict = await D.inspectFile(file, config);
  const sanitized = D.redactText(verdict.text, verdict.hits);
  const before = verdict.text.trim().split('\n').map((l) => l.split(',').length);
  const after = sanitized.trim().split('\n').map((l) => l.split(',').length);
  const sameShape = before.length === after.length && before.every((n, i) => n === after[i]);
  console.log(`\nCSV shape preserved: ${sameShape} (${before.length} rows)`);
  if (!sameShape) failures++;
}

// JSON structural integrity after redaction.
{
  const data = await readFile(join(here, '..', '..', 'test-data', 'secret.json'), 'utf8');
  const file = new File([data], 'secret.json', { type: 'application/json' });
  const verdict = await D.inspectFile(file, config);
  const sanitized = D.redactText(verdict.text, verdict.hits);
  let parses = false;
  try {
    JSON.parse(sanitized);
    parses = true;
  } catch (_) {
    parses = false;
  }
  console.log(`JSON parses after redaction: ${parses}`);
  if (!parses) failures++;
}

// DOCX text extraction must actually surface the secret.
{
  const data = await readFile(join(here, '..', '..', 'test-data', 'secret.docx'));
  const file = new File([data], 'secret.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });
  const verdict = await D.inspectFile(file, config);
  const found = verdict.hits.some((h) => h.ruleId === 'openai-key');
  console.log(`DOCX secret extracted: ${found}`);
  if (!found) failures++;
}

// Clean fixtures must produce zero hits.
for (const name of ['clean.txt', 'clean.csv', 'clean.json', 'clean.docx']) {
  const data = await readFile(join(here, '..', '..', 'test-data', name));
  const verdict = await D.inspectFile(new File([data], name, { type: guessType(name) }), config);
  if (verdict.hits.length) {
    console.log(`FALSE POSITIVE on ${name}: ${verdict.hits.length} hits`);
    failures++;
  }
}

function guessType(name) {
  if (name.endsWith('.json')) return 'application/json';
  if (name.endsWith('.csv')) return 'text/csv';
  if (name.endsWith('.txt')) return 'text/plain';
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  return 'application/octet-stream';
}

console.log(failures === 0 ? '\nAll detector checks passed.' : `\n${failures} detector check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
