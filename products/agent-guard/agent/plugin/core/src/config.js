/*
 * PromptVeil shared config.
 *
 * Classic script: registers `PromptVeil.config` on the global object so the
 * content script, service worker, popup and the Node/ESM facade can all use it
 * without a bundler.
 *
 * Config is data only. It never contains raw secrets: the vault is addressed by
 * token, and policy decisions reference rule ids, not values.
 */
(function (root) {
  'use strict';

  const PV = root.PromptVeil || (root.PromptVeil = {});

  const MAX_INSPECT_CEILING = 50 * 1024 * 1024;

  const DEFAULTS = Object.freeze({
    enabled: true,
    interceptFiles: true,
    interceptDrop: true,
    interceptPaste: true,
    // Fail closed: anything we cannot inspect is blocked by default.
    failClosed: true,
    // The override escape hatch is gone. The key is accepted and ignored so an
    // older stored config cannot resurrect it.
    networkGuard: false,
    networkPatterns: ['*://chatgpt.com/backend-api/*', '*://chatgpt.com/unauth-mweb/*'],
    maxInspectBytes: 5 * 1024 * 1024,
    maxHitsPerRule: 500,
    enableEmailRule: false,
    customRules: [],
    policy: {
      // What to do when a rule matches. `redact` is only meaningful where the
      // caller can produce a redacted replacement (file/prompt surfaces).
      sensitiveAction: 'block',
      // Ignore matches below this severity. `low` keeps everything.
      minSeverity: 'low'
    },
    vault: {
      enabled: false,
      maxEntries: 200
    }
  });

  const SEVERITIES = ['low', 'medium', 'high', 'critical'];

  const BOOLEAN_KEYS = [
    'enabled',
    'interceptFiles',
    'interceptDrop',
    'interceptPaste',
    'failClosed',
    'networkGuard',
    'enableEmailRule'
  ];

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function bool(value, fallback) {
    return typeof value === 'boolean' ? value : fallback;
  }

  function clampInt(value, fallback, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.trunc(n)));
  }

  function normalizePatterns(value) {
    if (!Array.isArray(value)) return [...DEFAULTS.networkPatterns];
    return value
      .filter((pattern) => typeof pattern === 'string' && pattern.trim())
      .map((pattern) => pattern.trim());
  }

  function normalizeRules(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const rule of value) {
      if (!isPlainObject(rule) || typeof rule.pattern !== 'string' || !rule.pattern) continue;
      const flags = typeof rule.flags === 'string' ? rule.flags : 'g';
      try {
        new RegExp(rule.pattern, flags.includes('g') ? flags : flags + 'g');
      } catch (_) {
        continue; // a broken user pattern must not break every scan
      }
      out.push({
        id: typeof rule.id === 'string' && rule.id ? rule.id.slice(0, 64) : 'custom',
        label: typeof rule.label === 'string' && rule.label ? rule.label.slice(0, 120) : 'Custom pattern',
        severity: SEVERITIES.includes(rule.severity) ? rule.severity : 'high',
        pattern: rule.pattern,
        flags
      });
    }
    return out;
  }

  function normalizePolicy(value) {
    const input = isPlainObject(value) ? value : {};
    return {
      sensitiveAction: input.sensitiveAction === 'redact' ? 'redact' : 'block',
      minSeverity: SEVERITIES.includes(input.minSeverity) ? input.minSeverity : 'low'
    };
  }

  function normalizeVault(value) {
    const input = isPlainObject(value) ? value : {};
    return {
      enabled: bool(input.enabled, DEFAULTS.vault.enabled),
      maxEntries: clampInt(input.maxEntries, DEFAULTS.vault.maxEntries, 1, 5000)
    };
  }

  /** Merge stored config over defaults, coercing and validating every field. */
  function normalize(raw) {
    const input = isPlainObject(raw) ? raw : {};
    const out = { ...DEFAULTS };

    for (const key of BOOLEAN_KEYS) out[key] = bool(input[key], DEFAULTS[key]);

    out.networkPatterns = normalizePatterns(input.networkPatterns);
    out.maxInspectBytes = clampInt(
      input.maxInspectBytes,
      DEFAULTS.maxInspectBytes,
      1024,
      MAX_INSPECT_CEILING
    );
    out.maxHitsPerRule = clampInt(input.maxHitsPerRule, DEFAULTS.maxHitsPerRule, 1, 5000);
    out.customRules = normalizeRules(input.customRules);
    out.policy = normalizePolicy(input.policy);
    out.vault = normalizeVault(input.vault);
    return out;
  }

  function chromeLocal() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        return chrome.storage.local;
      }
    } catch (_) {
      /* not an extension context */
    }
    return null;
  }

  function memoryArea() {
    let data = {};
    return {
      async get(key) {
        if (typeof key === 'string') return { [key]: data[key] };
        return { ...data };
      },
      async set(patch) {
        data = { ...data, ...patch };
      }
    };
  }

  const fallbackArea = memoryArea();

  function areaFor(area) {
    return area || chromeLocal() || fallbackArea;
  }

  async function read(area) {
    const store = areaFor(area);
    const data = await store.get('config');
    return normalize(data && data.config);
  }

  async function write(patch, area) {
    const store = areaFor(area);
    const current = await read(store);
    const next = normalize({ ...current, ...(isPlainObject(patch) ? patch : {}) });
    await store.set({ config: next });
    return next;
  }

  /** Subscribe to storage-driven config changes. Returns an unsubscribe fn. */
  function subscribe(listener) {
    try {
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.onChanged) {
        return () => {};
      }
      const handler = (changes, areaName) => {
        if (areaName !== 'local' || !changes.config) return;
        listener(normalize(changes.config.newValue));
      };
      chrome.storage.onChanged.addListener(handler);
      return () => chrome.storage.onChanged.removeListener(handler);
    } catch (_) {
      return () => {};
    }
  }

  PV.config = {
    DEFAULTS,
    SEVERITIES,
    MAX_INSPECT_CEILING,
    normalize,
    read,
    write,
    subscribe,
    areaFor
  };
})(typeof self !== 'undefined' ? self : globalThis);
