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
const syncInFlight = new Map(); // tabId -> in-flight automatic sync promise
const retryTimers = new Map(); // tabId -> retry timeout id
const retryAttempts = new Map(); // tabId -> retry count
const suppressedTabs = new Set(); // tabs where the user canceled debugging in the infobar
const SUPPRESSED_KEY = 'guardSuppressedTabs';
let fallbackPopupWindowId = null;

const SUPPORTED_MATCHES = (() => {
  try {
    const manifest = chrome.runtime.getManifest();
    const matches = [];
    for (const script of manifest.content_scripts || []) {
      for (const match of script.matches || []) {
        if (typeof match === 'string' && match) matches.push(match);
      }
    }
    return matches.length ? [...new Set(matches)] : ['https://chatgpt.com/*'];
  } catch (_) {
    return ['https://chatgpt.com/*'];
  }
})();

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
    throw new Error('Network guard unavailable: no Fetch URL patterns are configured.');
  }
  const target = await resolveTabTarget(tabId);
  if (!target || !target.url) {
    throw new Error('Network guard unavailable: the tab URL could not be determined.');
  }
  const matched = patterns.filter((pattern) => patternCoversUrl(pattern, target.url));
  if (!matched.length) {
    throw new Error(
      `Network guard unavailable: no configured pattern covers ${target.url} ` +
        `(configured: ${patterns.join(', ')}).`
    );
  }
  return { url: target.url, matched };
}

function friendlyAttachError(err) {
  const message = String(err && err.message);
  if (/another debugger/i.test(message)) {
    return 'Another debugger is attached to this tab (close DevTools; automatic protection will resume).';
  }
  return message;
}

async function attachDebugger(tabId) {
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
  } catch (err) {
    const message = String(err && err.message);
    if (/already attached/i.test(message)) {
      // The session may be our own from before a service-worker restart. A
      // command only succeeds when this extension owns the session; if DevTools
      // (or another extension) owns it, the probe fails and we report conflict.
      try {
        await chrome.debugger.sendCommand({ tabId }, 'Network.enable', {});
        return;
      } catch (_) {
        throw new Error(
          'Another debugger is attached to this tab (close DevTools; automatic protection will resume).'
        );
      }
    }
    if (/another debugger/i.test(message)) {
      throw new Error(
        'Another debugger is attached to this tab (close DevTools; automatic protection will resume).'
      );
    }
    throw err;
  }
}

async function enableGuard(tabId) {
  if (tabId == null) throw new Error('Network guard unavailable: no tab selected.');

  const config = await getConfig();
  const patterns = configuredPatterns(config);

  // Refuse before attaching: a misleading infobar is worse than a clear error.
  let coverage = await assertCoverage(tabId, patterns);

  await attachDebugger(tabId);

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
    automatic: true,
    armedAt: Date.now(),
    pausedCount: 0,
    inspectedCount: 0,
    blockedCount: 0,
    uninspectableCount: 0,
    lastPausedAt: null,
    lastInspectedAt: null,
    lastError: null,
    error: null,
    detachedReason: null,
    detachedAt: null
  });

  return { tabId, url: coverage.url, patterns: coverage.matched };
}

