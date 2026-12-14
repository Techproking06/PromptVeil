/*
 * Agent Guard tests: prompt/context/tool/shell transforms, permission
 * hard-deny, vault lifecycle, and audit leakage — plus a mock-host run of the
 * real plugin entry point (index.js setup).
 *
 *   node agent/tests/agent.test.mjs
 *
 * No OpenCode process and no network: handlers are driven with the plain
 * objects the V2 hooks receive (shapes verified against @opencode/plugin
 * 2.0.27 .d.ts files). Ground truth for "did a secret survive" is literal
 * substring search over the synthetic markers, independent of the detector.
 */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import pv from '../plugin/core/esm/index.mjs';
import { createGuard, normalizeAgent } from '../plugin/guard.js';
import plugin from '../plugin/index.js';
import { MARKERS, SECRET_MARKERS, detectMarkers } from '../../browser/tests/markers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { config: coreConfig, audit, vault } = pv;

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

let guardSeq = 0;

function makeGuard({ vaultEnabled = false, agent = null, core = null } = {}) {
  const cfg =
    core ||
    coreConfig.normalize({
      policy: { sensitiveAction: 'redact', minSeverity: 'low' },
      vault: { enabled: vaultEnabled, maxEntries: 50 }
    });
  const auditArea = memoryArea();
  const store = audit.createStore({ area: auditArea, key: 'events', limit: 300, config: cfg });
  const vaultArea = memoryArea();
  const namespace = `test:agent:${++guardSeq}`;
  const guard = createGuard({
    config: cfg,
    agent: normalizeAgent(agent),
    store,
    vaultOptions: { namespace, maxEntries: 50, storage: vaultArea }
  });
  return { guard, store, config: cfg, vaultArea, namespace };
}

function assertNoMarkers(value, label) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  assert.deepEqual(detectMarkers(text), [], `${label} must contain no synthetic secret markers`);
}

const TOKEN_RE = /PVT-[0-9a-f]{12,32}/g;

// ------------------------------------------------------------- prompt hooks

await testAsync('prompt: secret replaced with placeholder when vault disabled', async () => {
  const { guard } = makeGuard();
  const event = { prompt: { text: `deploy with ${MARKERS.openai} now` } };
  await guard.onPrompt(event);
  assertNoMarkers(event.prompt.text, 'prompt text');
  assert.ok(event.prompt.text.includes('deploy with'));
  assert.ok(event.prompt.text.includes('[REDACTED:openai-key]'));
});

await testAsync('prompt: files/agents/skills mentions are scrubbed (deep)', async () => {
  const { guard } = makeGuard();
  const event = {
    prompt: {
      text: 'see attachments',
      files: [
        {
          uri: `file:///home/user/${MARKERS.aws}.txt`,
          name: 'notes.txt',
          description: `backup ${MARKERS.github}`,
          mention: { start: 0, end: 3, text: `token ${MARKERS.jwt}` }
        }
      ],
      agents: [{ name: `agent-${MARKERS.aws}`, mention: { start: 0, end: 1, text: MARKERS.openai } }],
      skills: [{ id: 'skill-1', mention: { start: 0, end: 1, text: MARKERS.dbUrl } }]
    }
  };
  await guard.onPrompt(event);
  assertNoMarkers(event.prompt, 'prompt attachments');
});

await testAsync('prompt: clean text passes through byte-identical', async () => {
  const { guard, store } = makeGuard();
  const event = { prompt: { text: `status update ${MARKERS.clean} all green` } };
  await guard.onPrompt(event);
  assert.equal(event.prompt.text, `status update ${MARKERS.clean} all green`);
  const events = await store.list();
  assert.equal(events[0].outcome, 'allowed');
});

// ------------------------------------------------------------ context hooks

