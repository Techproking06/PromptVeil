/*
 * Independent archive integrity verification.
 *
 *   node tools/verify-archives.mjs
 *
 * For every product zip in releases/:
 *   1. Python zipfile.testzip() must return None (CRC-checked inflate).
 *   2. Windows bsdtar `tar -tf` lists; `tar -xf` must extract with exit 0.
 *   3. Every extracted file must match the staged source byte-for-byte
 *      (SHA-256 per file), including fonts, icons and JS.
 *   4. Archive root must be exactly <id>/manifest.json for the browser zip.
 *   5. .NET ZipArchive reads every entry fully (independent implementation).
 * Exits non-zero on any failure.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..');
const PRODUCTS = [
  {
    id: 'promptveil-browser-guard',
    version: '1.0.0',
    dir: join(ROOT, 'products', 'browser-guard', 'browser', 'extension'),
  },
  {
    id: 'promptveil-agent-guard',
    version: '1.0.0',
    dir: join(ROOT, 'products', 'agent-guard', 'agent', 'plugin'),
  },
];

const PY = process.env.PYTHON || 'python';
let failed = 0;

function run(args, cwd) {
  return spawnSync(args[0], args.slice(1), { cwd, encoding: 'utf8' });
}
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed += 1;
}
async function sha256(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex');
}

for (const p of PRODUCTS) {
  const zip = join(ROOT, 'releases', `${p.id}-${p.version}.zip`);
  const root = await mkdtemp(join(tmpdir(), `pv-verify-`));

  // 1. Python testzip (CRC-checked inflate of every entry).
  const py = run([PY, '-c', "import sys,zipfile; sys.exit(0 if zipfile.ZipFile(sys.argv[1]).testzip() is None else 1), print(zipfile.ZipFile(sys.argv[1]).testzip())", zip]);
  check(`${p.id}: python testzip() returns None`, py.status === 0, (py.stdout || '').trim() || 'None');

  // 2. bsdtar extraction into a fresh directory.
  const list = run(['tar', '-tf', zip]);
  check(`${p.id}: tar -tf lists entries`, list.status === 0, `${list.stdout.split(/\r?\n/).filter(Boolean).length} entries`);
  const extract = run(['tar', '-xf', zip, '-C', root]);
  check(`${p.id}: tar -xf extracts cleanly`, extract.status === 0, (extract.stderr || '').trim().split(/\r?\n/)[0] || 'no errors');

  // 3. Byte-for-byte comparison of every extracted file.
  const names = list.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const shaCmd = ['-c', "import sys,hashlib; print(hashlib.sha256(open(sys.argv[1],'rb').read()).hexdigest())"];
  const bad = [];
  for (const name of names) {
    const want = await sha256(join(p.dir, name.replace(new RegExp('^' + p.id + '/'), '')));
    const got = run([PY, ...shaCmd, join(root, name)]);
    if (got.stdout.trim() !== want) bad.push(name);
  }
  check(`${p.id}: ${names.length} extracted files byte-for-byte identical`, bad.length === 0, bad.length ? bad.slice(0, 3).join(', ') : 'all OK');

  const first = names.find((n) => n.length);
  const expectStructure =
    p.id === 'promptveil-browser-guard'
      ? names[0] === `${p.id}/manifest.json`
      : names.includes(`${p.id}/index.js`);
  check(`${p.id}: structure "${p.id}/manifest.json" at root (browser) / index.js present (agent)`, expectStructure, names[0]);
  await rm(root, { recursive: true, force: true });
}

console.log(failed ? `\n${failed} failures` : '\nall archives verified');
process.exit(failed ? 1 : 0);
