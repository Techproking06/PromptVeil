/*
 * PromptVeil service worker.
 *
 * Two jobs:
 *  1. Single writer for the sanitised event log (chrome.storage.local).
 *  2. Optional network guard built on chrome.debugger + the CDP Fetch domain.
 *
 * The network guard is the enforcement backstop. DOM interception can be
 * missed (programmatic fetch, form.submit(), sendBeacon, a page that grabs
 * `input.files` at a different time). CDP `Fetch.requestPaused` sees the actual
 * request before it leaves the browser, so it catches those paths for the
 * origins listed in `networkPatterns`.
 *
 * This is deliberately NOT webRequestBlocking: MV3 removed the blocking form of
 * webRequest for normal extensions, and even where it existed it could not be
 * trusted to expose request bodies. CDP is the documented escape hatch, at the
 * cost of a visible "started debugging this browser" infobar and a hard
 * conflict with an open DevTools window on the same tab.
 *
 * Detection and the allow/block decision come from the shared core. This file
 * owns transport, guard lifecycle and persistence only.
 */
importScripts(
  './core/config.js',
  './core/detector.js',
  './core/policy.js',
  './core/audit.js',
  './core/vault.js'
);

const PV = self.PromptVeil;
const D = PV.detector;
const P = PV.policy;

const LOG_KEY = 'events';
const LOG_LIMIT = 300;

const guards = new Map(); // tabId -> guard state

const store = PV.audit.createStore({
  area: chrome.storage.local,
  key: LOG_KEY,
  limit: LOG_LIMIT,
  config: PV.config.normalize(null)
});

let currentConfig = PV.config.normalize(null);

async function getConfig() {
  currentConfig = await PV.config.read();
  store.setConfig(currentConfig);
  return currentConfig;
}

async function appendEvent(record) {
  await store.append(record);
  await refreshBadge();
}

async function refreshBadge() {
  try {
    const events = await store.list();
    const blocked = events.filter(
      (e) => (e.outcome === 'blocked' || e.enforced === true) && Date.now() - e.ts < 60 * 60 * 1000
    ).length;
    await chrome.action.setBadgeBackgroundColor({ color: blocked ? '#dc2626' : '#15803d' });
    await chrome.action.setBadgeText({ text: blocked ? String(blocked) : '' });
  } catch (_) {
    /* action unavailable in some contexts */
  }
}

// ------------------------------------------------------------------ network

function patternMatchesUrl(pattern, url) {
  if (typeof pattern !== 'string' || typeof url !== 'string') return false;
  let source = '^';
  for (const char of pattern) {
    if (char === '*') source += '.*';
    else if (char === '?') source += '.';
    else source += char.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
  }
  try {
    return new RegExp(source + '$').test(url);
  } catch (_) {
    return false;
  }
}

async function resolveTabTarget(tabId) {
  const targets = await chrome.debugger.getTargets();
  const target = targets.find((t) => t.tabId === tabId && t.type === 'page');
  if (target && target.url) return target;
  // Fallback for targets the debugger list does not expose. `tab.url` is only
  // present when the extension has host permission for the tab.
  try {
    const tab = await chrome.tabs.get(tabId);
    if (tab && tab.url) return { tabId, url: tab.url, type: 'page' };
  } catch (_) {
    /* tab is gone */
  }
  return null;
}

function patternToOriginPattern(pattern) {
  if (pattern === '*') return '*';
  const match = /^(\*|[a-z][a-z0-9+.-]*):\/\/([^/]*)(?:\/.*)?$/i.exec(pattern);
  if (!match) return null;
  return `${match[1]}://${match[2]}/*`;
}

function patternCoversUrl(pattern, url) {
  if (patternMatchesUrl(pattern, url)) return true;
  // Fetch patterns are usually path-scoped (`*://chatgpt.com/backend-api/*`).
  // The tab URL is the page, not an API request, so require the pattern's
  // origin scope to cover the tab. This does not widen Fetch interception:
  // the original patterns are what get sent to Fetch.enable.
  const scope = patternToOriginPattern(pattern);
  return scope ? patternMatchesUrl(scope, url) : false;
}

