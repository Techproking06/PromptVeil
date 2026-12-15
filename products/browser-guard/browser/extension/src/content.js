/*
 * PromptVeil content script.
 *
 * Threat model: the page (ChatGPT Web, or anything it loads) must not receive
 * file or paste content that matches a sensitive pattern.
 *
 * Interception strategy
 * ---------------------
 * Listeners are registered at document_start in the CAPTURE phase on `window`,
 * which runs before any listener the page can register later (including React's
 * root-container listeners). When a sensitive payload is found we stop
 * propagation so the page never observes the event.
 *
 * One unavoidable limitation drives the whole design: file contents can only be
 * read asynchronously (`File.text()` / `arrayBuffer()`), while event
 * interception must be synchronous. So file events are ALWAYS swallowed first,
 * scanned, and then replayed as a synthetic event if the payload is clean.
 * A synthetic replay carries `isTrusted === false` — a page that checks that
 * flag can distinguish it. Text payloads are different: string scanning is
 * synchronous, so clean text passes through untouched with zero interference.
 *
 * The block dialog lives in a CLOSED shadow root. The page cannot read it, and
 * there is no "allow original" affordance to click: the only actions are cancel
 * and (when the payload is sanitizable) forward a redacted copy.
 */
(function () {
  'use strict';

  if (self.__promptVeilInstalled) return;
  self.__promptVeilInstalled = true;

  const PV = self.PromptVeil;
  const D = PV && PV.detector;
  if (!D || !PV.policy || !PV.config) {
    console.warn('[PromptVeil] core failed to load');
    return;
  }

  const STATE = {
    cfg: PV.config.normalize(null),
    ready: false,
    replaying: false,
    pending: 0,
    blockedCount: 0,
    inspectedCount: 0,
    lastOutcome: 'idle',
    ui: null,
    dialog: null,
    tabId: null
  };

  // ------------------------------------------------------------------ config

  PV.config.read().then((cfg) => {
    STATE.cfg = cfg;
    STATE.ready = true;
    renderBadge();
  });

  PV.config.subscribe((cfg) => {
    STATE.cfg = cfg;
    renderBadge();
  });

  // --------------------------------------------------------------- reporting

  function report(record) {
    const payload = {
      ...record,
      layer: 'dom',
      ts: Date.now(),
      // Sanitised at the source too: the query string never leaves this frame.
      url: location.origin + location.pathname
    };
    try {
      chrome.runtime.sendMessage({ type: 'pv-log', record: payload }, () => {
        void chrome.runtime.lastError;
      });
    } catch (_) {
      /* service worker restarting */
    }
  }

  // ---------------------------------------------------------------------- UI

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif; }
    .badge {
      position: fixed; right: 16px; bottom: 96px; z-index: 2147483647;
      display: flex; align-items: center; gap: 7px;
      padding: 6px 10px; border-radius: 999px;
      font-size: 11px; font-weight: 600; letter-spacing: .02em;
      background: rgba(17,24,39,.92); color: #e5e7eb;
      border: 1px solid rgba(255,255,255,.14);
      box-shadow: 0 4px 14px rgba(0,0,0,.28);
      pointer-events: auto; user-select: none; cursor: grab; touch-action: none;
      transition: opacity .15s ease;
    }
    .badge:active { cursor: grabbing; }
    .badge:focus-visible { outline: 2px solid #a78bfa; outline-offset: 2px; }
    .badge[data-state="blocked"] { background: rgba(127,29,29,.95); border-color: rgba(252,165,165,.5); color: #fee2e2; }
    .badge[data-state="busy"] { background: rgba(30,58,138,.95); border-color: rgba(147,197,253,.5); color: #dbeafe; }
    .badge[data-state="off"] { background: rgba(55,65,81,.9); color: #9ca3af; }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: #34d399; }
    .badge[data-state="blocked"] .dot { background: #f87171; }
    .badge[data-state="busy"] .dot { background: #60a5fa; }
    .badge[data-state="off"] .dot { background: #6b7280; }

    .backdrop {
      position: fixed; inset: 0; z-index: 2147483646;
      background: rgba(9,9,11,.55); backdrop-filter: blur(2px);
      display: flex; align-items: center; justify-content: center; padding: 24px;
    }
    .card {
      width: min(520px, 100%); max-height: 80vh; overflow: auto;
      background: #18181b; color: #f4f4f5; border-radius: 14px;
      border: 1px solid #3f3f46; box-shadow: 0 24px 60px rgba(0,0,0,.5);
    }
    .card h2 { margin: 0; padding: 18px 20px 4px; font-size: 16px; font-weight: 700; color: #fca5a5; }
    .card .sub { margin: 0; padding: 0 20px 14px; font-size: 12.5px; line-height: 1.5; color: #a1a1aa; }
    .section { padding: 0 20px 12px; }
    .section h3 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #71717a; font-weight: 600; }
    ul { margin: 0; padding: 0; list-style: none; }
    li { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; font-size: 12.5px; border-bottom: 1px solid #27272a; }
    li:last-child { border-bottom: 0; }
    li .meta { color: #a1a1aa; font-variant-numeric: tabular-nums; }
    .sev-critical { color: #f87171; } .sev-high { color: #fb923c; }
    .sev-medium { color: #facc15; } .sev-low { color: #a1a1aa; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; padding: 14px 20px 18px; border-top: 1px solid #27272a; margin-top: 6px; }
    button {
      font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer;
      padding: 8px 14px; border-radius: 8px; border: 1px solid #3f3f46;
      background: #27272a; color: #e4e4e7;
    }
    button:hover { background: #3f3f46; }
    button.primary { background: #dc2626; border-color: #dc2626; color: #fff; }
    button.primary:hover { background: #b91c1c; }
    .foot { padding: 0 20px 16px; font-size: 11px; color: #52525b; line-height: 1.5; }
    .toast {
      position: fixed; left: 50%; transform: translateX(-50%); bottom: 28px; z-index: 2147483647;
      max-width: min(560px, calc(100vw - 32px));
      padding: 10px 14px; border-radius: 10px; font-size: 12.5px; line-height: 1.45;
      background: #7f1d1d; color: #fee2e2; border: 1px solid #b91c1c;
      box-shadow: 0 10px 30px rgba(0,0,0,.4);
    }
  `;

  const CAPSULE_POSITION_KEY = 'pv-capsule-position';
  const DRAG_THRESHOLD = 5;

  function clampCapsulePosition(left, top, badge) {
    const rect = badge.getBoundingClientRect();
    const width = rect.width || 1;
    const height = rect.height || 1;
    const maxLeft = Math.max(0, window.innerWidth - width);
    const maxTop = Math.max(0, window.innerHeight - height);
    return {
      left: Math.min(maxLeft, Math.max(0, left)),
      top: Math.min(maxTop, Math.max(0, top))
    };
  }

  function placeCapsule(badge, left, top) {
    const pos = clampCapsulePosition(left, top, badge);
    badge.style.left = pos.left + 'px';
    badge.style.top = pos.top + 'px';
    badge.style.right = 'auto';
    badge.style.bottom = 'auto';
    return pos;
  }

  function restoreCapsulePosition(badge) {
    try {
      if (!chrome.storage || !chrome.storage.local) return;
      chrome.storage.local.get(CAPSULE_POSITION_KEY, (data) => {
        void chrome.runtime.lastError;
        const saved = data && data[CAPSULE_POSITION_KEY];
        if (!saved || !Number.isFinite(saved.left) || !Number.isFinite(saved.top)) return;
        placeCapsule(badge, saved.left, saved.top);
      });
    } catch (_) {
      /* storage unavailable */
    }
  }

  function openExtensionPopup() {
    try {
      chrome.runtime.sendMessage({ type: 'pv-open-popup' }, () => {
        void chrome.runtime.lastError;
      });
    } catch (_) {
      /* service worker restarting */
    }
  }

  function installCapsuleInteractions(badge) {
    let drag = null;
    let suppressNextClick = false;
    let suppressUntil = 0;

    badge.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.stopPropagation();
      const rect = badge.getBoundingClientRect();
      drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        left: rect.left,
        top: rect.top,
        moved: false
      };
      try {
        badge.setPointerCapture(event.pointerId);
      } catch (_) {
        /* pointer capture unavailable */
      }
    });

    badge.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      event.stopPropagation();
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
      placeCapsule(badge, drag.left + dx, drag.top + dy);
    });

    const endDrag = (event, canceled) => {
      if (!drag || (event && event.pointerId !== drag.pointerId)) return;
      if (event) event.stopPropagation();
      const moved = drag.moved;
      try {
        badge.releasePointerCapture(drag.pointerId);
      } catch (_) {
        /* already released */
      }
      drag = null;
      if (!moved) return;
      suppressNextClick = true;
      suppressUntil = Date.now() + 400;
      if (canceled) return;
      const rect = badge.getBoundingClientRect();
      try {
        if (chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({
            [CAPSULE_POSITION_KEY]: {
              left: Math.round(rect.left),
              top: Math.round(rect.top)
            }
          });
        }
      } catch (_) {
        /* position stays for this page */
      }
    };

    badge.addEventListener('pointerup', (event) => endDrag(event, false));
    badge.addEventListener('pointercancel', (event) => endDrag(event, true));

    badge.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (suppressNextClick || Date.now() < suppressUntil) {
        suppressNextClick = false;
        suppressUntil = 0;
        return;
      }
      openExtensionPopup();
    });

    badge.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      openExtensionPopup();
    });

    badge.addEventListener('dblclick', (event) => event.stopPropagation());
    badge.addEventListener('contextmenu', (event) => event.stopPropagation());
    badge.addEventListener('dragstart', (event) => event.preventDefault());

    window.addEventListener('resize', () => {
      if (badge.style.right === 'auto' && badge.style.left && badge.style.top) {
        const rect = badge.getBoundingClientRect();
        placeCapsule(badge, rect.left, rect.top);
      }
    });
  }

  function ensureUI() {
    if (STATE.ui) return STATE.ui;
    const host = document.createElement('div');
    host.id = 'promptveil-root';
    host.setAttribute('data-promptveil', 'root');
    // Non-sensitive state the page may read: whether a dialog is open and which
    // tab this frame belongs to. No rule details, no file names.
    host.dataset.pvDialog = 'closed';
    if (STATE.tabId != null) host.dataset.pvTab = String(STATE.tabId);
    // Closed: page scripts cannot read the dialog or enumerate its buttons.
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = CSS;
    const badge = document.createElement('div');
    badge.className = 'badge';
    badge.dataset.state = 'on';
    badge.setAttribute('role', 'button');
    badge.setAttribute('tabindex', '0');
    badge.innerHTML = '<span class="dot"></span><span class="label">PromptVeil active</span>';
    shadow.append(style, badge);
    (document.documentElement || document.head || document.body).appendChild(host);
    STATE.ui = { host, shadow, badge };
    installCapsuleInteractions(badge);
    restoreCapsulePosition(badge);
    renderBadge();
    return STATE.ui;
  }

  function badgeLabel() {
    if (!STATE.ui) return '';
    const label = STATE.ui.badge.querySelector('.label');
    return label ? label.textContent : '';
  }

  function renderBadge() {
    if (!STATE.ui) return;
    const { badge } = STATE.ui;
    const label = badge.querySelector('.label');
    if (!STATE.cfg.enabled) {
      badge.dataset.state = 'off';
      label.textContent = 'PromptVeil off';
      return;
    }
    if (STATE.pending > 0) {
      badge.dataset.state = 'busy';
      label.textContent = 'PromptVeil scanning…';
      return;
    }
    if (STATE.blockedCount > 0) {
      badge.dataset.state = 'blocked';
      label.textContent = `PromptVeil active · ${STATE.blockedCount} blocked`;
      return;
    }
    badge.dataset.state = 'on';
    label.textContent = 'PromptVeil active';
  }

  function setPending(delta) {
    STATE.pending = Math.max(0, STATE.pending + delta);
    renderBadge();
  }

  function toast(message, tone) {
    const ui = ensureUI();
    const el = document.createElement('div');
    el.className = 'toast';
    if (tone === 'ok') {
      el.style.background = '#065f46';
      el.style.borderColor = '#059669';
      el.style.color = '#d1fae5';
    }
    el.textContent = message;
    ui.shadow.appendChild(el);
    setTimeout(() => el.remove(), 5200);
  }

  function severityClass(sev) {
    return 'sev-' + (sev || 'low');
  }

  function humanSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  /**
   * Show the block dialog.
   * ctx.allowReplay(files) is invoked when the user picks an option that should
   * be forwarded to the page.
   */
  function showBlockDialog(ctx) {
    const ui = ensureUI();
    const { shadow } = ui;
    // Only one dialog at a time: a second blocked paste must replace, not stack.
    shadow.querySelectorAll('.backdrop').forEach((node) => node.remove());

    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';

    const findings = [];
    for (const verdict of ctx.verdicts) {
      for (const item of verdict.summary || []) {
        findings.push({ ...item, file: verdict.name });
      }
    }
    const findingsHtml = findings.length
      ? findings
          .map(
            (f) =>
              `<li><span class="${severityClass(f.severity)}">${escapeHtml(f.label)}</span>` +
              `<span class="meta">${escapeHtml(f.file)} · ${f.count}×</span></li>`
          )
          .join('')
      : '<li><span>Content not inspectable</span><span class="meta">policy: fail closed</span></li>';

    const filesHtml = ctx.verdicts
      .map((v) => {
        const state = v.hits.length
          ? v.inspectable
            ? 'sensitive'
            : 'sensitive (partial scan)'
          : v.inspectable
            ? 'clean'
            : 'not inspectable';
        return `<li><span>${escapeHtml(v.name)}</span><span class="meta">${humanSize(v.size)} · ${escapeHtml(state)}</span></li>`;
      })
      .join('');

    const canSanitize =
      ctx.verdicts.length > 0 && ctx.verdicts.every((v) => v.hits.length === 0 || v.sanitizable);

    backdrop.innerHTML = `
      <div class="card" role="dialog" aria-modal="true" aria-label="PromptVeil blocked an upload">
        <h2>Upload blocked</h2>
        <p class="sub">Sensitive content was detected locally in your browser. Nothing in this upload
          was sent to the website.</p>
        <div class="section">
          <h3>Detected</h3>
          <ul>${findingsHtml}</ul>
        </div>
        <div class="section">
          <h3>Files</h3>
          <ul>${filesHtml}</ul>
        </div>
        <div class="actions">
          <button class="primary" data-act="cancel">Cancel upload</button>
          ${canSanitize ? '<button data-act="sanitize">Upload redacted copy</button>' : ''}
        </div>
        <div class="foot">PromptVeil inspected this content in-page before the site could read it.
          Redaction replaces each detected value with a labelled placeholder. The original is never
          forwarded from this dialog.</div>
      </div>`;

    shadow.appendChild(backdrop);
    ui.host.dataset.pvDialog = 'open';
    STATE.dialog = {
      backdrop,
      kind: ctx.kind,
      verdicts: ctx.verdicts,
      originalFiles: ctx.originalFiles,
      allowReplay: ctx.allowReplay,
      findings
    };

    backdrop.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-act]');
      if (!button) return;
      void performDialogAction(button.dataset.act);
    });
  }

  /**
   * Single implementation of a dialog action, used by real clicks and by the
   * extension-internal automation message. Pages cannot call this: they have no
   * access to chrome.runtime.
   */
  async function performDialogAction(act) {
    const dialog = STATE.dialog;
    if (!dialog) return { ok: false, error: 'no-dialog' };
    if (act !== 'cancel' && act !== 'sanitize') return { ok: false, error: 'unknown-action' };

    STATE.dialog = null;
    dialog.backdrop.remove();
    if (STATE.ui) STATE.ui.host.dataset.pvDialog = 'closed';

    if (act === 'cancel') {
      STATE.lastOutcome = 'cancelled';
      report({
        kind: dialog.kind,
        outcome: 'cancelled',
        reason: 'user-cancelled',
        files: dialog.verdicts.map(slimVerdict),
        rules: dialog.findings.map((f) => ({
          ruleId: f.ruleId,
          label: f.label,
          severity: f.severity,
          count: f.count
        }))
      });
      return { ok: true, action: 'cancelled' };
    }

    // Pair by index: originalFiles[i] is the source of verdicts[i].
    const sanitized = dialog.verdicts
      .map((v, i) => (v.hits.length ? D.makeSanitizedFile(v) : dialog.originalFiles[i] || null))
      .filter(Boolean);

    STATE.lastOutcome = 'sanitized';
    report({
      kind: dialog.kind,
      outcome: 'sanitized',
      files: dialog.verdicts.map(slimVerdict),
      rules: dialog.findings.map((f) => ({
        ruleId: f.ruleId,
        label: f.label,
        severity: f.severity,
        count: f.count
      }))
    });
    await dialog.allowReplay(sanitized);
    toast('PromptVeil forwarded a redacted copy instead of the original.', 'ok');
    return { ok: true, action: 'sanitized' };
  }

  function escapeHtml(value) {
    return String(value).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
    );
  }

  function slimVerdict(v) {
    return {
      name: v.name,
      size: v.size,
      type: v.type,
      kind: v.kind,
      inspectable: v.inspectable,
      reason: v.reason || null,
      sanitizable: !!v.sanitizable
    };
  }

  // ------------------------------------------------------------- core verdict

  async function inspectFiles(files, kind, replay) {
    setPending(1);
    const verdicts = [];
    try {
      for (const file of files) {
        verdicts.push(await D.inspectFile(file, STATE.cfg));
      }
    } catch (err) {
      verdicts.push({
        name: 'unknown',
        size: 0,
        type: '',
        kind: 'error',
        inspectable: false,
        reason: 'scan-error:' + (err && err.message),
        hits: [],
        summary: [],
        sanitizable: false
      });
    } finally {
      setPending(-1);
    }

    STATE.inspectedCount += verdicts.length;
    const decision = PV.policy.decideFiles(verdicts, 'browser.dom.file', STATE.cfg);
    const rules = verdicts.flatMap((v) => v.summary || []);

    if (decision.action === PV.policy.ACTIONS.ALLOW) {
      STATE.lastOutcome = 'allowed';
      report({
        kind,
        outcome: 'allowed',
        reason: decision.reason,
        files: verdicts.map(slimVerdict),
        rules: rules.map((r) => ({
          ruleId: r.ruleId,
          label: r.label,
          severity: r.severity,
          count: r.count
        }))
      });
      await replay(files);
      return;
    }

    STATE.blockedCount += 1;
    STATE.lastOutcome = 'blocked';
    renderBadge();
    report({
      kind,
      outcome: 'blocked',
      reason: decision.reason,
      files: verdicts.map(slimVerdict),
      rules: rules.map((r) => ({
        ruleId: r.ruleId,
        label: r.label,
        severity: r.severity,
        count: r.count
      }))
    });
    showBlockDialog({ kind, verdicts, originalFiles: files, allowReplay: replay });
  }

  // -------------------------------------------------------------- file inputs

  function resolveLiveInput(original) {
    if (original && original.isConnected) return original;
    const candidates = [...document.querySelectorAll('input[type="file"]')];
    if (!candidates.length) return null;
    const wanted = original && original.getAttribute('accept');
    return (
      candidates.find((el) => el.getAttribute('accept') === wanted && el.multiple === !!(original && original.multiple)) ||
      candidates[0]
    );
  }

  function replayInputFiles(original, files) {
    const input = resolveLiveInput(original);
    if (!input) {
      toast('PromptVeil could not find the file input to resume the upload. Please re-attach the file.');
      report({ kind: 'change', outcome: 'replay-failed', reason: 'input-lost', files: [], rules: [] });
      return;
    }
    const dt = new DataTransfer();
    for (const file of files) dt.items.add(file);
    STATE.replaying = true;
    try {
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (err) {
      report({ kind: 'change', outcome: 'replay-failed', reason: String(err && err.message), files: [], rules: [] });
    } finally {
      STATE.replaying = false;
    }
  }

  function onChange(event) {
    if (STATE.replaying || !STATE.cfg.enabled || !STATE.cfg.interceptFiles) return;
    const target = event.target;
    if (!target || target.tagName !== 'INPUT' || target.type !== 'file') return;
    const files = target.files ? [...target.files] : [];
    if (!files.length) return;

    // `change` is not cancelable, so preventDefault() is meaningless here.
    // The real block is: stop other listeners, then drop the file list.
    event.stopImmediatePropagation();
    try {
      target.value = '';
    } catch (_) {
      /* some browsers restrict value writes */
    }
    void inspectFiles(files, 'change', (next) => replayInputFiles(target, next));
  }

  // --------------------------------------------------------------------- drop

  function replayDrop(originalTarget, point, files, text, html) {
    const target =
      originalTarget && originalTarget.isConnected && originalTarget !== document
        ? originalTarget
        : document.elementFromPoint(point.x, point.y) || document.body;
    if (!target) {
      report({ kind: 'drop', outcome: 'replay-failed', reason: 'target-lost', files: [], rules: [] });
      return;
    }
    const dt = new DataTransfer();
    for (const file of files) dt.items.add(file);
    if (text) dt.setData('text/plain', text);
    if (html) dt.setData('text/html', html);
    STATE.replaying = true;
    try {
      target.dispatchEvent(
        new DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          composed: true,
          dataTransfer: dt,
          clientX: point.x,
          clientY: point.y
        })
      );
    } catch (err) {
      report({ kind: 'drop', outcome: 'replay-failed', reason: String(err && err.message), files: [], rules: [] });
    } finally {
      STATE.replaying = false;
    }
  }

  function onDrop(event) {
    if (STATE.replaying || !STATE.cfg.enabled || !STATE.cfg.interceptDrop) return;
    const dt = event.dataTransfer;
    if (!dt) return;
    const files = dt.files ? [...dt.files] : [];
    const text = readData(dt, 'text/plain');
    const html = readData(dt, 'text/html');

    if (!files.length) {
      if (!text && !html) return;
      // Text only: scanning is synchronous, so clean drops pass through untouched.
      const hits = D.scanText(text + '\n' + html, STATE.cfg);
      const decision = PV.policy.decide({
        hits,
        inspectable: true,
        surface: 'browser.dom.text',
        config: STATE.cfg
      });
      if (decision.action === PV.policy.ACTIONS.ALLOW) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      blockText('drop', hits, text, (sanitized) => {
        const payload = new DataTransfer();
        if (sanitized) payload.setData('text/plain', sanitized);
        STATE.replaying = true;
        try {
          (event.target.isConnected ? event.target : document.body).dispatchEvent(
            new DragEvent('drop', {
              bubbles: true,
              cancelable: true,
              composed: true,
              dataTransfer: payload,
              clientX: event.clientX,
              clientY: event.clientY
            })
          );
        } finally {
          STATE.replaying = false;
        }
      });
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    const point = { x: event.clientX, y: event.clientY };
    void inspectFiles(files, 'drop', (next) => replayDrop(event.target, point, next, text, html));
  }

  function readData(dt, type) {
    try {
      return dt.getData(type) || '';
    } catch (_) {
      return '';
    }
  }

  // -------------------------------------------------------------------- paste

  function onPaste(event) {
    if (STATE.replaying || !STATE.cfg.enabled || !STATE.cfg.interceptPaste) return;
    const cd = event.clipboardData;
    if (!cd) return;

    const files = cd.files ? [...cd.files] : [];
    const text = readData(cd, 'text/plain');
    const html = readData(cd, 'text/html');

    if (files.length) {
      event.preventDefault();
      event.stopImmediatePropagation();
      void inspectFiles(files, 'paste', (next) => {
        const dt = new DataTransfer();
        for (const file of next) dt.items.add(file);
        if (text) dt.setData('text/plain', text);
        STATE.replaying = true;
        try {
          const target = event.target.isConnected ? event.target : document.activeElement || document.body;
          target.dispatchEvent(
            new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData: dt })
          );
        } catch (err) {
          report({ kind: 'paste', outcome: 'replay-failed', reason: String(err && err.message), files: [], rules: [] });
        } finally {
          STATE.replaying = false;
        }
      });
      return;
    }

    if (!text && !html) return;
    const hits = D.scanText(text + '\n' + html, STATE.cfg);
    const decision = PV.policy.decide({
      hits,
      inspectable: true,
      surface: 'browser.dom.text',
      config: STATE.cfg
    });
    if (decision.action === PV.policy.ACTIONS.ALLOW) return; // clean paste: zero interference

    event.preventDefault();
    event.stopImmediatePropagation();
    blockText('paste', hits, text, (sanitized) => {
      const dt = new DataTransfer();
      if (typeof sanitized === 'string') dt.setData('text/plain', sanitized);
      STATE.replaying = true;
      try {
        const target = event.target.isConnected ? event.target : document.activeElement || document.body;
        target.dispatchEvent(
          new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData: dt })
        );
      } catch (err) {
        report({ kind: 'paste', outcome: 'replay-failed', reason: String(err && err.message), files: [], rules: [] });
      } finally {
        STATE.replaying = false;
      }
    });
  }

  function blockText(kind, hits, originalText, replayWith) {
    const summary = D.summarize(hits);
    const sanitized = D.redactText(originalText, hits);
    STATE.blockedCount += 1;
    STATE.lastOutcome = 'blocked';
    renderBadge();

    const verdicts = [
      {
        name: kind === 'paste' ? 'Pasted text' : 'Dragged text',
        size: originalText.length,
        type: 'text/plain',
        kind: 'text',
        inspectable: true,
        hits,
        summary,
        sanitizable: true,
        sanitizedText: sanitized
      }
    ];

    report({
      kind,
      outcome: 'blocked',
      reason: 'sensitive-content',
      files: verdicts.map(slimVerdict),
      rules: summary.map((r) => ({ ruleId: r.ruleId, label: r.label, severity: r.severity, count: r.count }))
    });

    // Reuse the block dialog but supply the paste-specific replay action.
    showBlockDialog({
      kind,
      verdicts,
      originalFiles: [new File([originalText], 'pasted-text.txt', { type: 'text/plain' })],
      allowReplay: async (nextFiles) => {
        const next = nextFiles && nextFiles[0];
        await replayWith(next ? await next.text() : null);
      }
    });
  }

  // ------------------------------------------------------------------ wiring

  function install() {
    window.addEventListener('change', onChange, true);
    window.addEventListener('drop', onDrop, true);
    window.addEventListener('paste', onPaste, true);
    ensureUI();
    // Publish this frame's tab id so the popup and in-extension automation can
    // address it without guessing. Pages cannot use chrome.tabs.
    try {
      chrome.runtime.sendMessage({ type: 'pv-tab-id' }, (response) => {
        void chrome.runtime.lastError;
        if (response && response.tabId != null) {
          STATE.tabId = response.tabId;
          if (STATE.ui) STATE.ui.host.dataset.pvTab = String(response.tabId);
        }
      });
    } catch (_) {
      /* service worker restarting */
    }
    report({ kind: 'lifecycle', outcome: 'active', reason: 'installed', files: [], rules: [] });
  }

  install();

  try {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message || !message.type) return;
      if (message.type === 'pv-probe') {
        sendResponse({
          installed: true,
          ready: STATE.ready,
          enabled: STATE.cfg.enabled,
          pending: STATE.pending,
          blocked: STATE.blockedCount,
          inspected: STATE.inspectedCount,
          lastOutcome: STATE.lastOutcome,
          dialogOpen: !!STATE.dialog,
          badgeLabel: badgeLabel(),
          capsule: STATE.ui
            ? (() => {
                const rect = STATE.ui.badge.getBoundingClientRect();
                return {
                  left: rect.left,
                  top: rect.top,
                  width: rect.width,
                  height: rect.height,
                  state: STATE.ui.badge.dataset.state,
                  label: badgeLabel()
                };
              })()
            : null,
          tabId: STATE.tabId,
          overrideAvailable: false,
          href: location.origin + location.pathname
        });
        return true;
      }
      if (message.type === 'pv-dialog-action') {
        performDialogAction(message.act)
          .then((result) => sendResponse(result))
          .catch((err) => sendResponse({ ok: false, error: String(err && err.message) }));
        return true;
      }
      if (message.type === 'pv-network-block') {
        STATE.blockedCount += 1;
        renderBadge();
        toast('PromptVeil blocked an outbound request containing sensitive content.', 'bad');
        sendResponse({ ok: true });
        return true;
      }
      if (message.type === 'pv-config-changed') {
        STATE.cfg = PV.config.normalize(message.config);
        renderBadge();
        sendResponse({ ok: true });
        return true;
      }
      return undefined;
    });
  } catch (_) {
    /* ignore */
  }
})();
