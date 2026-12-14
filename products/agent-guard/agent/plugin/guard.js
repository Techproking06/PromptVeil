/*
 * PromptVeil Agent Guard — hook logic.
 *
 * This module is framework-agnostic: it operates on the plain objects the
 * OpenCode V2 hooks receive (verified against @opencode/plugin 2.0.27 types)
 * and is unit-tested without OpenCode. `index.js` is the thin adapter that
 * registers these handlers with the host.
 *
 * Enforcement reality (verified in the installed 2.0.27 type definitions):
 *   - `permission.evaluate` is the ONLY hook that can hard-deny. It carries a
 *     mutable `effect` ("allow" | "deny" | "ask"); we set "deny" when a secret
 *     is detected in the action's resources/metadata, and on any internal
 *     error (fail closed). We never set "allow".
 *   - `session.prompt`, `session.context`, `session.compaction`,
 *     `tool.execute.before/after` and `shell.create.before` are transform-only.
 *     They cannot reject; they can only rewrite what flows through. We use them
 *     to strip secrets (tokenize into the vault when enabled, otherwise
 *     irreversible placeholders) so a secret never reaches the model, a tool
 *     argument, a shell command, or the next context turn.
 *
 * Detokenization is deliberately NOT implemented anywhere in this module:
 * plaintext returned by `vault.get()` is never written back into tool inputs,
 * shell commands, file writes, or prompts. Callers who need reversibility can
 * read the vault themselves outside the guard.
 *
 * All detection/decision logic comes from the shared core (detector, policy,
 * vault, audit). This file adds only the agent-shaped traversal.
 */
import pv from './core/esm/index.mjs';

const { detector, policy } = pv;

export const AGENT_DEFAULTS = Object.freeze({
  denyOnSecret: true, // permission.evaluate denies when a secret is in resources/metadata
  alwaysDenyActions: [], // permission actions denied unconditionally (exact strings)
  redactToolInput: true, // strip secrets from tool.execute.before inputs
  redactToolOutput: true, // strip secrets from tool.execute.after results
  redactShell: true // strip secrets from shell.create.before commands
});