async function disableGuard(tabId) {
  clearRetry(tabId);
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

// ------------------------------------------------------- automatic protection

function configuredPatterns(config) {
  return Array.isArray(config.networkPatterns)
    ? config.networkPatterns.filter((pattern) => typeof pattern === 'string' && pattern)
    : [];
}

function patternsEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

function isSupportedUrl(url) {
  return typeof url === 'string' && SUPPORTED_MATCHES.some((pattern) => patternMatchesUrl(pattern, url));
}

async function getTabSafe(tabId) {
  try {
    return await chrome.tabs.get(tabId);
  } catch (_) {
    return null;
  }
}

function clearRetry(tabId) {
  const timer = retryTimers.get(tabId);
  if (timer) clearTimeout(timer);
  retryTimers.delete(tabId);
}

function persistSuppressedTabs() {
  try {
    if (chrome.storage && chrome.storage.session) {
      void chrome.storage.session
        .set({ [SUPPRESSED_KEY]: [...suppressedTabs].map(Number) })
        .catch(() => {});
    }
  } catch (_) {
    /* session storage unavailable */
  }
}

async function loadSuppressedTabs() {
  try {
    if (!chrome.storage || !chrome.storage.session) return;
    const data = await chrome.storage.session.get(SUPPRESSED_KEY);
    const ids = data && Array.isArray(data[SUPPRESSED_KEY]) ? data[SUPPRESSED_KEY] : [];
    for (const id of ids) if (Number.isFinite(Number(id))) suppressedTabs.add(Number(id));
  } catch (_) {
    /* ignore */
  }
}

function suppressTab(tabId) {
  suppressedTabs.add(tabId);
  persistSuppressedTabs();
}

function unsuppressTab(tabId) {
  if (suppressedTabs.delete(tabId)) persistSuppressedTabs();
}

function clearSuppressedTabs() {
  if (!suppressedTabs.size) return;
  suppressedTabs.clear();
  persistSuppressedTabs();
}

function isRetryableError(message) {
  if (/no configured pattern covers|no Fetch URL patterns|tab URL could not be determined|no tab selected/i.test(message)) {
    return false;
  }
  return true;
}

function markGuardFailure(tabId, url, config, patterns, message, detachedReason) {
  const existing = guards.get(tabId);
  if (existing) {
    existing.attached = false;
    existing.fetchEnabled = false;
    existing.error = message;
    existing.lastError = message;
    existing.patterns = [...patterns];
    if (detachedReason) existing.detachedReason = detachedReason;
    return existing;
  }
  const state = {
    tabId,
    url: url ? PV.audit.sanitizeUrl(url, config) : null,
    patterns: [...patterns],
    matchedPatterns: [],
    attached: false,
    fetchEnabled: false,
    automatic: true,
    armedAt: null,
    pausedCount: 0,
    inspectedCount: 0,
    blockedCount: 0,
    uninspectableCount: 0,
    lastPausedAt: null,
    lastInspectedAt: null,
    lastError: message,
    error: message,
    detachedReason: detachedReason || null,
    detachedAt: null
  };
  guards.set(tabId, state);
  return state;
}

function scheduleRetry(tabId) {
  if (retryTimers.has(tabId)) return;
  const attempt = retryAttempts.get(tabId) || 0;
  const delay = Math.min(3000, 800 + attempt * 600);
  retryAttempts.set(tabId, attempt + 1);
  const timer = setTimeout(() => {
    retryTimers.delete(tabId);
    void syncTab(tabId);
  }, delay);
  retryTimers.set(tabId, timer);
}

async function syncTab(tabId, options = {}) {
  if (tabId == null) return;
  if (syncInFlight.has(tabId)) return syncInFlight.get(tabId);
  const run = (async () => {
    const config = await getConfig();
    const tab = await getTabSafe(tabId);
    if (!tab) {
      clearRetry(tabId);
      unsuppressTab(tabId);
      retryAttempts.delete(tabId);
      if (guards.has(tabId)) await disableGuard(tabId);
      return;
    }
    const url = tab.url || tab.pendingUrl || '';
    if (!config.enabled) {
      clearRetry(tabId);
      if (guards.has(tabId)) await disableGuard(tabId);
      return;
    }
    if (!isSupportedUrl(url)) {
      clearRetry(tabId);
      unsuppressTab(tabId);
      retryAttempts.delete(tabId);
      if (guards.has(tabId)) await disableGuard(tabId);
      return;
    }
    if (suppressedTabs.has(tabId) && !options.force) return;

    const patterns = configuredPatterns(config);
    const existing = guards.get(tabId);
    if (existing && existing.attached && existing.fetchEnabled) {
      if (patternsEqual(existing.patterns, patterns)) {
        existing.error = null;
        existing.lastError = null;
        if (existing.detachedReason) {
          existing.detachedReason = null;
          existing.detachedAt = null;
        }
        try {
          existing.url = PV.audit.sanitizeUrl(url, config);
        } catch (_) {
          /* keep previous sanitised url */
        }
        clearRetry(tabId);
        retryAttempts.delete(tabId);
        return;
      }
      await disableGuard(tabId);
    }

    try {
      await enableGuard(tabId);
      unsuppressTab(tabId);
      clearRetry(tabId);
      retryAttempts.delete(tabId);
    } catch (err) {
      const message = friendlyAttachError(err);
      markGuardFailure(tabId, url, config, patterns, message, existing && existing.detachedReason);
      if (isRetryableError(message)) scheduleRetry(tabId);
    }
  })();
  syncInFlight.set(tabId, run);
  try {
    return await run;
  } finally {
    syncInFlight.delete(tabId);
  }
}

async function syncAllTabs() {
  const config = await getConfig();
  if (!config.enabled) {
    await disableAllGuards();
    return;
  }
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({});
  } catch (_) {
    return;
  }
  const supported = new Set();
  for (const tab of tabs) {
    const tabId = tab && tab.id;
    if (tabId == null) continue;
    const url = tab.url || tab.pendingUrl || '';
    if (!isSupportedUrl(url)) continue;
    supported.add(tabId);
    await syncTab(tabId);
  }
  for (const tabId of [...guards.keys()]) {
    if (!supported.has(tabId)) await disableGuard(tabId);
  }
}

async function disableAllGuards() {
  for (const tabId of [...retryTimers.keys()]) clearRetry(tabId);
  retryAttempts.clear();
  for (const tabId of [...guards.keys()]) await disableGuard(tabId);
}

