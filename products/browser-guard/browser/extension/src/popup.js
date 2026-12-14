/* PromptVeil Browser Guard popup — liquid-glass surface.
   Logic mirrors the shared core protocol 1:1 (config, guard, vault, audit);
   only the rendering layer changed. */
(function () {
  'use strict';

  const PV = self.PromptVeil;
  const D = PV.detector;
  let config = PV.config.normalize(null);
  let activeTabId = null;
  let guardError = null;

  const $ = (id) => document.getElementById(id);
  const TOGGLES = {
    enabled: 'enabled',
    files: 'interceptFiles',
    drop: 'interceptDrop',
    paste: 'interceptPaste',
    failclosed: 'failClosed'
  };

  // ---------------------------------------------------------------- theme

  const THEME_KEY = 'pv-theme';

  function applyTheme(theme) {
    const resolved = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', resolved);
    $('theme').setAttribute('aria-label', resolved === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  }

  function initTheme() {
    let stored = null;
    try {
      if (chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(THEME_KEY, (data) => {
          if (data && data[THEME_KEY]) applyTheme(data[THEME_KEY]);
        });
      }
    } catch (_) { /* storage unavailable */ }
    const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
    applyTheme(stored || (prefersLight ? 'light' : 'dark'));
  }

  $('theme').addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    applyTheme(next);
    try {
      chrome.storage.local.set({ [THEME_KEY]: next });
    } catch (_) { /* non-persistent contexts */ }
  });

  // ---------------------------------------------------------------- state

  function send(message) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(message, (response) => {
        void chrome.runtime.lastError;
        resolve(response || {});
      });
    });
  }

  async function loadConfig() {
    config = await PV.config.read();
    for (const [elId, key] of Object.entries(TOGGLES)) {
      $(elId).checked = !!config[key];
    }
  }

  async function saveConfig(patch) {
    config = await PV.config.write(patch);
    for (const [elId, key] of Object.entries(TOGGLES)) {
      $(elId).checked = !!config[key];
    }
    if (activeTabId != null) {
      chrome.tabs.sendMessage(activeTabId, { type: 'pv-config-changed', config }, () =>
        void chrome.runtime.lastError
      );
    }
    await renderState();
  }

  function relativeTime(ts) {
    const seconds = Math.round((Date.now() - ts) / 1000);
    if (seconds < 60) return seconds + 's ago';
    if (seconds < 3600) return Math.round(seconds / 60) + 'm ago';
    if (seconds < 86400) return Math.round(seconds / 3600) + 'h ago';
    return Math.round(seconds / 86400) + 'd ago';
  }

  function describeEvent(event) {
    if (event.kind === 'request') {
      try {
        return event.method + ' ' + new URL(event.url).pathname;
      } catch (_) {
        return 'request';
      }
    }
    if (event.kind === 'lifecycle') return 'protection ' + (event.reason || event.outcome || '');
    const names = (event.files || []).map((f) => f.name).filter(Boolean);
    if (names.length) return names.join(', ');
    if (event.kind === 'paste') return 'pasted text';
    return event.kind || 'event';
  }

  function describeRules(event) {
    const rules = event.rules || [];
    if (!rules.length) return event.reason || '';
    return rules.map((r) => `${r.label} ×${r.count}`).join(' · ');
  }

  function tagFor(event) {
    const enforcedUninspectable = event.outcome === 'uninspectable' && event.enforced === true;
    if (enforcedUninspectable) return { cls: 'blocked', label: 'uninspectable · blocked' };
    const known = ['blocked', 'allowed', 'sanitized', 'cancelled', 'override', 'uninspectable', 'error'];
    if (known.includes(event.outcome)) return { cls: event.outcome, label: event.outcome };
    if (event.outcome === 'redacted') return { cls: 'redacted', label: 'redacted' };
    return { cls: 'lifecycle', label: event.outcome || 'event' };
  }

  function renderEvents(events) {
    const container = $('events');
    $('activity-count').textContent = `${events.length} ${events.length === 1 ? 'event' : 'events'}`;
    if (!events.length) {
      container.innerHTML = '<div class="empty">No events yet — the guard stays quiet until a payload arrives.</div>';
      return;
    }
    container.innerHTML = events
      .slice(0, 25)
      .map((event) => {
        const tag = tagFor(event);
        return (
          `<div class="event">` +
          `<span class="tag ${tag.cls}">${escapeHtml(tag.label)}</span>` +
          `<div class="event__body"><div class="event__top">${escapeHtml(describeEvent(event))}</div>` +
          `<div class="event__sub">${escapeHtml(describeRules(event) || event.reason || '—')} · ${relativeTime(event.ts)}` +
          `${event.layer === 'network' ? ' · network' : ''}</div></div>` +
          `</div>`
        );
      })
      .join('');
  }

  function escapeHtml(value) {
    return String(value).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
    );
  }

  function guardLabel(state, tabId) {
    if (tabId == null) return 'No active tab';
    if (!state) return 'Not armed on this tab';
    if (!state.attached) {
      return 'Inactive — guard detached' + (state.detachedReason ? ` (${state.detachedReason})` : '');
    }
    if (!state.fetchEnabled) return 'Attached — interception not enabled';
    if (!state.pausedCount) return 'Armed — no matching requests seen yet';
    const noun = state.pausedCount === 1 ? 'request' : 'requests';
    return `Armed — ${state.pausedCount} ${noun} matched, ${state.blockedCount} blocked`;
  }

  function guardDetail(state) {
    if (!state) return '';
    const patterns = Array.isArray(state.patterns) ? state.patterns.length : 0;
    const noun = patterns === 1 ? 'pattern' : 'patterns';
    const inspected = Number.isFinite(state.inspectedCount) ? state.inspectedCount : 0;
    const last = state.lastPausedAt ? relativeTime(state.lastPausedAt) : 'never';
    return `${patterns} ${noun} · ${inspected} inspected · last match ${last}${state.url ? ' · ' + state.url : ''}`;
  }

  function renderVault(status) {
    const el = $('vault-status');
    const button = $('vault-clear');
    if (!status || !status.available) {
      el.textContent = 'Unavailable in this context';
      button.disabled = true;
      return;
    }
    el.textContent = `Session-scoped · ${status.count} ${status.count === 1 ? 'entry' : 'entries'}`;
    button.disabled = status.count === 0;
  }

  async function renderState() {
    const { events = [] } = await send({ type: 'pv-events' });
    renderEvents(events);

    const blocked = events.filter((e) => e.outcome === 'blocked').length;
    const redacted = events.filter((e) =>
      ['sanitized', 'cancelled', 'override', 'redacted'].includes(e.outcome)
    ).length;
    const allowed = events.filter((e) => e.outcome === 'allowed').length;
    $('count-block').textContent = String(blocked);
    $('count-redact').textContent = String(redacted);
    $('count-allow').textContent = String(allowed);

    const orb = $('orb');
    const label = $('state-label');
    const note = $('state-note');
    if (!config.enabled) {
      orb.className = 'orb is-off';
      label.className = 'status__label is-off';
      label.textContent = 'Off';
      note.textContent = 'protection disabled';
    } else if (blocked > 0) {
      orb.className = 'orb is-blocked';
      label.className = 'status__label is-blocked';
      label.textContent = 'Blocking';
      note.textContent = `${blocked} blocked`;
    } else {
      orb.className = 'orb is-on';
      label.className = 'status__label is-on';
      label.textContent = 'Protecting';
      note.textContent = 'watching this page';
    }

    const status = await send({ type: 'guard-status', tabId: activeTabId });
    const guard = status.state || null;
    const armed = !!(guard && guard.attached && guard.fetchEnabled);
    if (armed) guardError = null;
    $('guard-dot').className = 'dot' + (armed ? ' armed' : '');
    $('guard-text').textContent = guardError ? 'Failed: ' + guardError : guardLabel(guard, activeTabId);
    $('guard-detail').textContent = guardError ? '' : guardDetail(guard);
    const toggle = $('guard-toggle');
    toggle.textContent = armed ? 'Disarm' : 'Arm';
    toggle.dataset.armed = armed ? 'true' : 'false';
    toggle.disabled = activeTabId == null;

    renderVault(await send({ type: 'pv-vault-status' }));
  }

  // ---------------------------------------------------------------- wiring

  for (const [elId, key] of Object.entries(TOGGLES)) {
    $(elId).addEventListener('change', (event) => {
      void saveConfig({ [key]: event.target.checked });
    });
  }

  $('guard-toggle').addEventListener('click', async () => {
    if (activeTabId == null) return;
    const status = await send({ type: 'guard-status', tabId: activeTabId });
    const guard = status.state || null;
    const armed = !!(guard && guard.attached && guard.fetchEnabled);
    guardError = null;
    $('guard-toggle').disabled = true;
    const result = armed
      ? await send({ type: 'guard-disable', tabId: activeTabId })
      : await send({ type: 'guard-enable', tabId: activeTabId });
    if (!result.ok) guardError = result.error || 'unknown';
    $('guard-toggle').disabled = false;
    await renderState();
  });

  $('vault-clear').addEventListener('click', async () => {
    await send({ type: 'pv-vault-clear' });
    await renderState();
  });

  $('export').addEventListener('click', async () => {
    const { events = [] } = await send({ type: 'pv-events' });
    const sanitized = events.map((event) => PV.audit.sanitize(event, config)).filter(Boolean);
    const payload = {
      schema: 'promptveil.audit/1',
      exportedAt: new Date().toISOString(),
      count: sanitized.length,
      events: sanitized
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'promptveil-events.json';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  });

  $('clear').addEventListener('click', async () => {
    await send({ type: 'pv-clear' });
    await renderState();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.events) void renderState();
  });

  initTheme();

  (async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTabId = tab && tab.id != null ? tab.id : null;
    await loadConfig();
    await renderState();
  })();
})();