await testAsync('context: messages/system scrubbed, host originals untouched', async () => {
  const { guard } = makeGuard();
  const originalPart = {
    type: 'tool-result',
    result: { output: `leaked ${MARKERS.github}`, meta: { deep: MARKERS.aws } }
  };
  const event = {
    system: [{ type: 'text', text: `db at ${MARKERS.dbUrl}` }],
    messages: [
      { role: 'user', content: [{ type: 'text', text: `key is ${MARKERS.openai}` }] },
      { role: 'tool', content: [originalPart] }
    ]
  };
  await guard.onContext(event);
  assertNoMarkers(event.system, 'system parts');
  assertNoMarkers(event.messages, 'context messages');
  // Host objects must not have been mutated through shared references.
  assert.ok(originalPart.result.output.includes(MARKERS.github), 'original part unchanged');
  assert.equal(event.messages[0].content[0].text.includes('key is'), true);
});

await testAsync('compaction: same scrubbing applied to compacted context', async () => {
  const { guard } = makeGuard();
  const event = {
    system: [],
    messages: [{ role: 'user', content: [{ type: 'text', text: `jwt ${MARKERS.jwt}` }] }]
  };
  await guard.onCompaction(event);
  assertNoMarkers(event.messages, 'compaction messages');
});

// --------------------------------------------------------------- tool hooks

await testAsync('tool before: secrets scrubbed deep inside input', async () => {
  const { guard } = makeGuard();
  const event = {
    tool: 'bash',
    input: { a: { b: [`run ${MARKERS.aws}`, { command: `echo ${MARKERS.openai}` }] }, n: 7 }
  };
  await guard.onToolBefore(event);
  assertNoMarkers(event.input, 'tool input');
  assert.equal(event.input.a.b[0], 'run [REDACTED:aws-access-key]');
  assert.equal(event.input.n, 7);
});

await testAsync('tool after: completed output/content/metadata scrubbed', async () => {
  const { guard } = makeGuard();
  const event = {
    tool: 'read',
    status: 'completed',
    result: {
      output: `db ${MARKERS.dbUrl}`,
      content: [{ type: 'text', text: `k ${MARKERS.openai}` }],
      metadata: { token: MARKERS.jwt }
    }
  };
  await guard.onToolAfter(event);
  assertNoMarkers(event.result, 'tool result');
});

await testAsync('tool after: error payload scrubbed', async () => {
  const { guard } = makeGuard();
  const event = { tool: 'bash', status: 'error', error: { message: `failed with ${MARKERS.github}` } };
  await guard.onToolAfter(event);
  assertNoMarkers(event.error, 'tool error');
});

await testAsync('tool hooks: clean input/output unchanged', async () => {
  const { guard } = makeGuard();
  const before = { tool: 'read', input: { path: 'src/index.js', text: MARKERS.clean } };
  await guard.onToolBefore(before);
  assert.deepEqual(before.input, { path: 'src/index.js', text: MARKERS.clean });

  const after = { tool: 'read', status: 'completed', result: { output: MARKERS.clean } };
  await guard.onToolAfter(after);
  assert.equal(after.result.output, MARKERS.clean);
});

await testAsync('tool before: cyclic input terminates and is still scrubbed', async () => {
  const { guard } = makeGuard();
  const input = { label: `k ${MARKERS.openai}` };
  input.self = input;
  const event = { tool: 'bash', input };
  await guard.onToolBefore(event);
  assertNoMarkers(event.input.label, 'cyclic label');
  assert.equal(event.input.self, event.input);
});

await testAsync('tool before: pathologically deep input cannot hide a secret', async () => {
  const { guard } = makeGuard();
  let deep = { text: MARKERS.aws };
  for (let i = 0; i < 24; i++) deep = { child: deep };
  const event = { tool: 'bash', input: deep };
  await guard.onToolBefore(event);
  assertNoMarkers(event.input, 'deep input');
});

// -------------------------------------------------------------- shell hook

await testAsync('shell: command and env values scrubbed, clean env kept', async () => {
  const { guard } = makeGuard();
  const event = {
    command: `curl -H "Authorization: Bearer ${MARKERS.aws}" https://example.test`,
    cwd: '.',
    timeout: 1000,
    shell: 'sh',
    env: { TOKEN: MARKERS.github, PATH: '/usr/bin' }
  };
  await guard.onShellCreateBefore(event);
  assertNoMarkers(event.command, 'shell command');
  assertNoMarkers(event.env.TOKEN, 'shell env');
  assert.equal(event.env.PATH, '/usr/bin');
});

// ---------------------------------------------------------- permission hook

