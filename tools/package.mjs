/*
 * PromptVeil release packager.
 *
 *   node tools/package.mjs
 *
 * Packs the actual product trees under products/ into versioned distributable
 * zips, verifies every entry is present, computes SHA-256 checksums, writes
 * SHA256SUMS.txt + per-file .sha256 files, and mirrors the artifacts into
 * public/downloads/ so the website can serve them.
 *
 * Uses the Windows/system tar (bsdtar) in zip mode — no npm dependencies.
 */
import { createHash } from 'node:crypto';
import { deflateRawSync, crc32 } from 'node:zlib';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..');
const RELEASES = join(ROOT, 'releases');
const DOWNLOADS = join(ROOT, 'public', 'downloads');

const PRODUCTS = [
  {
    id: 'promptveil-browser-guard',
    version: '1.0.0',
    dir: join(ROOT, 'products', 'browser-guard', 'browser', 'extension'),
    mustContain: [
      'manifest.json',
      'src/background.js',
      'src/content.js',
      'src/popup.html',
      'src/popup.js',
      'src/icons/icon-16.png',
      'src/icons/icon-48.png',
      'src/icons/icon-128.png',
      'src/core/config.js',
      'src/core/detector.js',
      'src/core/policy.js',
      'src/core/audit.js',
      'src/core/vault.js'
    ]
  },
  {
    id: 'promptveil-agent-guard',
    version: '1.0.0',
    dir: join(ROOT, 'products', 'agent-guard', 'agent', 'plugin'),
    mustContain: [
      'index.js',
      'guard.js',
      'package.json',
      'core/package.json',
      'core/esm/index.mjs',
      'core/src/config.js',
      'core/src/detector.js',
      'core/src/policy.js',
      'core/src/audit.js',
      'core/src/vault.js'
    ]
  }
];

async function sha256(file) {
  const data = await readFile(file);
  return createHash('sha256').update(data).digest('hex');
}

/** Deterministic zip writer (deflate; DOS timestamps fixed). Returns a Buffer. */
async function zipPack(dir, folder) {
  const files = [];
  async function walk(base) {
    for (const entry of await readdir(base, { withFileTypes: true })) {
      const abs = join(base, entry.name);
      if (entry.isDirectory()) {
        await walk(abs);
      } else if (entry.isFile()) {
        files.push(abs);
      }
    }
  }
  await walk(dir);
  files.sort();

  const chunks = [];
  const central = [];
  let offset = 0;
  for (const abs of files) {
    const name = `${folder}/${relative(dir, abs).replace(/\\/g, '/')}`;
    const data = await readFile(abs);
    const comp = deflateRawSync(data);
    const nameBuf = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 6);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    chunks.push(local, nameBuf, comp);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(crc32(data), 16);
    entry.writeUInt32LE(comp.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBuf.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }

  const centralSize = central.reduce((n, b) => n + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, ...central, eocd]);
}

/** Read entry names straight back out of the zip's central directory. */
function zipEntryNames(buffer) {
  const eocd = buffer.length - 22;
  const count = buffer.readUInt16LE(eocd + 10);
  const names = [];
  let pos = buffer.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(pos) !== 0x02014b50) throw new Error('corrupt central directory');
    const nameLen = buffer.readUInt16LE(pos + 28);
    names.push(buffer.toString('utf8', pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + buffer.readUInt16LE(pos + 30) + buffer.readUInt16LE(pos + 32);
  }
  return names;
}

async function pack(product) {
  if (!existsSync(product.dir)) throw new Error(`missing product tree: ${product.dir}`);
  const stage = join(RELEASES, `.stage-${product.id}`);
  await rm(stage, { recursive: true, force: true });
  await cp(product.dir, stage, { recursive: true });
  const zip = await zipPack(stage, product.id);
  const out = join(RELEASES, `${product.id}-${product.version}.zip`);
  await writeFile(out, zip);
  await rm(stage, { recursive: true, force: true });
  return { out, buffer: zip };
}

function verifyZip(buffer, product) {
  const names = zipEntryNames(buffer);
  const missing = product.mustContain.filter((name) => !names.includes(`${product.id}/${name}`));
  if (missing.length) throw new Error(`${product.id}: zip is missing ${missing.join(', ')}`);
  return names;
}

await mkdir(RELEASES, { recursive: true });
await mkdir(DOWNLOADS, { recursive: true });

const summary = {};
const sums = [];

for (const product of PRODUCTS) {
  const { out, buffer } = await pack(product);
  const names = verifyZip(buffer, product);
  const hash = await sha256(out);
  const size = buffer.length;
  await writeFile(`${out}.sha256`, `${hash}  ${product.id}-${product.version}.zip\n`, 'utf8');
  await cp(out, join(DOWNLOADS, `${product.id}-${product.version}.zip`));
  await cp(`${out}.sha256`, join(DOWNLOADS, `${product.id}-${product.version}.zip.sha256`));
  summary[product.id] = { version: product.version, file: `${product.id}-${product.version}.zip`, size, sha256: hash, entries: names.length };
  sums.push(`${hash}  ${product.id}-${product.version}.zip`);
}

await writeFile(join(RELEASES, 'SHA256SUMS.txt'), sums.join('\n') + '\n', 'utf8');
await writeFile(
  join(DOWNLOADS, 'SHA256SUMS.txt'),
  sums.join('\n') + '\n',
  'utf8'
);
await writeFile(
  join(RELEASES, 'VERSIONS.json'),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      note: 'https://promptveil-site.vercel.app/downloads/ hosts the same artifacts',
      products: summary
    },
    null,
    2
  ) + '\n',
  'utf8'
);

// Single source of truth for the website's download cards.
const TS = `// AUTO-GENERATED by tools/package.mjs — do not edit by hand.
export interface DownloadMeta {
  file: string;
  version: string;
  size: number;
  sha256: string;
  url: string;
}
export const BROWSER_GUARD: DownloadMeta = ${JSON.stringify(
  {
    file: `${PRODUCTS[0].id}-${PRODUCTS[0].version}.zip`,
    version: PRODUCTS[0].version,
    size: summary[PRODUCTS[0].id].size,
    sha256: summary[PRODUCTS[0].id].sha256,
    url: `/downloads/${PRODUCTS[0].id}-${PRODUCTS[0].version}.zip`
  },
  null,
  2
)}
export const AGENT_GUARD: DownloadMeta = ${JSON.stringify(
  {
    file: `${PRODUCTS[1].id}-${PRODUCTS[1].version}.zip`,
    version: PRODUCTS[1].version,
    size: summary[PRODUCTS[1].id].size,
    sha256: summary[PRODUCTS[1].id].sha256,
    url: `/downloads/${PRODUCTS[1].id}-${PRODUCTS[1].version}.zip`
  },
  null,
  2
)}
`;
await writeFile(join(ROOT, 'src', 'lib', 'downloads.ts'), TS, 'utf8');

console.log('packed:');
for (const [id, meta] of Object.entries(summary)) {
  console.log(`  ${meta.file}  ${meta.size} bytes  sha256:${meta.sha256}`);
}
console.log(`  SHA256SUMS.txt written to releases/ and public/downloads/`);
