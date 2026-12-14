/*
 * PromptVeil audit.
 *
 * Sanitisation happens at emit time, not at storage time: every record is
 * rebuilt from an allowlist, values are scrubbed with the detector, URLs lose
 * their query string and fragment, and file names lose directory components.
 *
 * The allowlist is the security boundary. A new field is invisible to the audit
 * log until it is added here, which is the intended failure mode.
 */
(function (root) {
  'use strict';

  const PV = root.PromptVeil || (root.PromptVeil = {});

  const TOP_KEYS = new Set([
    'ts',
    'layer',
    'surface',
    'kind',
    'outcome',
    'reason',
    'method',
    'url',
    'enforced',
    'encoding',
    'tabId',
    'action',
    'durationMs',
    'files',
    'rules'
  ]);

  const FILE_KEYS = new Set(['name', 'size', 'type', 'ext', 'kind', 'inspectable', 'reason', 'sanitizable']);
  const RULE_KEYS = new Set(['ruleId', 'label', 'severity', 'count', 'maxLen']);

  const MAX_STRING = 400;
  const MAX_NAME = 120;
  const MAX_URL = 300;

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function scan(text, config) {
    return PV.detector ? PV.detector.scanText(text, config) : [];
  }

  /** Remove control characters, scrub every detected secret, cap the length. */
  function cleanString(value, config, cap) {
    let text = String(value == null ? '' : value);
    // eslint-disable-next-line no-control-regex
    text = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
    if (PV.detector && text) {
      const hits = scan(text, config);
      if (hits.length) text = PV.detector.redactText(text, hits);
    }
    const limit = cap || MAX_STRING;
    if (text.length > limit) text = text.slice(0, limit - 1) + '…';
    return text;
  }

  /**
   * Keep origin + path, drop query and fragment. Query strings routinely carry
   * tokens, and the fragment can carry an OAuth response.
   */
  function sanitizeUrl(value, config) {
    if (typeof value !== 'string' || !value) return '';
    let base = value;
    try {
      const parsed = new URL(value);
      base = parsed.origin === 'null' ? parsed.pathname : parsed.origin + parsed.pathname;
    } catch (_) {
      base = value.split(/[?#]/, 1)[0];
    }
    return cleanString(base, config, MAX_URL);
  }

  /** File names lose directory components and any secret-shaped substring. */
  function sanitizeName(value, config) {
    if (typeof value !== 'string' || !value) return 'file';
    const base = value.split(/[\\/]/).pop() || 'file';
    return cleanString(base, config, MAX_NAME);
  }

  function sanitizeNumber(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function sanitizeFile(file, config) {
    if (!isObject(file)) return null;
    const out = {};
    for (const key of Object.keys(file)) {
      if (!FILE_KEYS.has(key)) continue;
      const value = file[key];
      if (key === 'name') out.name = sanitizeName(value, config);
      else if (key === 'size') out.size = sanitizeNumber(value, 0);
      else if (key === 'inspectable' || key === 'sanitizable') out[key] = value === true;
      else if (key === 'reason') out.reason = value == null ? null : cleanString(value, config, 200);
      else out[key] = cleanString(value, config, 80);
    }
    return out;
  }

  function sanitizeRule(rule, config) {
    if (!isObject(rule)) return null;
    const out = {};
    for (const key of Object.keys(rule)) {
      if (!RULE_KEYS.has(key)) continue;
      const value = rule[key];
      if (key === 'count' || key === 'maxLen') out[key] = sanitizeNumber(value, 0);
      else if (key === 'severity') out.severity = cleanString(value, config, 20);
      else out[key] = cleanString(value, config, 200);
    }
    return out;
  }

  /** Rebuild a record from the allowlist. Returns null for non-objects. */
  function sanitize(record, config) {
    if (!isObject(record)) return null;
    const out = {};
    const cfg = config || (PV.config ? PV.config.DEFAULTS : {});

    for (const key of Object.keys(record)) {
      if (!TOP_KEYS.has(key)) continue;
      const value = record[key];

      if (key === 'url') {
        out.url = sanitizeUrl(value, cfg);
      } else if (key === 'files') {
        if (Array.isArray(value)) out.files = value.map((f) => sanitizeFile(f, cfg)).filter(Boolean);
      } else if (key === 'rules') {
        if (Array.isArray(value)) out.rules = value.map((r) => sanitizeRule(r, cfg)).filter(Boolean);
      } else if (key === 'ts' || key === 'tabId' || key === 'durationMs') {
        out[key] = sanitizeNumber(value, 0);
      } else if (key === 'enforced') {
        out.enforced = value === true;
      } else if (typeof value === 'string') {
        out[key] = cleanString(value, cfg, 200);
      } else if (typeof value === 'number' || typeof value === 'boolean') {
        out[key] = value;
      }
    }
    return out;
  }

  /**
   * Append/list/clear a sanitised ring buffer over any chrome.storage-like area.
   * `area` needs async get(key) -> object and set(object).
   */
  function createStore(options) {
    const opts = options || {};
    if (!opts.area || typeof opts.area.get !== 'function' || typeof opts.area.set !== 'function') {
      throw new Error('audit.createStore: storage area with get/set is required');
    }
    const key = opts.key || 'events';
    const limit = Number.isFinite(opts.limit) ? opts.limit : 300;
    let config = opts.config || null;

    return {
      setConfig(next) {
        config = next;
      },

      async append(record) {
        const clean = sanitize(record, config);
        if (!clean) return null;
        const data = await opts.area.get(key);
        const events = Array.isArray(data && data[key]) ? data[key] : [];
        events.unshift(clean);
        await opts.area.set({ [key]: events.slice(0, limit) });
        return clean;
      },

      async list() {
        const data = await opts.area.get(key);
        const events = Array.isArray(data && data[key]) ? data[key] : [];
        return events;
      },

      async clear() {
        await opts.area.set({ [key]: [] });
      },

      async export() {
        const events = await this.list();
        return {
          schema: 'promptveil.audit/1',
          exportedAt: new Date().toISOString(),
          count: events.length,
          // Sanitise again on the way out: storage may predate this build.
          events: events.map((event) => sanitize(event, config)).filter(Boolean)
        };
      }
    };
  }

  PV.audit = {
    TOP_KEYS,
    FILE_KEYS,
    RULE_KEYS,
    cleanString,
    sanitizeUrl,
    sanitizeName,
    sanitize,
    createStore
  };
})(typeof self !== 'undefined' ? self : globalThis);
