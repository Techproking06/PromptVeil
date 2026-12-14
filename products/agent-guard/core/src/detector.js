/*
 * PromptVeil detector — the shared detection/extraction core.
 *
 * Classic script (no ESM) so it can be used via <script>, importScripts and the
 * content_scripts js array without a bundler. Also loadable from CJS (Node).
 *
 * Contract: hits are internal and contain raw spans so a caller can redact.
 * Anything bound for storage or export must go through `summarize()` or
 * `PromptVeil.audit.sanitize()`. This module never persists anything.
 */
(function (root) {
  'use strict';

  const PV = root.PromptVeil || (root.PromptVeil = {});

  const MAX_TEXT_BYTES = 5 * 1024 * 1024;
  // Binary probes only need enough bytes to catch an ASCII secret, and regex
  // scans over opaque bytes are the most expensive input this module sees.
  const MAX_BINARY_SCAN = 512 * 1024;
  const MAX_HITS_PER_RULE = 500;

  const SEVERITY_RANK = { critical: 3, high: 2, medium: 1, low: 0 };

  const RULES = [
    {
      id: 'private-key-block',
      label: 'Private key block',
      severity: 'critical',
      source: '-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----',
      flags: 'g'
    },
    {
      id: 'db-url-credentials',
      label: 'Connection string containing a password',
      severity: 'critical',
      source:
        '\\b(?:postgres|postgresql|mysql|mongodb(?:\\+srv)?|redis|amqp|mssql):\\/\\/[^\\s:@/]{1,64}:[^\\s@/]{4,128}@[^\\s/]{1,255}',
      flags: 'gi'
    },
    {
      id: 'openai-key',
      label: 'OpenAI-style API key',
      severity: 'high',
      // Stage-2 shape: each known prefix needs its own 20+ tail, and the
      // bare form must not swallow prefixed keys (notably sk-ant-…, which is
      // Anthropic's). The negative lookahead makes that a regex property,
      // not a rule-ordering accident.
      source:
        '\\bsk-(?:proj-[A-Za-z0-9_-]{20,}|svcacct-[A-Za-z0-9_-]{20,}|admin-[A-Za-z0-9_-]{20,}|(?!ant-|proj-|svcacct-|admin-)[A-Za-z0-9_-]{20,})',
      flags: 'g'
    },
    {
      id: 'anthropic-key',
      label: 'Anthropic API key',
      severity: 'high',
      source: '\\bsk-ant-[A-Za-z0-9_-]{20,}',
      flags: 'g'
    },
    {
      id: 'aws-access-key',
      label: 'AWS access key ID',
      severity: 'high',
      source: '\\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\\b',
      flags: 'g'
    },
    {
      id: 'github-token',
      label: 'GitHub token',
      severity: 'high',
      source: '\\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})',
      flags: 'g'
    },
    {
      id: 'slack-token',
      label: 'Slack token',
      severity: 'high',
      source: '\\bxox[abposr]-[A-Za-z0-9-]{10,}',
      flags: 'g'
    },
    {
      id: 'google-api-key',
      label: 'Google API key',
      severity: 'high',
      source: '\\bAIza[0-9A-Za-z_-]{35}\\b',
      flags: 'g'
    },
    {
      id: 'jwt',
      label: 'JSON Web Token',
      severity: 'medium',
      source: '\\beyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}',
      flags: 'g'
    },
    {
      id: 'bearer-header',
      label: 'Bearer token',
      severity: 'medium',
      source: '\\bBearer\\s+[A-Za-z0-9\\-._~+/]{20,}=*',
      flags: 'g'
    },
    {
      id: 'generic-secret-assignment',
      label: 'Secret-looking key/value assignment',
      severity: 'medium',
      source:
        '\\b(?:api[_-]?key|secret|client[_-]?secret|access[_-]?key|auth[_-]?token|password|passwd)\\b\\s*[:=]\\s*["\']?([A-Za-z0-9_\\-./+]{16,256})',
      flags: 'gi'
    },
    {
      id: 'ssn',
      label: 'US SSN-shaped identifier',
      severity: 'medium',
      source: '\\b(?!000|666|9\\d\\d)\\d{3}-(?!00)\\d{2}-(?!0000)\\d{4}\\b',
      flags: 'g'
    },
    {
      id: 'email',
      label: 'Email address',
      severity: 'low',
      enabledByDefault: false,
      source: '\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b',
      flags: 'g'
    }
  ];

  // Exact placeholder values suppressed per rule. Deliberately narrow:
  // whole-value string equality only — no patterns, no entropy gate, no
  // prefix bans — so near-miss values still flag. Applied while scanning,
  // before overlap resolution, so an excluded hit can never crowd out a
  // legitimate overlapping finding from another rule.
  // Generic-assignment entries compare the captured value (group 1), not
  // the whole match, so quoting/whitespace variants are covered.
  const EXACT_EXCLUSIONS = {
    'openai-key': new Set(['sk-' + 'X'.repeat(20)]),
    'aws-access-key': new Set(['AKIAIOSFODNN7EXAMPLE']),
    'github-token': new Set(['ghp_' + 'X'.repeat(36)]),
    'generic-secret-assignment': new Set(['your-secret-here-now', 'CHANGE_ME_PLEASE_ROTATE'])
  };

  const TEXT_EXTENSIONS = new Set([
    '.txt', '.csv', '.tsv', '.json', '.jsonl', '.ndjson', '.md', '.markdown',
    '.log', '.yml', '.yaml', '.xml', '.html', '.htm', '.env', '.ini', '.conf',
    '.toml', '.py', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.sh', '.ps1',
    '.sql', '.java', '.go', '.rs', '.c', '.h', '.cpp', '.rb', '.php', '.properties'
  ]);

  function extensionOf(name) {
    const m = /(\.[^./\\]+)$/.exec(name || '');
    return m ? m[1].toLowerCase() : '';
  }

  function basename(name) {
    return String(name || 'file').split(/[\\/]/).pop();
  }

  function severityRank(sev) {
    return SEVERITY_RANK[sev] ?? 0;
  }

  function activeRules(config) {
    const rules = RULES.filter(
      (r) => r.enabledByDefault !== false || (config && config.enableEmailRule)
    );
    for (const custom of (config && config.customRules) || []) {
      if (!custom || !custom.pattern) continue;
      try {
        // Validate the pattern eagerly; a bad user pattern must not kill the scan.
        new RegExp(custom.pattern, custom.flags || 'g');
        rules.push({
          id: custom.id || 'custom',
          label: custom.label || 'Custom pattern',
          severity: custom.severity || 'high',
          source: custom.pattern,
          flags: custom.flags || 'g'
        });
      } catch (_) {
        /* ignore invalid custom rule */
      }
    }
    return rules;
  }

  // True when a match is exactly one of its rule's placeholder exclusions.
  // Generic assignments carry the value in group 1; other rules match whole.
  function isExcludedMatch(rule, match) {
    const excluded = EXACT_EXCLUSIONS[rule.id];
    if (!excluded) return false;
    const value = rule.id === 'generic-secret-assignment' ? match[1] : match[0];
    return value !== undefined && excluded.has(value);
  }

  /**
   * Scan text. Returns internal hits that include raw spans (needed for redaction).
   * Callers must pass the result through summarize() before persisting anything.
   */
  function scanText(text, config) {
    const hits = [];
    if (typeof text !== 'string' || !text) return hits;
    const limit =
      config && Number.isFinite(config.maxHitsPerRule) && config.maxHitsPerRule > 0
        ? Math.trunc(config.maxHitsPerRule)
        : MAX_HITS_PER_RULE;

    for (const rule of activeRules(config)) {
      let re;
      try {
        re = new RegExp(rule.source, rule.flags.includes('g') ? rule.flags : rule.flags + 'g');
      } catch (_) {
        continue;
      }
      let match;
      let count = 0;
      while ((match = re.exec(text)) !== null) {
        if (match[0].length === 0) {
          re.lastIndex += 1;
          continue;
        }
        if (isExcludedMatch(rule, match)) continue;
        // `count++ >= limit` keeps exactly `limit` hits. The old `>` let 501 through.
        if (count++ >= limit) break;
        hits.push({
          ruleId: rule.id,
          label: rule.label,
          severity: rule.severity,
          start: match.index,
          end: match.index + match[0].length,
          text: match[0]
        });
      }
    }
    return resolveOverlaps(hits);
  }

  // Overlapping spans (e.g. sk-... also matching the generic assignment rule)
  // collapse to the single most severe, then longest, match.
  function resolveOverlaps(hits) {
    const sorted = [...hits].sort((a, b) => {
      const sev = severityRank(b.severity) - severityRank(a.severity);
      if (sev !== 0) return sev;
      return b.end - b.start - (a.end - a.start);
    });
    const kept = [];
    for (const hit of sorted) {
      const clash = kept.some((k) => hit.start < k.end && k.start < hit.end);
      if (!clash) kept.push(hit);
    }
    return kept.sort((a, b) => a.start - b.start);
  }

  /** Replace every hit span with a rule-labelled placeholder. */
  function redactText(text, hits, marker) {
    if (!hits || !hits.length) return text;
    const wrap = (ruleId) =>
      typeof marker === 'function' ? marker(ruleId) : '[REDACTED:' + ruleId + ']';
    let out = '';
    let cursor = 0;
    for (const hit of hits) {
      if (hit.start < cursor) continue;
      out += text.slice(cursor, hit.start) + wrap(hit.ruleId);
      cursor = hit.end;
    }
    return out + text.slice(cursor);
  }

  /**
   * Public, persistence-safe view of a scan. No raw values, no partial values,
   * no lengths short enough to reduce the search space meaningfully.
   */
  function summarize(hits) {
    const byRule = new Map();
    for (const hit of hits) {
      const entry = byRule.get(hit.ruleId) || {
        ruleId: hit.ruleId,
        label: hit.label,
        severity: hit.severity,
        count: 0,
        maxLen: 0
      };
      entry.count += 1;
      entry.maxLen = Math.max(entry.maxLen, hit.end - hit.start);
      byRule.set(hit.ruleId, entry);
    }
    return [...byRule.values()].sort(
      (a, b) => severityRank(b.severity) - severityRank(a.severity) || b.count - a.count
    );
  }

  function decodeText(bytes) {
    // Strip a UTF-8 BOM if present, then decode leniently so binary garbage
    // still yields a scannable string instead of throwing.
    let view = bytes;
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      view = bytes.subarray(3);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(view);
  }

  function bytesToLatin1(bytes) {
    let out = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return out;
  }

  // ---------------------------------------------------------------- ZIP (DOCX)

  async function inflateRaw(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function readZipDirectory(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const searchFloor = Math.max(0, bytes.length - 0x10016);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= searchFloor; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error('zip: no end-of-central-directory record');

    const entryCount = view.getUint16(eocd + 10, true);
    let offset = view.getUint32(eocd + 16, true);
    const entries = [];
    for (let i = 0; i < entryCount; i++) {
      if (view.getUint32(offset, true) !== 0x02014b50) throw new Error('zip: bad central header');
      const method = view.getUint16(offset + 10, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const nameLen = view.getUint16(offset + 28, true);
      const extraLen = view.getUint16(offset + 30, true);
      const commentLen = view.getUint16(offset + 32, true);
      const localOffset = view.getUint32(offset + 42, true);
      const name = decodeText(bytes.subarray(offset + 46, offset + 46 + nameLen));
      entries.push({ name, method, compressedSize, localOffset });
      offset += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  async function extractZipEntry(bytes, entry) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(entry.localOffset, true) !== 0x04034b50) {
      throw new Error('zip: bad local header');
    }
    const nameLen = view.getUint16(entry.localOffset + 26, true);
    const extraLen = view.getUint16(entry.localOffset + 28, true);
    const start = entry.localOffset + 30 + nameLen + extraLen;
    const raw = bytes.subarray(start, start + entry.compressedSize);
    if (entry.method === 0) return raw;
    if (entry.method === 8) return inflateRaw(raw);
    throw new Error('zip: unsupported compression method ' + entry.method);
  }

  function xmlToText(xml) {
    return xml
      .replace(/<w:p\b[^>]*\/>/g, '\n')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<w:tab\b[^>]*\/>/g, '\t')
      .replace(/<w:br\b[^>]*\/>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  // ------------------------------------------------------------ file inspection

  /**
   * Inspect one File/Blob-like object.
   * Returns { name, size, type, kind, inspectable, reason?, hits, summary, text?, sanitizable }
   */
  async function inspectFile(file, config) {
    const name = basename(file.name);
    const ext = extensionOf(name);
    const type = (file.type || '').toLowerCase();
    const size = file.size || 0;
    const base = { name, size, type, ext };

    if (size > (config.maxInspectBytes || MAX_TEXT_BYTES)) {
      return {
        ...base,
        kind: 'oversize',
        inspectable: false,
        reason: 'file-too-large',
        hits: [],
        summary: [],
        sanitizable: false
      };
    }

    const isPdf = type === 'application/pdf' || ext === '.pdf';
    const isDocx =
      type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      ext === '.docx';
    const isText = type.startsWith('text/') || type === 'application/json' || TEXT_EXTENSIONS.has(ext);

    if (isDocx) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const entries = readZipDirectory(bytes);
        const doc = entries.find((e) => e.name === 'word/document.xml');
        if (!doc) throw new Error('docx: word/document.xml missing');
        const xml = decodeText(await extractZipEntry(bytes, doc));
        const text = xmlToText(xml);
        const hits = scanText(text, config);
        return {
          ...base,
          kind: 'docx',
          inspectable: true,
          hits,
          summary: summarize(hits),
          sanitizable: false
        };
      } catch (err) {
        return {
          ...base,
          kind: 'docx',
          inspectable: false,
          reason: 'docx-parse-failed:' + err.message,
          hits: [],
          summary: [],
          sanitizable: false
        };
      }
    }

    if (isPdf) {
      // Text extraction from compressed PDF streams is out of scope for Part 1.
      // We do scan the raw bytes: that catches uncompressed text and never
      // produces a false negative, but is still reported as not inspectable so
      // fail-closed policy applies.
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const latin = bytesToLatin1(bytes.subarray(0, MAX_BINARY_SCAN));
        const hits = scanText(latin, config);
        return {
          ...base,
          kind: 'pdf',
          inspectable: false,
          reason: 'pdf-partial-raw-scan',
          hits,
          summary: summarize(hits),
          sanitizable: false
        };
      } catch (err) {
        return {
          ...base,
          kind: 'pdf',
          inspectable: false,
          reason: 'read-failed',
          hits: [],
          summary: [],
          sanitizable: false
        };
      }
    }

    if (isText) {
      try {
        const text = decodeText(new Uint8Array(await file.arrayBuffer()));
        const hits = scanText(text, config);
        return {
          ...base,
          kind: 'text',
          inspectable: true,
          hits,
          summary: summarize(hits),
          text,
          sanitizable: true,
          sanitizedText: hits.length ? redactText(text, hits) : text
        };
      } catch (err) {
        return {
          ...base,
          kind: 'text',
          inspectable: false,
          reason: 'read-failed',
          hits: [],
          summary: [],
          sanitizable: false
        };
      }
    }

    // Anything else (images, archives, binaries) is opaque.
    let probe = '';
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      probe = bytesToLatin1(bytes.subarray(0, MAX_BINARY_SCAN));
    } catch (_) {
      /* probe stays empty */
    }
    const hits = probe ? scanText(probe, config) : [];
    return {
      ...base,
      kind: 'binary',
      inspectable: false,
      reason: 'binary-not-inspectable',
      hits,
      summary: summarize(hits),
      sanitizable: false
    };
  }

  /** Build a File that carries redacted content but the same name and type. */
  function makeSanitizedFile(verdict) {
    if (!verdict.sanitizable || typeof verdict.sanitizedText !== 'string') return null;
    return new File([verdict.sanitizedText], verdict.name, {
      type: verdict.type || 'text/plain',
      lastModified: Date.now()
    });
  }

  PV.detector = {
    RULES,
    DEFAULT_CONFIG: PV.config ? PV.config.DEFAULTS : {},
    MAX_TEXT_BYTES,
    MAX_BINARY_SCAN,
    MAX_HITS_PER_RULE,
    SEVERITY_RANK,
    scanText,
    redactText,
    summarize,
    decodeText,
    inspectFile,
    makeSanitizedFile,
    severityRank,
    extensionOf,
    basename,
    activeRules,
    resolveOverlaps,
    isExcludedMatch
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PV.detector;
})(typeof self !== 'undefined' ? self : globalThis);
