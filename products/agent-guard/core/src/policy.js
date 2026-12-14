/*
 * PromptVeil shared policy.
 *
 * The single place where a detection result becomes an action. Both guards call
 * into this module; no guard re-implements "should I block this?".
 *
 * Inputs are normalised: a list of hits (raw spans), whether the payload was
 * inspectable at all, and the surface that produced it. Outputs are one of
 * allow / redact / block plus a machine-readable reason.
 */
(function (root) {
  'use strict';

  const PV = root.PromptVeil || (root.PromptVeil = {});

  const ACTIONS = Object.freeze({ ALLOW: 'allow', REDACT: 'redact', BLOCK: 'block' });

  const REASONS = Object.freeze({
    CLEAN: 'clean',
    SENSITIVE: 'sensitive-content',
    NOT_INSPECTABLE: 'not-inspectable',
    UNINSPECTABLE_ALLOWED: 'uninspectable-allowed'
  });

  // Surfaces that can produce a replacement payload and therefore may honour
  // `sensitiveAction: 'redact'`. Enforcement-only surfaces must block.
  const REDACTABLE_SURFACES = new Set([
    'browser.dom.file',
    'browser.dom.text',
    'agent.prompt',
    'agent.context',
    'agent.tool.result'
  ]);

  function rank(severity) {
    return PV.detector ? PV.detector.severityRank(severity) : 0;
  }

  function minRank(config) {
    const min = config && config.policy ? config.policy.minSeverity : 'low';
    return rank(min);
  }

  /** Drop hits below the configured severity floor. */
  function filterHits(hits, config) {
    if (!Array.isArray(hits) || !hits.length) return [];
    const floor = minRank(config);
    if (floor <= 0) return hits;
    return hits.filter((hit) => rank(hit.severity) >= floor);
  }

  /**
   * Decide a single payload.
   *
   * @param {object} input
   * @param {Array}  input.hits        raw hits from detector.scanText
   * @param {boolean} [input.inspectable=true] false when content could not be read
   * @param {string} input.surface     e.g. 'browser.dom.file', 'agent.context'
   * @param {object} input.config      normalised config
   * @param {boolean} [input.canRedact] override the surface capability check
   */
  function decide(input) {
    const { hits, inspectable, surface, config, canRedact } = input || {};
    const kept = filterHits(hits, config);
    const mayRedact =
      typeof canRedact === 'boolean' ? canRedact : REDACTABLE_SURFACES.has(surface);

    if (kept.length > 0) {
      const wantsRedact =
        !!config && config.policy && config.policy.sensitiveAction === 'redact' && mayRedact;
      return {
        action: wantsRedact ? ACTIONS.REDACT : ACTIONS.BLOCK,
        reason: REASONS.SENSITIVE,
        hardBlock: true,
        hits: kept
      };
    }

    const wasInspected = inspectable !== false;
    if (!wasInspected) {
      const failClosed = !config || config.failClosed !== false;
      return {
        action: failClosed ? ACTIONS.BLOCK : ACTIONS.ALLOW,
        reason: failClosed ? REASONS.NOT_INSPECTABLE : REASONS.UNINSPECTABLE_ALLOWED,
        hardBlock: failClosed,
        hits: []
      };
    }

    return { action: ACTIONS.ALLOW, reason: REASONS.CLEAN, hardBlock: false, hits: [] };
  }

  /**
   * Decide a batch of file verdicts (one selection can hold several files).
   * One sensitive file blocks the whole batch: partial forwarding is a leak.
   */
  function decideFiles(verdicts, surface, config) {
    const list = Array.isArray(verdicts) ? verdicts : [];
    const anyHits = list.some((v) => filterHits(v && v.hits, config).length > 0);
    const anyUninspectable = list.some((v) => v && v.inspectable === false);

    if (anyHits) {
      const mayRedact = REDACTABLE_SURFACES.has(surface);
      const wantsRedact =
        !!config && config.policy && config.policy.sensitiveAction === 'redact' && mayRedact;
      return {
        action: wantsRedact ? ACTIONS.REDACT : ACTIONS.BLOCK,
        reason: REASONS.SENSITIVE,
        hardBlock: true
      };
    }

    if (anyUninspectable) {
      const failClosed = !config || config.failClosed !== false;
      return {
        action: failClosed ? ACTIONS.BLOCK : ACTIONS.ALLOW,
        reason: failClosed ? REASONS.NOT_INSPECTABLE : REASONS.UNINSPECTABLE_ALLOWED,
        hardBlock: failClosed
      };
    }

    return { action: ACTIONS.ALLOW, reason: REASONS.CLEAN, hardBlock: false };
  }

  /** Decide a text payload that is always fully inspectable once decoded. */
  function decideText(text, surface, config) {
    const hits = PV.detector ? PV.detector.scanText(String(text || ''), config) : [];
    return decide({ hits, inspectable: true, surface, config });
  }

  /** Persistence-safe view of a decision. */
  function describe(decision) {
    const out = {
      action: decision.action,
      reason: decision.reason,
      enforced: !!decision.hardBlock
    };
    if (Array.isArray(decision.hits) && decision.hits.length) {
      out.rules = PV.detector.summarize(decision.hits);
    }
    return out;
  }

  PV.policy = {
    ACTIONS,
    REASONS,
    REDACTABLE_SURFACES,
    filterHits,
    decide,
    decideFiles,
    decideText,
    describe
  };
})(typeof self !== 'undefined' ? self : globalThis);