async function assertCoverage(tabId, patterns) {
  if (!Array.isArray(patterns) || !patterns.length) {
    throw new Error('Network guard not armed: no Fetch URL patterns are configured.');
  }
  const target = await resolveTabTarget(tabId);
  if (!target || !target.url) {
    throw new Error('Network guard not armed: the tab URL could not be determined.');
  }
  const matched = patterns.filter((pattern) => patternCoversUrl(pattern, target.url));
  if (!matched.length) {
    throw new Error(
      `Network guard not armed: no configured pattern covers ${target.url} ` +
        `(configured: ${patterns.join(', ')}).`
    );
  }
  return { url: target.url, matched };
}

async function enableGuard(tabId) {
  if (tabId == null) throw new Error('Network guard not armed: no tab selected.');

  const config = await getConfig();
  const patterns = Array.isArray(config.networkPatterns)
    ? config.networkPatterns.filter((pattern) => typeof pattern === 'string' && pattern)
    : [];

  // Refuse before attaching: a misleading infobar is worse than a clear error.
  let coverage = await assertCoverage(tabId, patterns);

  try {
    await chrome.debugger.attach({ tabId }, '1.3');
  } catch (err) {
    const message = String(err && err.message);
    if (/another debugger/i.test(message)) {
      throw new Error(
        'Network guard not armed: another debugger is attached to this tab (close DevTools and retry).'
      );
    }
    if (!/already attached/i.test(message)) throw err;
  }

  try {
    // Re-check after the infobar appears: the tab may have navigated while the
    // attach was in flight.
    coverage = await assertCoverage(tabId, patterns);
    await chrome.debugger.sendCommand({ tabId }, 'Network.enable', {});
    await chrome.debugger.sendCommand({ tabId }, 'Fetch.enable', {
      patterns: patterns.map((urlPattern) => ({
        urlPattern,
        requestStage: 'Request'
      }))
    });
  } catch (err) {
    // Do not leave an attached-but-not-intercepting session behind.
    await chrome.debugger.detach({ tabId }).catch(() => {});
    throw err;
  }

  guards.set(tabId, {
    tabId,
    url: PV.audit.sanitizeUrl(coverage.url, config),
    patterns: [...patterns],
    matchedPatterns: coverage.matched,
    attached: true,
    fetchEnabled: true,
    armedAt: Date.now(),
    pausedCount: 0,
    inspectedCount: 0,
    blockedCount: 0,
    uninspectableCount: 0,
    lastPausedAt: null,
    lastInspectedAt: null,
    lastError: null,
    detachedReason: null,
    detachedAt: null
  });

  return { tabId, url: coverage.url, patterns: coverage.matched };
}

async function disableGuard(tabId) {
  guards.delete(tabId);
  try {
    await chrome.debugger.sendCommand({ tabId }, 'Fetch.disable', {});
  } catch (_) {
    /* tab may be gone */
  }
  try {
    await chrome.debugger.detach({ tabId });
  } catch (_) {
    /* already detached */
  }
}

function bodyFromEvent(params) {
  const request = params.request || {};
  if (Array.isArray(request.postDataEntries) && request.postDataEntries.length) {
    // CDP hands binary bodies over as base64 chunks. We only need an ASCII-view
    // for pattern matching, so latin1 decoding of the bytes is sufficient.
    let binary = '';
    for (const entry of request.postDataEntries) {
      if (!entry || !entry.bytes) continue;
      try {
        binary += atob(entry.bytes);
      } catch (_) {
        /* skip malformed chunk */
      }
    }
    if (binary) return { body: binary, encoding: 'base64-bytes' };
  }
  if (typeof request.postData === 'string' && request.postData) {
    return { body: request.postData, encoding: 'postData' };
  }
  return { body: '', encoding: 'unavailable' };
}