await testAsync('permission: secret in resources hard-denies, message stays clean', async () => {
  const { guard } = makeGuard();
  const event = {
    sessionID: 'ses_test',
    action: 'bash',
    resources: [`curl -H ${MARKERS.openai}`],
    effect: 'ask'
  };
  await guard.onPermissionEvaluate(event);
  assert.equal(event.effect, 'deny');
  assert.ok(event.message.includes('secret detected'));
  assertNoMarkers(event.message, 'permission message');
});

await testAsync('permission: secret in metadata hard-denies', async () => {
  const { guard } = makeGuard();
  const event = {
    sessionID: 'ses_test',
    action: 'edit',
    resources: ['src/index.js'],
    metadata: { note: `deploy ${MARKERS.dbUrl}` },
    effect: 'allow'
  };
  await guard.onPermissionEvaluate(event);
  assert.equal(event.effect, 'deny');
});

await testAsync('permission: secret inside the action string denies without echoing it', async () => {
  const { guard } = makeGuard();
  const event = { sessionID: 'ses_test', action: `fetch-${MARKERS.aws}`, resources: [], effect: 'ask' };
  await guard.onPermissionEvaluate(event);
  assert.equal(event.effect, 'deny');
  assertNoMarkers(event.message, 'permission message for dirty action');
});

await testAsync('permission: clean evaluation leaves the host effect untouched', async () => {
  const { guard } = makeGuard();
  const event = { sessionID: 'ses_test', action: 'read', resources: ['README.md'], effect: 'ask' };
  await guard.onPermissionEvaluate(event);
  assert.equal(event.effect, 'ask');
  assert.equal(event.message, undefined);
});

await testAsync('permission: alwaysDenyActions denies even clean actions', async () => {
  const { guard } = makeGuard({ agent: { alwaysDenyActions: ['external.fetch'] } });
  const denied = { sessionID: 's', action: 'external.fetch', resources: [], effect: 'allow' };
  await guard.onPermissionEvaluate(denied);
  assert.equal(denied.effect, 'deny');
  const ok = { sessionID: 's', action: 'read', resources: [], effect: 'allow' };
  await guard.onPermissionEvaluate(ok);
  assert.equal(ok.effect, 'allow', 'unlisted clean action untouched');
});

await testAsync('permission: internal guard error fails closed to deny', async () => {
  const { guard, store } = makeGuard();
  const event = { sessionID: 's', action: 'bash', effect: 'allow' };
  Object.defineProperty(event, 'resources', {
    get() {
      throw new Error('boom');
    }
  });
  await guard.onPermissionEvaluate(event);
  assert.equal(event.effect, 'deny');
  const events = await store.list();
  assert.ok(events.some((e) => e.reason === 'guard-error-fail-closed' && e.enforced === true));
});

// -------------------------------------------------------------------- vault

await testAsync('vault: prompt secret tokenized, round-trips via owner API only', async () => {
  const { guard } = makeGuard({ vaultEnabled: true });
  const event = { prompt: { text: `key ${MARKERS.openai} end` } };
  await guard.onPrompt(event);
  assertNoMarkers(event.prompt.text, 'tokenized prompt');
  assert.ok(!event.prompt.text.includes('[REDACTED:'), 'vault token used instead of placeholder');
  const [token] = event.prompt.text.match(TOKEN_RE) || [];
  assert.ok(token, 'prompt must contain a vault token');
  assert.equal(await vault.get(token), MARKERS.openai, 'owner can resolve the token');
});

await testAsync('vault: disabled means irreversible placeholder, nothing stored', async () => {
  const { guard } = makeGuard({ vaultEnabled: false });
  const event = { prompt: { text: MARKERS.aws } };
  await guard.onPrompt(event);
  assert.ok(event.prompt.text.includes('[REDACTED:aws-access-key]'));
  assert.equal(await vault.count(), 0);
});