function detachMessage(reason) {
  if (reason === 'canceled_by_user') {
    return 'Debugging was canceled from the browser infobar. Reload the tab or toggle Enabled to resume.';
  }
  if (reason === 'replaced_with_devtools') return 'DevTools replaced the debugger session on this tab.';
  if (reason === 'target_closed') return 'The tab was closed.';
  return 'Debugger detached: ' + (reason || 'unknown reason');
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
  const tabId = source.tabId;
  const state = guards.get(tabId);
  if (!state) return;
  state.attached = false;
  state.fetchEnabled = false;
  state.detachedReason = reason;
  state.detachedAt = Date.now();
  state.lastError = detachMessage(reason);
  if (reason === 'canceled_by_user') {
    // Respect an explicit cancel from the Chrome infobar. Do not immediately
    // reattach in a loop; a reload/navigation or a master switch cycle clears it.
    state.error = null;
    clearRetry(tabId);
    suppressTab(tabId);
  } else if (reason === 'target_closed') {
    state.error = null;
    clearRetry(tabId);
  } else {
    // DevTools replaced the session or Chrome detached it: recover automatically.
    state.error = null;
    scheduleRetry(tabId);
  }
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

chrome.windows.onRemoved.addListener((windowId) => {
  if (windowId === fallbackPopupWindowId) fallbackPopupWindowId = null;
});

async function openExtensionPopup(sender) {
  const windowId = sender && sender.tab && sender.tab.windowId;
  if (chrome.action && typeof chrome.action.openPopup === 'function') {
    try {
      await chrome.action.openPopup(windowId != null ? { windowId } : undefined);
      return { ok: true, method: 'action.openPopup', native: true };
    } catch (_) {
      /* Chrome < 127 or a restricted context: use the extension popup page. */
    }
  }
  const tabId = sender && sender.tab && sender.tab.id != null ? sender.tab.id : null;
  const url =
    chrome.runtime.getURL('src/popup.html') +
    (tabId != null ? '?tabId=' + encodeURIComponent(String(tabId)) : '');
  if (fallbackPopupWindowId != null) {
    try {
      await chrome.windows.get(fallbackPopupWindowId);
      await chrome.windows.update(fallbackPopupWindowId, { focused: true });
      return { ok: true, method: 'extension-window', native: false };
    } catch (_) {
      fallbackPopupWindowId = null;
    }
  }
  const created = await chrome.windows.create({
    url,
    type: 'popup',
    width: 416,
    height: 760,
    focused: true
  });
  fallbackPopupWindowId = created && created.id != null ? created.id : null;
  return { ok: true, method: 'extension-window', native: false };
}

function bindAutomaticProtection() {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes.config) return;
    const previous = currentConfig;
    currentConfig = PV.config.normalize(changes.config.newValue);
    store.setConfig(currentConfig);
    if (!currentConfig.enabled) {
      clearSuppressedTabs();
      void disableAllGuards();
      return;
    }
    if (!previous.enabled) {
      clearSuppressedTabs();
      retryAttempts.clear();
    }
    void syncAllTabs();
  });

  chrome.tabs.onCreated.addListener((tab) => {
    if (!tab || tab.id == null) return;
    const url = tab.url || tab.pendingUrl || '';
    if (isSupportedUrl(url)) {
      unsuppressTab(tab.id);
      void syncTab(tab.id, { force: true });
    }
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    const relevant =
      changeInfo &&
      (changeInfo.url || changeInfo.status === 'loading' || changeInfo.status === 'complete');
    if (!relevant) return;
    if (changeInfo.url || changeInfo.status === 'loading') unsuppressTab(tabId);
    const url = (tab && (tab.url || tab.pendingUrl)) || changeInfo.url || '';
    if (!isSupportedUrl(url) && !guards.has(tabId) && !suppressedTabs.has(tabId)) return;
    void syncTab(tabId, { force: true });
  });

  chrome.tabs.onActivated.addListener(({ tabId }) => {
    const state = guards.get(tabId);
    if (state && !state.attached && !suppressedTabs.has(tabId)) void syncTab(tabId);
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    clearRetry(tabId);
    unsuppressTab(tabId);
    retryAttempts.delete(tabId);
    if (guards.has(tabId)) void disableGuard(tabId);
  });
}

async function bootstrapAutomaticProtection() {
  await loadSuppressedTabs();
  await getConfig();
  if (currentConfig.enabled) await syncAllTabs();
  else await disableAllGuards();
}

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

  if (message.type === 'pv-open-popup') {
    openExtensionPopup(sender)
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: String(err && err.message) }));
    return true;
  }

  if (message.type === 'guard-status') {
    void (async () => {
      let state = null;
      let supported = false;
      let targets = 0;
      try {
        await getConfig();
        const tabId = message.tabId;
        state = tabId != null ? guards.get(tabId) || null : null;
        const tab = tabId != null ? await getTabSafe(tabId) : null;
        supported = !!(tab && isSupportedUrl(tab.url || tab.pendingUrl || ''));
        const list = await chrome.debugger.getTargets().catch(() => []);
        targets = list.length;
      } catch (_) {
        /* return whatever we know */
      }
      sendResponse({
        armed: [...guards.values()].filter((s) => s.attached && s.fetchEnabled).map((s) => s.tabId),
        state: state ? { ...state } : null,
        targets,
        enabled: currentConfig.enabled,
        supported
      });
    })();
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
  void bootstrapAutomaticProtection();
});
chrome.runtime.onStartup.addListener(() => {
  void refreshBadge();
  void bootstrapAutomaticProtection();
});

bindAutomaticProtection();
void bootstrapAutomaticProtection();