function boolOr(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

/** Validate the agent-specific section. Unknown/invalid values fall back safely. */
export function normalizeAgent(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const denyList = Array.isArray(input.alwaysDenyActions)
    ? input.alwaysDenyActions
        .filter((a) => typeof a === 'string' && a.trim())
        .map((a) => a.trim())
        .slice(0, 64)
    : [];
  return {
    denyOnSecret: boolOr(input.denyOnSecret, AGENT_DEFAULTS.denyOnSecret),
    alwaysDenyActions: denyList,
    redactToolInput: boolOr(input.redactToolInput, AGENT_DEFAULTS.redactToolInput),
    redactToolOutput: boolOr(input.redactToolOutput, AGENT_DEFAULTS.redactToolOutput),
    redactShell: boolOr(input.redactShell, AGENT_DEFAULTS.redactShell)
  };
}

const MAX_DEPTH = 16;
const ERROR_MARKER = '[REDACTED:promptveil-error]';

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Build the guard handlers.
 *
 * @param {object} options
 * @param {object} options.config   normalised core config (PV.config.normalize output)
 * @param {object} [options.agent]  normalised agent options (normalizeAgent output)
 * @param {object} options.store    audit store (PV.audit.createStore output)
 * @param {object} [options.vaultOptions]  passed to PV.vault.configure
 */
export function createGuard(options) {
  const opts = options || {};
  const config = opts.config || pv.config.normalize(null);
  const agent = opts.agent || normalizeAgent(null);
  const store = opts.store;
  if (!store || typeof store.append !== 'function') {
    throw new Error('createGuard: an audit store with append() is required');
  }

  pv.vault.configure({
    namespace: (opts.vaultOptions && opts.vaultOptions.namespace) || 'pv:vault:agent',
    maxEntries:
      opts.vaultOptions && Number.isFinite(opts.vaultOptions.maxEntries)
        ? opts.vaultOptions.maxEntries
        : config.vault && config.vault.maxEntries,
    storage: opts.vaultOptions ? opts.vaultOptions.storage : undefined,
    resetKey: true
  });

  const tokenize = !!(
    config.vault &&
    config.vault.enabled &&
    typeof pv.vault.isAvailable === 'function' &&
    pv.vault.isAvailable()
  );

  async function auditRecord(outcome, surface, kind, extra) {
    const record = {
      ts: Date.now(),
      layer: 'agent',
      surface,
      kind,
      outcome,
      enforced: !!(extra && extra.enforced),
      ...(extra && extra.reason ? { reason: extra.reason } : {}),
      ...(extra && extra.action ? { action: extra.action } : {}),
      ...(extra && extra.rules && extra.rules.length ? { rules: extra.rules } : {})
    };
    try {
      await store.append(record);
    } catch (_) {
      /* audit failure must not crash the session; transforms still applied */
    }
    return record;
  }

  /**
   * Replace every kept hit in `text`. Tokenizes into the vault when enabled
   * (value stored encrypted, token substituted); otherwise the core placeholder.
   * Vault failure falls back to the placeholder — never to the raw value.
   *
   * Returns { text, hits } where hits are the policy-kept raw hits.
   */
  async function replaceInText(text, surface) {
    const decision = policy.decide({
      hits: detector.scanText(text, config),
      inspectable: true,
      surface,
      config
    });
    if (decision.action === policy.ACTIONS.ALLOW || !decision.hits.length) {
      return { text, hits: [], decision };
    }
    let out = '';
    let cursor = 0;
    for (const hit of decision.hits) {
      if (hit.start < cursor) continue; // defensive; detector output is disjoint
      out += text.slice(cursor, hit.start);
      let replacement = `[REDACTED:${hit.ruleId}]`;
      if (tokenize) {
        try {
          replacement = await pv.vault.put(hit.text, hit.ruleId);
        } catch (_) {
          replacement = `[REDACTED:${hit.ruleId}]`;
        }
      }
      out += replacement;
      cursor = hit.end;
    }
    out += text.slice(cursor);
    return { text: out, hits: decision.hits, decision };
  }

  /** Transform one string; on unexpected failure, fail closed wholesale. */
  async function transformText(text, surface) {
    try {
      return await replaceInText(text, surface);
    } catch (_) {
      return { text: ERROR_MARKER, hits: [], decision: null, errored: true };
    }
  }

  /**
   * Deep-transform every string inside an unknown-shaped value, in place.
   * Used for tool inputs/results and message parts (copies). Returns totals.
   * Pure metadata: no raw values escape (only rule summaries reach the audit).
   */
  async function transformValue(value, surface, depth, seen, acc) {
    if (typeof value === 'string') {
      const r = await transformText(value, surface);
      if (r.errored) acc.errored = true;
      acc.hits.push(...r.hits);
      return r.text;
    }
    if (Array.isArray(value)) {
      if (seen.has(value)) return value;
      seen.add(value);
      for (let i = 0; i < value.length; i++) {
        value[i] = await transformValue(value[i], surface, depth + 1, seen, acc);
      }
      return value;
    }
    if (isPlainObject(value)) {
      if (seen.has(value)) return value;
      seen.add(value);
      if (depth >= MAX_DEPTH) {
        // Pathologically deep structures: scrub the serialized form instead of
        // descending forever. Better a string than a hidden secret.
        try {
          const serialized = JSON.stringify(value);
          const r = await transformText(serialized, surface);
          if (r.errored) acc.errored = true;
          acc.hits.push(...r.hits);
          return r.text;
        } catch (_) {
          return ERROR_MARKER;
        }
      }
      for (const key of Object.keys(value)) {
        value[key] = await transformValue(value[key], surface, depth + 1, seen, acc);
      }
      return value;
    }
    return value; // numbers, booleans, null, Dates, class instances: untouched
  }

  async function transformUnknown(value, surface) {
    const acc = { hits: [], errored: false };
    const out = await transformValue(value, surface, 0, new Set(), acc);
    return { value: out, hits: acc.hits, errored: acc.errored };
  }

  function summarizeKept(hits) {
    return hits && hits.length ? detector.summarize(hits) : [];
  }

  const enabled = () => config.enabled !== false;

  // ---------------------------------------------------------- session.prompt

  /** SessionPrompt.prompt is DeepMutable: mutate in place (sanctioned by type). */
  async function onPrompt(event) {
    if (!enabled() || !event || !event.prompt) return;
    const prompt = event.prompt;
    const allHits = [];
    let errored = false;

    if (typeof prompt.text === 'string') {
      const r = await transformText(prompt.text, 'agent.prompt');
      prompt.text = r.text;
      errored ||= !!r.errored;
      allHits.push(...r.hits);
    }
    // Files/agents/skills carry nested mention text; deep-transform each entry
    // (prompt is DeepMutable, so in-place mutation is sanctioned by the type).
    for (const field of ['files', 'agents', 'skills']) {
      if (!Array.isArray(prompt[field])) continue;
      for (let i = 0; i < prompt[field].length; i++) {
        const entry = prompt[field][i];
        if (!entry || typeof entry !== 'object') continue;
        const r = await transformUnknown(entry, 'agent.prompt');
        prompt[field][i] = r.value;
        errored ||= !!r.errored;
        allHits.push(...r.hits);
      }
    }

    await auditRecord(
      errored ? 'redacted' : allHits.length ? 'redacted' : 'allowed',
      'agent.prompt',
      'prompt',
      {
        rules: summarizeKept(allHits),
        ...(errored ? { reason: 'transform-error-fail-closed', enforced: true } : {})
      }
    );
  }

  // --------------------------------------------------------- session.context

  /**
   * SessionRequest.messages parts are readonly-typed. We never mutate a part;
   * we shallow-copy each part, transform the copy, and replace the whole
   * messages array. `system` parts get the same treatment.
   */
  function clonePart(part) {
    try {
      return structuredClone(part);
    } catch (_) {
      return { ...part };
    }
  }

  async function transformMessages(messages) {
    const allHits = [];
    let errored = false;
    const out = [];
    for (const message of messages || []) {
      if (!message || typeof message !== 'object') {
        out.push(message);
        continue;
      }
      const copy = { ...message };
      const content = Array.isArray(message.content) ? message.content : [];
      const newContent = [];
      for (const part of content) {
        if (!part || typeof part !== 'object') {
          newContent.push(part);
          continue;
        }
        // Deep-clone so nested part fields (tool input/result, metadata) of the
        // host's original message are never mutated through shared references.
        const partCopy = clonePart(part);
        const r = await transformUnknown(partCopy, 'agent.context');
        errored ||= !!r.errored;
        allHits.push(...r.hits);
        newContent.push(r.value);
      }
      copy.content = newContent;
      out.push(copy);
    }
    return { messages: out, hits: allHits, errored };
  }

  async function onContextLike(event, kind) {
    if (!enabled() || !event) return;
    const allHits = [];
    let errored = false;

    if (Array.isArray(event.system)) {
      const newSystem = [];
      for (const part of event.system) {
        if (part && typeof part === 'object' && typeof part.text === 'string') {
          const r = await transformText(part.text, 'agent.context');
          errored ||= !!r.errored;
          allHits.push(...r.hits);
          newSystem.push({ ...part, text: r.text });
        } else {
          newSystem.push(part);
        }
      }
      event.system = newSystem;
    }

    if (Array.isArray(event.messages)) {
      const r = await transformMessages(event.messages);
      event.messages = r.messages;
      errored ||= !!r.errored;
      allHits.push(...r.hits);
    }

    await auditRecord(allHits.length || errored ? 'redacted' : 'allowed', 'agent.context', kind, {
      rules: summarizeKept(allHits),
      ...(errored ? { reason: 'transform-error-fail-closed', enforced: true } : {})
    });
  }

  async function onContext(event) {
    await onContextLike(event, 'context');
  }

  async function onCompaction(event) {
    await onContextLike(event, 'compaction');
  }

  // --------------------------------------------------------------- tool hooks

  async function onToolBefore(event) {
    if (!enabled() || !agent.redactToolInput || !event) return;
    const r = await transformUnknown(event.input, 'agent.tool.result');
    event.input = r.value;
    if (r.hits.length || r.errored) {
      await auditRecord('redacted', 'agent.tool.input', 'tool-before', {
        action: String(event.tool || ''),
        rules: summarizeKept(r.hits),
        ...(r.errored ? { reason: 'transform-error-fail-closed', enforced: true } : {})
      });
    }
  }

  async function onToolAfter(event) {
    if (!enabled() || !agent.redactToolOutput || !event) return;
    const allHits = [];
    let errored = false;

    if (event.status === 'completed' && event.result && typeof event.result === 'object') {
      for (const field of ['output', 'content', 'metadata']) {
        if (event.result[field] !== undefined) {
          const r = await transformUnknown(event.result[field], 'agent.tool.result');
          event.result[field] = r.value;
          errored ||= !!r.errored;
          allHits.push(...r.hits);
        }
      }
    } else if (event.status === 'error' && event.error !== undefined) {
      const r = await transformUnknown(event.error, 'agent.tool.result');
      // Tool.Error is readonly-typed; assigning back only matters when the whole
      // value was replaced (string/depth-overflow). Object errors were mutated
      // in place by transformUnknown, so this is a no-op for the common case.
      try {
        event.error = r.value;
      } catch (_) {
        /* frozen error object: in-place mutation already applied */
      }
      errored ||= !!r.errored;
      allHits.push(...r.hits);
    }

    if (allHits.length || errored) {
      await auditRecord('redacted', 'agent.tool.result', 'tool-after', {
        action: String(event.tool || ''),
        rules: summarizeKept(allHits),
        ...(errored ? { reason: 'transform-error-fail-closed', enforced: true } : {})
      });
    }
  }

  // ------------------------------------------------------------ shell hook

  async function onShellCreateBefore(event) {
    if (!enabled() || !agent.redactShell || !event) return;
    const allHits = [];
    let errored = false;

    if (typeof event.command === 'string') {
      const r = await transformText(event.command, 'agent.prompt');
      event.command = r.text;
      errored ||= !!r.errored;
      allHits.push(...r.hits);
    }
    // ShellCreateBefore also carries env: a secret in an env value reaches the
    // child process verbatim unless scrubbed here too.
    if (event.env && typeof event.env === 'object') {
      const r = await transformUnknown(event.env, 'agent.prompt');
      event.env = r.value;
      errored ||= !!r.errored;
      allHits.push(...r.hits);
    }

    if (allHits.length || errored) {
      await auditRecord('redacted', 'agent.shell', 'shell', {
        action: 'shell',
        rules: summarizeKept(allHits),
        ...(errored ? { reason: 'transform-error-fail-closed', enforced: true } : {})
      });
    }
  }

  // ------------------------------------------------------- permission.evaluate

  function collectStrings(value, out, depth) {
    if (typeof value === 'string') {
      out.push(value);
      return;
    }
    if (depth > MAX_DEPTH || !value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const item of value) collectStrings(item, out, depth + 1);
      return;
    }
    if (isPlainObject(value)) {
      for (const key of Object.keys(value)) collectStrings(value[key], out, depth + 1);
    }
  }

  async function onPermissionEvaluate(event) {
    if (!enabled() || !event) return;
    const action = String(event.action || '');
    try {
      if (agent.alwaysDenyActions.includes(action)) {
        event.effect = 'deny';
        event.message = `PromptVeil denied "${action}": action is denied by policy.`;
        await auditRecord('blocked', 'agent.permission', 'permission-deny', {
          action,
          enforced: true,
          reason: 'action-denied-by-policy'
        });
        return;
      }

      if (!agent.denyOnSecret) return;

      const strings = [];
      collectStrings(event.action, strings, 0);
      collectStrings(event.resources, strings, 0);
      collectStrings(event.metadata, strings, 0);

      const kept = [];
      for (const text of strings) {
        const hits = policy.filterHits(detector.scanText(text, config), config);
        kept.push(...hits);
      }
      if (!kept.length) return; // clean: leave the host's effect untouched

      const rules = summarizeKept(kept);
      const labels = rules.map((r) => r.label).join(', ');
      // The action string itself is scanned above; never echo a raw secret back
      // in the host-visible message.
      const safeAction = detector.redactText(action, detector.scanText(action, config)).slice(0, 200);
      event.effect = 'deny';
      event.message = `PromptVeil denied "${safeAction}": secret detected (${labels}). Remove the secret and retry.`;
      await auditRecord('blocked', 'agent.permission', 'permission-deny', {
        action,
        enforced: true,
        reason: 'secret-in-permission-resources',
        rules
      });
    } catch (_) {
      // Fail closed on the one surface that can actually deny.
      event.effect = 'deny';
      event.message = 'PromptVeil denied: guard error (fail closed).';
      await auditRecord('blocked', 'agent.permission', 'permission-deny', {
        action,
        enforced: true,
        reason: 'guard-error-fail-closed'
      });
    }
  }

  return {
    onPrompt,
    onContext,
    onCompaction,
    onToolBefore,
    onToolAfter,
    onPermissionEvaluate,
    onShellCreateBefore,
    config,
    agent,
    tokenize
  };
}

export { ERROR_MARKER };