function classifyPausedRequest(request, body, encoding, config, missingReason) {
  const base = {
    ts: Date.now(),
    layer: 'network',
    surface: 'browser.network',
    kind: 'request',
    method: request && request.method,
    url: request && request.url,
    files: [],
    rules: []
  };

  const decision = P.decide({
    hits: body ? D.scanText(body, config) : [],
    inspectable: !!body,
    surface: 'browser.network',
    config,
    // The network layer cannot rewrite a body. A match always fails the request.
    canRedact: false
  });

  if (decision.action === P.ACTIONS.ALLOW) {
    return { action: 'continue', record: decision.reason === 'clean' ? null : { ...base, outcome: 'allowed', reason: decision.reason } };
  }

  if (decision.reason === P.REASONS.NOT_INSPECTABLE) {
    return {
      action: 'block-uninspectable',
      record: {
        ...base,
        outcome: 'uninspectable',
        reason: missingReason || 'request-body-unavailable',
        encoding,
        enforced: true
      }
    };
  }

  return {
    action: 'block',
    record: {
      ...base,
      outcome: 'blocked',
      reason: 'sensitive-content-in-request',
      encoding,
      enforced: true,
      rules: D.summarize(decision.hits).map((r) => ({
        ruleId: r.ruleId,
        label: r.label,
        severity: r.severity,
        count: r.count
      }))
    }
  };
}