await testAsync('vault: tampered ciphertext resolves to null (fail closed)', async () => {
  const { guard, vaultArea, config } = makeGuard({ vaultEnabled: true });
  const event = { prompt: { text: MARKERS.openai } };
  await guard.onPrompt(event);
  const [token] = event.prompt.text.match(TOKEN_RE);
  // configure() in makeGuard used namespace test:agent:N — find the items key.
  const itemsKey = [...vaultArea.raw.keys()].find((k) => k.endsWith(':items'));
  assert.ok(itemsKey, 'vault items must be in the injected storage');
  const items = vaultArea.raw.get(itemsKey);
  const bytes = Buffer.from(items[token].ct, 'base64');
  bytes[0] ^= 0xff;
  items[token].ct = bytes.toString('base64');
  vaultArea.raw.set(itemsKey, items);
  assert.equal(await vault.get(token), null);
  assert.ok(config.enabled);
});

await testAsync('vault: namespaces isolate tokens (session isolation)', async () => {
  const a = makeGuard({ vaultEnabled: true });
  const eventA = { prompt: { text: MARKERS.openai } };
  await a.guard.onPrompt(eventA);
  const [tokenA] = eventA.prompt.text.match(TOKEN_RE);

  const b = makeGuard({ vaultEnabled: true });
  const eventB = { prompt: { text: MARKERS.openai } };
  await b.guard.onPrompt(eventB);
  const [tokenB] = eventB.prompt.text.match(TOKEN_RE);

  assert.notEqual(tokenA, tokenB);
  assert.equal(await vault.get(tokenA), null, 'token from namespace A must not resolve under B');

  vault.configure({ storage: a.vaultArea, namespace: a.namespace, resetKey: true });
  assert.equal(await vault.get(tokenA), MARKERS.openai, 'token resolves again under its own namespace');
});

await testAsync('vault: clear() lifecycle removes tokens and key', async () => {
  const { guard, vaultArea } = makeGuard({ vaultEnabled: true });
  const event = { prompt: { text: MARKERS.aws } };
  await guard.onPrompt(event);
  const [token] = event.prompt.text.match(TOKEN_RE);
  assert.equal(await vault.get(token), MARKERS.aws);
  await vault.clear();
  assert.equal(await vault.count(), 0);
  assert.equal(await vault.get(token), null);
  assert.ok(![...vaultArea.raw.keys()].some((k) => k.endsWith(':key')), 'key removed on clear');
});

// -------------------------------------------------------------------- audit

await testAsync('audit: guard events contain no secret values', async () => {
  const { guard, store } = makeGuard({ vaultEnabled: true });
  await guard.onPrompt({ prompt: { text: `a ${MARKERS.openai} b ${MARKERS.dbUrl}` } });
  await guard.onPermissionEvaluate({
    sessionID: 's',
    action: 'bash',
    resources: [MARKERS.github],
    effect: 'ask'
  });
  await guard.onShellCreateBefore({ command: `echo ${MARKERS.aws}`, env: {} });
  const exported = await store.export();
  const serialized = JSON.stringify(exported);
  for (const marker of SECRET_MARKERS) {
    assert.ok(!serialized.includes(marker.value), `audit export leaked marker ${marker.id}`);
  }
  assert.ok(!serialized.includes('SuperSecretPass123'));
  const denied = exported.events.find((e) => e.surface === 'agent.permission');
  assert.ok(denied && denied.outcome === 'blocked' && denied.enforced === true);
});

await testAsync('audit: URLs lose query/fragment, filenames lose paths (agent store)', async () => {
  const { store } = makeGuard();
  await store.append({
    ts: 1,
    layer: 'agent',
    surface: 'agent.prompt',
    kind: 'test',
    outcome: 'allowed',
    url: `https://example.test/chat?token=${MARKERS.openai}#frag`,
    files: [{ name: `C:\\Users\\me\\secrets\\${MARKERS.aws}.txt`, size: 3 }],
    raw: MARKERS.github,
    text: MARKERS.jwt
  });
  const serialized = JSON.stringify(await store.export());
  assertNoMarkers(serialized, 'audit export with hostile record');
  assert.ok(!serialized.includes('?token='));
  assert.ok(!serialized.includes('Users'));
  assert.ok(!serialized.includes('secrets'));
});

// --------------------------------------------------------------- config/kill

