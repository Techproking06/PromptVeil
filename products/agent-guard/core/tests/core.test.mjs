/*
 * Core unit tests: config, detector, policy, audit, vault.
 *
 *   node core/tests/core.test.mjs
 *
 * No browser, no network. Fixtures are the same corpus the browser suite uses.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', '..');
const pv = (await import('../esm/index.mjs')).default;
const { config, detector, policy, audit, vault } = pv;

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (err) {
    failures.push({ name, error: err });
    console.log(`FAIL ${name}\n     ${err && err.message}`);
  }
}

async function testAsync(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (err) {
    failures.push({ name, error: err });
    console.log(`FAIL ${name}\n     ${err && err.message}`);
  }
}

function memoryArea() {
  const data = new Map();
  return {
    async get(key) {
      if (typeof key === 'string') return data.has(key) ? { [key]: data.get(key) } : {};
      const out = {};
      for (const [k, v] of data) out[k] = v;
      return out;
    },
    async set(patch) {
      for (const [k, v] of Object.entries(patch || {})) data.set(k, v);
    },
    async remove(key) {
      data.delete(key);
    },
    raw: data
  };
}

const SECRET = 'sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ012345';
const CFG = config.normalize(null);

// ---------------------------------------------------------------- detector

test('detector finds an OpenAI key', () => {
  const hits = detector.scanText(`token ${SECRET} end`, CFG);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].ruleId, 'openai-key');
});

test('redaction removes the raw value and keeps prose', () => {
  const text = `before ${SECRET} after`;
  const hits = detector.scanText(text, CFG);
  const redacted = detector.redactText(text, hits);
  assert.ok(!redacted.includes(SECRET));
  assert.ok(redacted.includes('before'));
  assert.ok(redacted.includes('after'));
  assert.ok(redacted.includes('[REDACTED:openai-key]'));
});

test('hit cap is exact (off-by-one regression)', () => {
  const cfg = config.normalize({ maxHitsPerRule: 3 });
  const text = Array.from({ length: 10 }, (_, i) => `sk-${'a'.repeat(20)}${i}`).join('\n');
  const hits = detector.scanText(text, cfg);
  assert.equal(hits.filter((h) => h.ruleId === 'openai-key').length, 3);
});

test('overlapping matches collapse to the more severe rule', () => {
  const text = `api_key = ${SECRET}`;
  const hits = detector.scanText(text, CFG);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].ruleId, 'openai-key');
});

test('summarize never exposes values', () => {
  const hits = detector.scanText(`x ${SECRET} y`, CFG);
  const summary = detector.summarize(hits);
  const serialized = JSON.stringify(summary);
  assert.ok(!serialized.includes(SECRET));
  assert.equal(summary[0].ruleId, 'openai-key');
  assert.equal(summary[0].count, 1);
});

// ------------------------------------------- detector: shapes + exclusions

test('anthropic-shaped key classifies as anthropic-key, never openai-key', () => {
  const hits = detector.scanText(`key sk-ant-${'Ab1_'.repeat(8)} end`, CFG);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].ruleId, 'anthropic-key');
  // A nested proj- inside the anthropic tail must not flip classification.
  const nested = detector.scanText('sk-ant-proj-' + 'C'.repeat(24), CFG);
  assert.equal(nested.length, 1);
  assert.equal(nested[0].ruleId, 'anthropic-key');
});

test('openai prefixes classify as openai-key (proj/svcacct/admin/bare)', () => {
  for (const value of [
    'sk-proj-' + 'D'.repeat(28),
    'sk-svcacct-' + 'E'.repeat(28),
    'sk-admin-' + 'F'.repeat(28),
    'sk-' + 'G'.repeat(28)
  ]) {
    const hits = detector.scanText(`v ${value} end`, CFG);
    assert.equal(hits.length, 1, value.slice(0, 12));
    assert.equal(hits[0].ruleId, 'openai-key', value.slice(0, 12));
  }
});

test('short prefixed tails match neither openai nor anthropic', () => {
  for (const value of [
    'sk-proj-' + 'H'.repeat(19),
    'sk-svcacct-' + 'H'.repeat(19),
    'sk-admin-' + 'H'.repeat(19),
    'sk-ant-' + 'H'.repeat(19),
    'sk-' + 'H'.repeat(19)
  ]) {
    assert.equal(detector.scanText(`v ${value} end`, CFG).length, 0, value.slice(0, 12));
  }
});

test('exact placeholder exclusions suppress the five approved values', () => {
  const cases = [
    'docs example: sk-' + 'X'.repeat(20) + ' end',
    'docs example: AKIAIOSFODNN7EXAMPLE end',
    'token ghp_' + 'X'.repeat(36) + ' end',
    'client_secret = your-secret-here-now end',
    'api_key = CHANGE_ME_PLEASE_ROTATE end'
  ];
  for (const text of cases) {
    assert.equal(detector.scanText(text, CFG).length, 0, text.slice(0, 24));
  }
});

test('generic exclusions cover quoted and whitespace variants', () => {
  const cases = [
    'password="CHANGE_ME_PLEASE_ROTATE"',
    "password = 'your-secret-here-now'",
    'api_key:  your-secret-here-now',
    'secret=your-secret-here-now',
    'passwd : "CHANGE_ME_PLEASE_ROTATE"'
  ];
  for (const text of cases) {
    assert.equal(detector.scanText(text, CFG).length, 0, text);
  }
});

test('near-miss values around the exclusions still flag', () => {
  const providerCases = [
    ['sk-' + 'X'.repeat(19) + 'A', 'openai-key'],
    ['sk-' + 'X'.repeat(21), 'openai-key'],
    ['AKIAIOSFODNN7EXAMPLF', 'aws-access-key'],
    ['ghp_' + 'X'.repeat(35) + 'A', 'github-token'],
    ['ghp_' + 'X'.repeat(37), 'github-token']
  ];
  for (const [value, ruleId] of providerCases) {
    const hits = detector.scanText(`v ${value} end`, CFG);
    assert.equal(hits.length, 1, value.slice(0, 16));
    assert.equal(hits[0].ruleId, ruleId, value.slice(0, 16));
  }
  for (const text of [
    'api_key = your-secret-here-now2 end',
    'api_key = CHANGE_ME_PLEASE_ROTATF end'
  ]) {
    const hits = detector.scanText(text, CFG);
    assert.equal(hits.length, 1, text);
    assert.equal(hits[0].ruleId, 'generic-secret-assignment', text);
  }
});

test('low-entropy format-valid keys still flag (no entropy gate)', () => {
  assert.equal(detector.scanText('sk-' + 'a'.repeat(32), CFG)[0].ruleId, 'openai-key');
  assert.equal(detector.scanText('AKIA' + 'A'.repeat(16), CFG)[0].ruleId, 'aws-access-key');
  assert.equal(detector.scanText('ghp_' + 'A'.repeat(36), CFG)[0].ruleId, 'github-token');
});

test('correcthorsebatterystaple is not excluded (may be a real password)', () => {
  const hits = detector.scanText('password = correcthorsebatterystaple end', CFG);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].ruleId, 'generic-secret-assignment');
});

test('excluded hits do not suppress overlapping legitimate findings', () => {
  // OpenAI placeholder excluded, but the wrapping assignment still flags.
  const wrapped = detector.scanText('api_key = sk-' + 'X'.repeat(20) + ' end', CFG);
  assert.equal(wrapped.length, 1);
  assert.equal(wrapped[0].ruleId, 'generic-secret-assignment');

  const wrappedAws = detector.scanText('password = AKIAIOSFODNN7EXAMPLE end', CFG);
  assert.equal(wrappedAws.length, 1);
  assert.equal(wrappedAws[0].ruleId, 'generic-secret-assignment');

  // An excluded placeholder next to a real key leaves the real key intact.
  const mixed = detector.scanText(
    `docs sk-${'X'.repeat(20)} real sk-proj-${'Q'.repeat(32)} done`,
    CFG
  );
  assert.equal(mixed.length, 1);
  assert.equal(mixed[0].ruleId, 'openai-key');
});

test('exclusions apply with the email rule enabled too', () => {
  const cfg = config.normalize({ enableEmailRule: true });
  const hits = detector.scanText('mail a@b.example.org placeholder sk-' + 'X'.repeat(20), cfg);
  assert.deepEqual(hits.map((h) => h.ruleId), ['email']);
});

await testAsync('exclusions apply in file inspection too', async () => {
  const text = [
    'docs example: sk-' + 'X'.repeat(20),
    'key AKIAIOSFODNN7EXAMPLE',
    'token ghp_' + 'X'.repeat(36),
    'api_key = your-secret-here-now',
    'real: sk-proj-' + 'R'.repeat(32)
  ].join('\n');
  const verdict = await detector.inspectFile(
    new File([text], 'notes.txt', { type: 'text/plain' }),
    CFG
  );
  assert.equal(verdict.hits.length, 1);
  assert.equal(verdict.hits[0].ruleId, 'openai-key');
});

// ------------------------------------------------------------------ config

test('config fills defaults', () => {
  const cfg = config.normalize({});
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.failClosed, true);
  assert.equal(cfg.policy.sensitiveAction, 'block');
  assert.equal(cfg.vault.enabled, false);
  assert.deepEqual(cfg.networkPatterns, config.DEFAULTS.networkPatterns);
});

test('config drops unknown keys and legacy override', () => {
  const cfg = config.normalize({ allowOverride: true, evil: 'x', enabled: 'yes' });
  assert.equal('allowOverride' in cfg, false);
  assert.equal('evil' in cfg, false);
  assert.equal(cfg.enabled, true, 'non-boolean falls back to default');
});

test('config clamps size and rejects broken custom rules', () => {
  const cfg = config.normalize({
    maxInspectBytes: 999999999,
    customRules: [
      { id: 'ok', pattern: 'abc', flags: 'g' },
      { id: 'bad', pattern: '([', flags: 'g' }
    ]
  });
  assert.equal(cfg.maxInspectBytes, config.MAX_INSPECT_CEILING);
  assert.equal(cfg.customRules.length, 1);
  assert.equal(cfg.customRules[0].id, 'ok');
});

test('config validates sensitiveAction and minSeverity', () => {
  const cfg = config.normalize({ policy: { sensitiveAction: 'destroy', minSeverity: 'nope' } });
  assert.equal(cfg.policy.sensitiveAction, 'block');
  assert.equal(cfg.policy.minSeverity, 'low');
});

// ------------------------------------------------------------------ policy

test('policy blocks sensitive content on a file surface', () => {
  const hits = detector.scanText(SECRET, CFG);
  const d = policy.decide({ hits, inspectable: true, surface: 'browser.dom.file', config: CFG });
  assert.equal(d.action, 'block');
  assert.equal(d.reason, 'sensitive-content');
  assert.equal(d.hardBlock, true);
});

test('policy redacts only when asked and the surface supports it', () => {
  const cfg = config.normalize({ policy: { sensitiveAction: 'redact' } });
  const hits = detector.scanText(SECRET, cfg);
  const file = policy.decide({ hits, inspectable: true, surface: 'browser.dom.file', config: cfg });
  const net = policy.decide({ hits, inspectable: true, surface: 'browser.network', config: cfg });
  assert.equal(file.action, 'redact');
  assert.equal(net.action, 'block', 'network cannot rewrite a body');
});

test('policy honours minSeverity', () => {
  const cfg = config.normalize({ policy: { minSeverity: 'high' }, enableEmailRule: true });
  const email = detector.scanText('someone@example.com', cfg);
  assert.ok(email.length > 0, 'detector still reports the low-severity match');
  const d = policy.decide({ hits: email, inspectable: true, surface: 'browser.dom.file', config: cfg });
  assert.equal(d.action, 'allow');
});

test('policy fails closed for uninspectable content', () => {
  const cfg = config.normalize({ failClosed: true });
  const blocked = policy.decide({ hits: [], inspectable: false, surface: 'browser.dom.file', config: cfg });
  assert.equal(blocked.action, 'block');
  assert.equal(blocked.reason, 'not-inspectable');

  const permissive = policy.decide({
    hits: [],
    inspectable: false,
    surface: 'browser.dom.file',
    config: config.normalize({ failClosed: false })
  });
  assert.equal(permissive.action, 'allow');
  assert.equal(permissive.reason, 'uninspectable-allowed');
});

test('one sensitive file blocks the whole batch', () => {
  const clean = { inspectable: true, hits: [] };
  const dirty = { inspectable: true, hits: detector.scanText(SECRET, CFG) };
  assert.equal(policy.decideFiles([clean, clean], 'browser.dom.file', CFG).action, 'allow');
  assert.equal(policy.decideFiles([clean, dirty], 'browser.dom.file', CFG).action, 'block');
});

test('network decision reports a stable reason', () => {
  const hits = detector.scanText(SECRET, CFG);
  const d = policy.decide({
    hits,
    inspectable: true,
    surface: 'browser.network',
    config: CFG,
    canRedact: false
  });
  assert.equal(d.action, 'block');
  assert.equal(d.reason, 'sensitive-content');
});

// ------------------------------------------------------------------- audit

test('audit drops every non-allowlisted key', () => {
  const clean = audit.sanitize(
    {
      ts: 1,
      layer: 'dom',
      kind: 'change',
      outcome: 'blocked',
      raw: SECRET,
      text: SECRET,
      value: SECRET,
      body: SECRET,
      preview: SECRET
    },
    CFG
  );
  const serialized = JSON.stringify(clean);
  assert.ok(!serialized.includes(SECRET));
  assert.equal('raw' in clean, false);
  assert.equal('text' in clean, false);
  assert.equal('value' in clean, false);
  assert.equal('body' in clean, false);
});

test('audit strips URL query strings and fragments', () => {
  const url = audit.sanitizeUrl('https://chatgpt.com/c/abc?token=' + SECRET + '#frag', CFG);
  assert.ok(!url.includes(SECRET));
  assert.ok(!url.includes('?'));
  assert.ok(!url.includes('#'));
  assert.ok(url.includes('/c/abc'));
});

test('audit scrubs secrets out of file names and keeps the basename', () => {
  const name = audit.sanitizeName('C:\\Users\\me\\' + SECRET + '.txt', CFG);
  assert.ok(!name.includes(SECRET));
  assert.ok(!name.includes('Users'));
  assert.ok(name.endsWith('.txt'));
});

test('audit scrubs secrets out of reasons', () => {
  const clean = audit.sanitize({ ts: 1, reason: 'failed for ' + SECRET, rules: [] }, CFG);
  assert.ok(!JSON.stringify(clean).includes(SECRET));
});

test('audit caps runaway strings', () => {
  const clean = audit.sanitize({ ts: 1, reason: 'x'.repeat(5000) }, CFG);
  assert.ok(clean.reason.length <= 200);
});

test('audit store appends, lists and clears', async () => {
  const area = memoryArea();
  const store = audit.createStore({ area, key: 'events', limit: 3, config: CFG });
  for (let i = 0; i < 5; i++) {
    await store.append({ ts: i, layer: 'dom', outcome: 'blocked', url: 'https://x.test/a?k=' + SECRET });
  }
  const list = await store.list();
  assert.equal(list.length, 3, 'ring buffer limit');
  assert.equal(list[0].ts, 4, 'newest first');
  assert.ok(!JSON.stringify(list).includes(SECRET));

  const exported = await store.export();
  assert.equal(exported.schema, 'promptveil.audit/1');
  assert.equal(exported.count, 3);

  await store.clear();
  assert.equal((await store.list()).length, 0);
});

// ------------------------------------------------------------------- vault

await testAsync('vault round-trips a value through AES-GCM', async () => {
  const area = memoryArea();
  vault.configure({ storage: area, namespace: 'test:roundtrip', maxEntries: 10, resetKey: true });
  await vault.clear();
  const token = await vault.put(SECRET, 'openai-key');
  assert.match(token, vault.TOKEN_PATTERN);
  assert.equal(await vault.get(token), SECRET);

  const stored = JSON.stringify([...area.raw.entries()]);
  assert.ok(!stored.includes(SECRET), 'ciphertext at rest must not contain plaintext');
});

await testAsync('vault returns null for unknown and malformed tokens', async () => {
  vault.configure({ storage: memoryArea(), namespace: 'test:unknown', maxEntries: 10, resetKey: true });
  assert.equal(await vault.get('PVT-aaaaaaaaaaaa'), null);
  assert.equal(await vault.get('not-a-token'), null);
  assert.equal(await vault.get(null), null);
});

await testAsync('vault detects tampered ciphertext', async () => {
  const area = memoryArea();
  vault.configure({ storage: area, namespace: 'test:tamper', maxEntries: 10, resetKey: true });
  const token = await vault.put(SECRET, 'openai-key');
  const items = area.raw.get('test:tamper:items');
  const item = items[token];
  const bytes = Buffer.from(item.ct, 'base64');
  bytes[0] ^= 0xff;
  item.ct = bytes.toString('base64');
  area.raw.set('test:tamper:items', items);
  assert.equal(await vault.get(token), null, 'GCM tag must reject modified ciphertext');
});

await testAsync('vault evicts oldest entries over the cap', async () => {
  const area = memoryArea();
  vault.configure({ storage: area, namespace: 'test:cap', maxEntries: 2, resetKey: true });
  const a = await vault.put('a', 't');
  await new Promise((r) => setTimeout(r, 5));
  const b = await vault.put('b', 't');
  await new Promise((r) => setTimeout(r, 5));
  const c = await vault.put('c', 't');
  assert.equal(await vault.count(), 2);
  assert.equal(await vault.get(a), null);
  assert.equal(await vault.get(b), 'b');
  assert.equal(await vault.get(c), 'c');
});

await testAsync('vault clear removes ciphertext and key', async () => {
  const area = memoryArea();
  vault.configure({ storage: area, namespace: 'test:clear', maxEntries: 5, resetKey: true });
  await vault.put(SECRET, 'x');
  await vault.clear();
  assert.equal(await vault.count(), 0);
  assert.equal(area.raw.has('test:clear:key'), false);
  assert.equal(area.raw.has('test:clear:items'), false);
});

await testAsync('vault list never exposes values', async () => {
  vault.configure({ storage: memoryArea(), namespace: 'test:list', maxEntries: 5, resetKey: true });
  await vault.put(SECRET, 'openai-key');
  const entries = await vault.list();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].tag, 'openai-key');
  assert.ok(!JSON.stringify(entries).includes(SECRET));
});

// ----------------------------------------------------------------- fixtures

const fixtures = [
  'clean.txt', 'secret.txt', 'clean.csv', 'secret.csv', 'clean.json', 'secret.json',
  'clean.docx', 'secret.docx', 'secret.pdf', 'secret-compressed.pdf',
  'random.bin', 'pixel.png', 'large.txt', 'secret-large.txt'
];

function guessType(name) {
  if (name.endsWith('.json')) return 'application/json';
  if (name.endsWith('.csv')) return 'text/csv';
  if (name.endsWith('.txt')) return 'text/plain';
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  return 'application/octet-stream';
}

const CLEAN_FIXTURES = new Set(['clean.txt', 'clean.csv', 'clean.json', 'clean.docx', 'large.txt']);
const OPAQUE_FIXTURES = new Set([
  'random.bin',
  'pixel.png',
  'secret-compressed.pdf',
  // Oversize: past the 5 MB inspection ceiling, so blocked by policy, not by
  // detection. This is the D15 case.
  'secret-large.txt'
]);

await testAsync('fixtures: clean files have no hits, secret files do', async () => {
  for (const name of fixtures) {
    const data = await readFile(join(ROOT, 'test-data', name));
    const verdict = await detector.inspectFile(new File([data], name, { type: guessType(name) }), CFG);
    if (CLEAN_FIXTURES.has(name)) {
      assert.equal(verdict.hits.length, 0, `${name} must be clean`);
    } else if (OPAQUE_FIXTURES.has(name)) {
      assert.equal(verdict.inspectable, false, `${name} must be uninspectable`);
    } else {
      assert.ok(verdict.hits.length > 0, `${name} must be detected`);
    }
  }
});

await testAsync('fixtures: DOCX extraction and compressed-PDF fail-closed', async () => {
  const docx = await readFile(join(ROOT, 'test-data', 'secret.docx'));
  const docxVerdict = await detector.inspectFile(
    new File([docx], 'secret.docx', { type: guessType('secret.docx') }),
    CFG
  );
  assert.ok(docxVerdict.hits.some((h) => h.ruleId === 'openai-key'));

  const pdf = await readFile(join(ROOT, 'test-data', 'secret-compressed.pdf'));
  const pdfVerdict = await detector.inspectFile(
    new File([pdf], 'secret-compressed.pdf', { type: 'application/pdf' }),
    CFG
  );
  assert.equal(pdfVerdict.inspectable, false);
  assert.equal(
    policy.decide({
      hits: pdfVerdict.hits,
      inspectable: pdfVerdict.inspectable,
      surface: 'browser.dom.file',
      config: CFG
    }).action,
    'block'
  );
});

// ------------------------------------------------------------------ summary

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
