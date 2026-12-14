/*
 * Produces browser/.test-extension/: a byte-for-byte copy of the shipped
 * extension with the harness origin added to matches/host_permissions.
 *
 * The deliverable manifest stays scoped to chatgpt.com. Only the test build
 * talks to 127.0.0.1, so the shipped artifact cannot be mistaken for something
 * that integrates with arbitrary sites.
 */
import { cp, rm, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const HARNESS_ORIGIN = 'http://127.0.0.1:8787/*';

export async function buildTestExtension() {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = join(here, '..', 'extension');
  const target = join(here, '..', '.test-extension');

  await rm(target, { recursive: true, force: true });
  await cp(source, target, { recursive: true });

  const manifestPath = join(target, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.host_permissions = [...new Set([...(manifest.host_permissions || []), HARNESS_ORIGIN])];
  for (const script of manifest.content_scripts || []) {
    script.matches = [...new Set([...(script.matches || []), HARNESS_ORIGIN])];
  }
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  return target;
}

if (process.argv[1] && process.argv[1].endsWith('build-test-extension.mjs')) {
  const target = await buildTestExtension();
  console.log('[build] test extension at', target);
}