test('normalizeAgent: invalid values fall back to safe defaults', () => {
  const agent = normalizeAgent({ denyOnSecret: 'no', alwaysDenyActions: ['ok', '', 42, null], redactShell: 1 });
  assert.equal(agent.denyOnSecret, true);
  assert.deepEqual(agent.alwaysDenyActions, ['ok']);
  assert.equal(agent.redactShell, true);
  assert.deepEqual(normalizeAgent(null).alwaysDenyActions, []);
});

await testAsync('disabled core config leaves prompts untouched (explicit kill switch)', async () => {
  const cfg = coreConfig.normalize({ enabled: false, policy: { sensitiveAction: 'redact' } });
  const { guard } = makeGuard({ core: cfg });
  const event = { prompt: { text: MARKERS.openai } };
  await guard.onPrompt(event);
  assert.equal(event.prompt.text, MARKERS.openai);
});

// ---------------------------------------------- plugin entry (mock host ctx)

function mockCtx(handlers, disposed, dir) {
  const domain = (kind) => ({
    hook: async (name, cb) => {
      handlers[`${kind}.${name}`] = cb;
      return {
        dispose: async () => {
          disposed.push(`${kind}.${name}`);
        }
      };
    }
  });
  return {
    location: { directory: dir },
    session: domain('session'),
    tool: domain('tool'),
    permission: domain('permission'),
    shell: domain('shell')
  };
}

await testAsync('plugin setup: registers all hooks, scrubs, denies, audits to disk cleanly', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pv-agent-'));
  try {
    await mkdir(join(dir, '.promptveil'), { recursive: true });
    await writeFile(
      join(dir, '.promptveil', 'policy.json'),
      JSON.stringify({
        enabled: true,
        policy: { sensitiveAction: 'redact', minSeverity: 'low' },
        vault: { enabled: true, maxEntries: 50 },
        agent: { denyOnSecret: true }
      }),
      'utf8'
    );
    const handlers = {};
    const disposed = [];
    const cleanup = await plugin.setup(mockCtx(handlers, disposed, dir));
    assert.equal(typeof cleanup, 'function');
    assert.deepEqual(Object.keys(handlers).sort(), [
      'permission.evaluate',
      'session.compaction',
      'session.context',
      'session.prompt',
      'shell.create.before',
      'tool.execute.after',
      'tool.execute.before'
    ]);

    const promptEvent = { prompt: { text: `deploy ${MARKERS.openai}` } };
    await handlers['session.prompt'](promptEvent);
    assertNoMarkers(promptEvent.prompt.text, 'plugin-prompt');
    assert.ok(promptEvent.prompt.text.includes('PVT-'), 'sandbox policy tokenizes via vault');

    const permEvent = { sessionID: 's', action: 'bash', resources: [MARKERS.aws], effect: 'ask' };
    await handlers['permission.evaluate'](permEvent);
    assert.equal(permEvent.effect, 'deny');

    const auditText = await readFile(join(dir, '.promptveil', 'audit.json'), 'utf8');
    assertNoMarkers(auditText, 'on-disk audit.json');
    const events = JSON.parse(auditText).events;
    assert.ok(events.some((e) => e.kind === 'lifecycle' && e.outcome === 'guard-loaded'));
    assert.ok(events.some((e) => e.surface === 'agent.permission' && e.outcome === 'blocked'));

    await cleanup();
    assert.equal(disposed.length, 7);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await testAsync('plugin setup: malformed policy falls back to defaults, still protects', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pv-agent-'));
  try {
    await mkdir(join(dir, '.promptveil'), { recursive: true });
    await writeFile(join(dir, '.promptveil', 'policy.json'), '{ not json', 'utf8');
    const handlers = {};
    const disposed = [];
    const cleanup = await plugin.setup(mockCtx(handlers, disposed, dir));

    const promptEvent = { prompt: { text: MARKERS.openai } };
    await handlers['session.prompt'](promptEvent);
    assertNoMarkers(promptEvent.prompt.text, 'fallback prompt');
    assert.ok(promptEvent.prompt.text.includes('[REDACTED:'), 'defaults use placeholder (vault off)');

    const auditText = await readFile(join(dir, '.promptveil', 'audit.json'), 'utf8');
    assert.ok(auditText.includes('policy-load-failed:defaults-used'));
    assertNoMarkers(auditText, 'fallback audit.json');
    await cleanup();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ summary

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
