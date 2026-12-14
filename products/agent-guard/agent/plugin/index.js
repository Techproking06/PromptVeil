/*
 * PromptVeil Agent Guard — OpenCode V2 server plugin.
 *
 * Loaded by OpenCode from the project config `plugins` array (see
 * demo/agent-sandbox/opencode.jsonc) or from `.opencode/plugins/`.
 *
 * Why no `@opencode/plugin` import: in the installed 2.0.27 build,
 * `Plugin.define(plugin)` is literally `return plugin` (verified in
 * dist/promise/plugin.js). The loader consumes the Plugin object
 * `{ id, setup }` directly, so this file exports the plain object and keeps
 * a zero-dependency supply chain. The hook signatures used here were verified
 * against the 2.0.27 .d.ts files (session.d.ts, tool.d.ts, permission.d.ts,
 * shell.d.ts, registration.d.ts).
 *
 * Policy is loaded from `<project>/.promptveil/policy.json` when present and
 * validated through the shared core config (safe defaults otherwise; a
 * malformed file never fails open — it falls back to defaults and is audited).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import pv from './core/esm/index.mjs';
import { createGuard, normalizeAgent } from './guard.js';

const { config: coreConfig, audit } = pv;

/** chrome.storage-like area backed by a JSON file (for the audit store). */
function fileArea(filePath) {
  let cache = null;
  async function load() {
    if (cache) return cache;
    try {
      cache = JSON.parse(await readFile(filePath, 'utf8'));
      if (!cache || typeof cache !== 'object' || Array.isArray(cache)) cache = {};
    } catch (_) {
      cache = {};
    }
    return cache;
  }
  async function save() {
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, JSON.stringify(cache, null, 2) + '\n', 'utf8');
  }
  return {
    async get(key) {
      const data = await load();
      return { [key]: data[key] };
    },
    async set(patch) {
      const data = await load();
      Object.assign(data, patch || {});
      await save();
    },
    async remove(key) {
      const data = await load();
      delete data[key];
      await save();
    }
  };
}

async function loadPolicy(dir) {
  const policyPath = join(dir, '.promptveil', 'policy.json');
  let raw = null;
  let loadError = null;
  try {
    raw = JSON.parse(await readFile(policyPath, 'utf8'));
  } catch (err) {
    // Missing file is normal (defaults). Malformed file is audited below.
    if (err && err.code !== 'ENOENT') loadError = err;
  }
  const config = coreConfig.normalize(raw);
  const agent = normalizeAgent(raw && raw.agent);
  return { config, agent, loadError: loadError ? String(loadError.message || loadError) : null };
}

export default {
  id: 'promptveil',
  async setup(ctx) {
    const dir =
      (ctx && ctx.location && typeof ctx.location.directory === 'string' && ctx.location.directory) ||
      process.cwd();

    const { config, agent, loadError } = await loadPolicy(dir);

    const store = audit.createStore({
      area: fileArea(join(dir, '.promptveil', 'audit.json')),
      key: 'events',
      limit: 300,
      config
    });

    const guard = createGuard({
      config,
      agent,
      store,
      vaultOptions: { namespace: 'pv:vault:agent', maxEntries: config.vault.maxEntries }
    });

    await store.append({
      ts: Date.now(),
      layer: 'agent',
      surface: 'agent.lifecycle',
      kind: 'lifecycle',
      outcome: 'guard-loaded',
      reason: loadError ? 'policy-load-failed:defaults-used' : 'policy-loaded'
    });

    const registrations = [
      await ctx.session.hook('prompt', guard.onPrompt),
      await ctx.session.hook('context', guard.onContext),
      await ctx.session.hook('compaction', guard.onCompaction),
      await ctx.tool.hook('execute.before', guard.onToolBefore),
      await ctx.tool.hook('execute.after', guard.onToolAfter),
      await ctx.permission.hook('evaluate', guard.onPermissionEvaluate),
      await ctx.shell.hook('create.before', guard.onShellCreateBefore)
    ];

    return async () => {
      for (const reg of registrations) {
        try {
          if (reg && typeof reg.dispose === 'function') await reg.dispose();
        } catch (_) {
          /* already disposed */
        }
      }
    };
  }
};