async function handlePaused(source, params) {
  const tabId = source.tabId;
  const { requestId, request } = params;
  const networkId = params.networkId;
  const state = guards.get(tabId);

  const continueRequest = () =>
    chrome.debugger.sendCommand({ tabId }, 'Fetch.continueRequest', { requestId }).catch(() => {});

  const blockRequest = () =>
    chrome.debugger
      .sendCommand({ tabId }, 'Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
      .catch(() => {});

  const notifyBlocked = () =>
    chrome.tabs.sendMessage(tabId, { type: 'pv-network-block' }).catch(() => {});

  if (state) {
    state.pausedCount += 1;
    state.lastPausedAt = Date.now();
  }

  let config = null;
  try {
    if (!request) return await continueRequest();

    let { body, encoding } = bodyFromEvent(params);
    // Bodyless requests have nothing to inspect. `hasPostData` is the reliable
    // signal: Chrome may omit postData even when it is true.
    if (!body && !request.hasPostData) return await continueRequest();

    config = await getConfig();

    let missingReason = 'request-body-unavailable';
    if (!body) {
      if (!networkId) {
        missingReason = 'network-id-unavailable';
      } else {
        // `Network.getRequestPostData` expects the Network request id, not the
        // Fetch request id. CDP supplies the former separately as networkId.
        try {
          const { postData } = await chrome.debugger.sendCommand(
            { tabId },
            'Network.getRequestPostData',
            { requestId: networkId }
          );
          if (postData) {
            body = postData;
            encoding = 'network-postData';
          }
        } catch (_) {
          /* fall through as uninspectable */
        }
      }
    }

    if (body && state) {
      state.inspectedCount += 1;
      state.lastInspectedAt = Date.now();
    }
    const verdict = classifyPausedRequest(request, body, encoding, config, missingReason);
    if (verdict.record) await appendEvent(verdict.record).catch(() => {});

    if (verdict.action === 'continue') return await continueRequest();

    if (state) {
      if (verdict.action === 'block') state.blockedCount += 1;
      if (verdict.action === 'block-uninspectable') {
        state.uninspectableCount += 1;
        state.blockedCount += 1;
      }
      state.lastError = verdict.record && verdict.record.reason ? verdict.record.reason : null;
    }

    await notifyBlocked();
    return await blockRequest();
  } catch (err) {
    const reason = String(err && err.message);
    if (state) state.lastError = reason;
    await appendEvent({
      ts: Date.now(),
      layer: 'network',
      surface: 'browser.network',
      kind: 'request',
      outcome: 'error',
      reason,
      method: request && request.method,
      url: request && request.url,
      files: [],
      rules: []
    }).catch(() => {});
    if (!config || config.failClosed !== false) return await blockRequest();
    return await continueRequest();
  }
}

chrome.debugger.onEvent.addListener((source, method, params) => {
  if (method === 'Fetch.requestPaused') {
    void handlePaused(source, params);
  }
});

function handleGuardDetach(source, reason) {
  if (!source || source.tabId == null) return;
  const state = guards.get(source.tabId);
  if (!state) return;
  state.attached = false;
  state.fetchEnabled = false;
  state.detachedReason = reason;
  state.detachedAt = Date.now();
  void appendEvent({
    ts: Date.now(),
    layer: 'network',
    surface: 'browser.network',
    kind: 'lifecycle',
    outcome: 'guard-detached',
    reason,
    files: [],
    rules: []
  });
}

chrome.debugger.onDetach.addListener(handleGuardDetach);

chrome.tabs.onRemoved.addListener((tabId) => {
  if (guards.has(tabId)) void disableGuard(tabId);
});

// ------------------------------------------------------------------ messages

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return;

  if (message.type === 'pv-log') {
    // The audit store rebuilds the record from an allowlist and scrubs values,
    // so this is safe even if a caller sends more than it should.
    const record = { ...(message.record || {}) };
    delete record.raw;
    delete record.text;
    if (sender.tab && sender.tab.id != null) record.tabId = sender.tab.id;
    void appendEvent(record);
    sendResponse({ ok: true });
    return true;
  }

  if (message.type === 'guard-enable') {
    enableGuard(message.tabId)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((err) => sendResponse({ ok: false, error: String(err && err.message) }));
    return true;
  }

  if (message.type === 'guard-disable') {
    disableGuard(message.tabId)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err && err.message) }));
    return true;
  }

  if (message.type === 'guard-status') {
    const tabId = message.tabId;
    const state = tabId != null ? guards.get(tabId) : null;
    void chrome.debugger
      .getTargets()
      .then((targets) =>
        sendResponse({
          armed: [...guards.values()].filter((s) => s.attached && s.fetchEnabled).map((s) => s.tabId),
          state: state ? { ...state } : null,
          targets: targets.length
        })
      )
      .catch(() =>
        sendResponse({
          armed: [],
          state: state ? { ...state } : null,
          targets: 0
        })
      );
    return true;
  }

  if (message.type === 'pv-tab-id') {
    // Lets the content script publish its own tab id for the popup and for
    // in-extension automation. Tab ids are not secrets and pages cannot use them.
    sendResponse({ tabId: sender.tab && sender.tab.id != null ? sender.tab.id : null });
    return true;
  }

  if (message.type === 'pv-events') {
    void store.list().then((events) => sendResponse({ events }));
    return true;
  }

  if (message.type === 'pv-clear') {
    void store.clear().then(() => {
      void refreshBadge();
      sendResponse({ ok: true });
    });
    return true;
  }

  if (message.type === 'pv-vault-status') {
    void (async () => {
      try {
        sendResponse({
          available: PV.vault.isAvailable(),
          count: await PV.vault.count(),
          enabled: !!currentConfig.vault.enabled
        });
      } catch (err) {
        sendResponse({ available: false, count: 0, enabled: false, error: String(err && err.message) });
      }
    })();
    return true;
  }

  if (message.type === 'pv-vault-clear') {
    void PV.vault
      .clear()
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err && err.message) }));
    return true;
  }

  return undefined;
});

chrome.runtime.onInstalled.addListener(() => {
  void refreshBadge();
});
chrome.runtime.onStartup.addListener(() => {
  void refreshBadge();
});
