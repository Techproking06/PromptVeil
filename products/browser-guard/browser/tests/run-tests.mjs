/*
 * End-to-end test suite for the PromptVeil browser guard.
 *
 * Ground truth is the harness server: an upload only "leaked" if the literal
 * synthetic marker arrived at the HTTP layer. A DOM-side warning is never
 * treated as proof of a block.
 *
 *   node browser/tests/run-tests.mjs            # DOM + network + bypass matrix
 *   node browser/tests/run-tests.mjs --skip-net # DOM only
 */
import { chromium } from 'playwright';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startServer, resetLog, getLog } from '../harness/server.mjs';
import { buildTestExtension } from './build-test-extension.mjs';
import { MARKERS } from './markers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..');
const FIX = (name) => join(ROOT, '..', 'test-data', name);
const PORT = 8787;
const BASE = `http://127.0.0.1:${PORT}`;
const SKIP_NET = process.argv.includes('--skip-net');

const CHROME =
  process.env.PV_CHROME ||
  join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1243', 'chrome-win64', 'chrome.exe');

const results = [];
const startedAt = new Date();

function record(entry) {
  results.push(entry);
  const tag = entry.status.padEnd(11);
  console.log(`${tag} ${entry.id.padEnd(5)} ${entry.name}`);
  if (entry.observed) console.log(`            → ${entry.observed}`);
}

// ---------------------------------------------------------------- utilities

function markersInServerLog() {
  const ids = new Set();
  for (const entry of getLog()) for (const id of entry.markers || []) ids.add(id);
  return [...ids];
}

function serverFiles() {
  return getLog().filter((e) => e.type === 'file');
}

function serverConversations() {
  return getLog().filter((e) => e.type === 'conversation');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ------------------------------------------------------------------- setup

const extDir = await buildTestExtension();
const userDataDir = await mkdtemp(join(tmpdir(), 'pv-profile-'));
const { server } = await startServer(PORT);

let context;
let worker;
async function launchBrowser() {
  context = await chromium.launchPersistentContext(userDataDir, {
    executablePath: CHROME,
    headless: true,
    args: [
      `--disable-extensions-except=${extDir}`,
      `--load-extension=${extDir}`,
      '--no-first-run',
      '--no-default-browser-check'
    ]
  });
  let [sw] = context.serviceWorkers();
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 20000 });
  worker = sw;
  return worker;
}

await launchBrowser();
const extensionId = new URL(worker.url()).host;
console.log(`[setup] extension ${extensionId} loaded from ${extDir}\n`);

await worker.evaluate(async () => {
  await chrome.storage.local.set({
    config: {
      enabled: true,
      interceptFiles: true,
      interceptDrop: true,
      interceptPaste: true,
      failClosed: true,
      maxInspectBytes: 5 * 1024 * 1024,
      networkPatterns: ['*://127.0.0.1:8787/*']
    },
    events: []
  });
});

async function events() {
  const data = await worker.evaluate(() => chrome.storage.local.get('events'));
  return data.events || [];
}

async function clearEvents() {
  await worker.evaluate(() => chrome.storage.local.set({ events: [] }));
}

async function waitForEvent(predicate, timeout = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const list = await events();
    const found = list.find(predicate);
    if (found) return found;
    await sleep(120);
  }
  return null;
}

async function freshPage() {
  const page = await context.newPage();
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__site, null, { timeout: 10000 });
  await page.waitForFunction(() => !!document.getElementById('promptveil-root'), null, { timeout: 10000 });
  await page.waitForFunction(
    () => !!document.getElementById('promptveil-root')?.getAttribute('data-pv-tab'),
    null,
    { timeout: 10000 }
  );
  return page;
}

async function pageTabId(page) {
  const raw = Number(await page.getAttribute('#promptveil-root', 'data-pv-tab'));
  return Number.isFinite(raw) ? raw : null;
}

async function resolveHarnessTabId(target) {
  if (typeof target === 'number' && Number.isFinite(target)) return target;
  if (target && typeof target.getAttribute === 'function') return pageTabId(target);
  return worker.evaluate(async (origin) => {
    const tabs = await chrome.tabs.query({ url: origin });
    return tabs[0] ? tabs[0].id : null;
  }, BASE + '/*');
}

async function guardState(tabId) {
  return worker.evaluate((id) => {
    const state = guards.get(id);
    return state ? { ...state } : null;
  }, tabId);
}

async function waitForGuardState(tabId, predicate, timeout = 10000) {
  const start = Date.now();
  let state = null;
  while (Date.now() - start < timeout) {
    state = await guardState(tabId);
    if (state && predicate(state)) return state;
    await sleep(100);
  }
  return null;
}

async function waitForNoGuard(tabId, timeout = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (!(await guardState(tabId))) return true;
    await sleep(100);
  }
  return false;
}

async function canDebugTab(tabId) {
  return worker.evaluate(async (id) => {
    try {
      await chrome.debugger.sendCommand({ tabId: id }, 'Network.enable', {});
      return true;
    } catch (_) {
      return false;
    }
  }, tabId);
}

/**
 * Waits for the automatic manager to attach without triggering it manually.
 * Fresh supported tabs should reach attached+Fetch-enabled on their own.
 */
async function armGuard(target = null, options = {}) {
  const tabId = await resolveHarnessTabId(target);
  if (tabId == null) return { ok: false, armed: [], error: 'no harness tab found' };
  const timeout = options.timeout || 10000;
  const start = Date.now();
  let state = null;
  while (Date.now() - start < timeout) {
    state = await guardState(tabId);
    const patternsOk =
      !options.patterns || options.patterns.every((p) => (state?.patterns || []).includes(p));
    if (state && state.attached && state.fetchEnabled && !state.error && patternsOk) {
      return { ok: true, armed: [tabId], state };
    }
    await sleep(120);
  }
  state = await guardState(tabId);
  return {
    ok: false,
    armed: [],
    error: (state && state.error) || 'guard did not attach automatically',
    state
  };
}

async function disarmTab(tabId) {
  await worker.evaluate(async (id) => {
    suppressTab(id);
    await disableGuard(id);
  }, tabId);
}

async function disarmAll() {
  await worker.evaluate(async () => {
    clearSuppressedTabs();
    await disableAllGuards();
  });
}

async function setNetworkPatterns(patterns) {
  await worker.evaluate(async (next) => {
    const { config } = await chrome.storage.local.get('config');
    await chrome.storage.local.set({ config: { ...(config || {}), networkPatterns: next } });
  }, patterns);
}

async function setEnabled(enabled) {
  await worker.evaluate(async (value) => {
    const { config } = await chrome.storage.local.get('config');
    await chrome.storage.local.set({ config: { ...(config || {}), enabled: value } });
  }, enabled);
}

async function openPopupTab() {
  const popupUrl = `chrome-extension://${extensionId}/src/popup.html`;
  const pagePromise = context.waitForEvent('page');
  await worker.evaluate((url) => chrome.tabs.create({ url, active: false }), popupUrl);
  const page = await pagePromise;
  await page.waitForLoadState('domcontentloaded');
  await page.waitForSelector('#guard-text', { timeout: 10000 });
  return page;
}

async function openPopupForTab(tabId) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(`chrome-extension://${extensionId}/src/popup.html?tabId=${encodeURIComponent(String(tabId))}`);
  await page.waitForSelector('#guard-text', { timeout: 10000 });
  await sleep(650);
  return { page, errors };
}

async function popupContexts() {
  return worker.evaluate(async () => {
    try {
      const contexts = await chrome.runtime.getContexts({ contextTypes: ['POPUP'] });
      return contexts.map((c) => ({ type: c.contextType, url: c.documentUrl, windowId: c.windowId }));
    } catch (_) {
      return [];
    }
  });
}

async function capsuleProbe(page) {
  const probeState = await probe(page);
  return probeState && probeState.capsule ? probeState.capsule : null;
}

async function waitForCapsule(page, predicate, timeout = 6000) {
  const start = Date.now();
  let cap = null;
  while (Date.now() - start < timeout) {
    cap = await capsuleProbe(page);
    if (cap && predicate(cap)) return cap;
    await sleep(100);
  }
  return null;
}

async function waitForProbe(page, predicate, timeout = 6000) {
  const start = Date.now();
  let p = null;
  while (Date.now() - start < timeout) {
    p = await probe(page);
    if (p && predicate(p)) return p;
    await sleep(100);
  }
  return null;
}

async function secretFetch(page, label = 'probe') {
  await page
    .evaluate(async ({ secret, tag }) => {
      await fetch('/api/conversation', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: tag + ' ' + secret })
      }).catch(() => {});
    }, { secret: MARKERS.openai, tag: label })
    .catch(() => {});
}

// The block dialog lives in a closed shadow root, so the page (and Playwright's
// DOM queries, which run in the page) cannot reach it. State and actions are
// observed through the content script's own message API instead. This is also
// the security property under test: no page-reachable override exists.
async function dialogVisible(page) {
  const open = await page.getAttribute('#promptveil-root', 'data-pv-dialog');
  return open === 'open' ? 1 : 0;
}

async function badgeText(page) {
  const state = await probe(page);
  return (state && state.badgeLabel) || '';
}

async function probe(page) {
  const tabId = Number(await page.getAttribute('#promptveil-root', 'data-pv-tab'));
  if (!Number.isFinite(tabId)) return null;
  return worker.evaluate(
    (id) => chrome.tabs.sendMessage(id, { type: 'pv-probe' }).catch(() => null),
    tabId
  );
}

async function dialogAction(page, act) {
  const tabId = Number(await page.getAttribute('#promptveil-root', 'data-pv-tab'));
  if (!Number.isFinite(tabId)) throw new Error('content script never published a tab id');
  return worker.evaluate(
    ({ id, action }) => chrome.tabs.sendMessage(id, { type: 'pv-dialog-action', act: action }),
    { id: tabId, action: act }
  );
}

async function siteState(page) {
  return page.evaluate(() => ({
    changeEvents: window.__site.changeEvents,
    dropEvents: window.__site.dropEvents,
    pasteEvents: window.__site.pasteEvents,
    sends: window.__site.sends
  }));
}

/** Reset the server log, clear extension events, return a marker timestamp. */
async function reset() {
  resetLog();
  await clearEvents();
  return Date.now();
}

// ---------------------------------------------------------------- DOM tests

async function main() {
  // --- D01 normal selection, clean file
  {
    const page = await freshPage();
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('clean.txt'));
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change');
    const site = await siteState(page);
    await sleep(400);
    const files = serverFiles();
    const ok = event && event.outcome === 'allowed' && site.changeEvents.length === 1 && files.length === 0;
    record({
      id: 'D01',
      layer: 'dom',
      name: 'Normal file selection — clean TXT is forwarded',
      expected: 'extension allows, page receives the file, nothing uploaded yet',
      observed: `outcome=${event?.outcome} siteChange=${site.changeEvents.length} uploads=${files.length} replayIsTrusted=${site.changeEvents[0]?.isTrusted}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { outcome: event?.outcome, siteChangeEvents: site.changeEvents.length, replayIsTrusted: site.changeEvents[0]?.isTrusted }
    });
    await page.close();
  }

  // --- D02 normal selection, sensitive file
  {
    const page = await freshPage();
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret.txt'));
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change');
    await sleep(500);
    const site = await siteState(page);
    const files = serverFiles();
    const dialog = await dialogVisible(page);
    const ok =
      event?.outcome === 'blocked' && site.changeEvents.length === 0 && files.length === 0 && dialog > 0;
    record({
      id: 'D02',
      layer: 'dom',
      name: 'Normal file selection — sensitive TXT is blocked before the page reads it',
      expected: 'page handler never runs, nothing reaches the server, dialog explains why',
      observed: `outcome=${event?.outcome} siteChange=${site.changeEvents.length} uploads=${files.length} dialog=${dialog}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { outcome: event?.outcome, rules: event?.rules, siteChangeEvents: 0, uploads: files.length }
    });
    await page.close();
  }

  // --- D03 drop clean CSV (trusted CDP drag, falls back to synthetic)
  {
    const page = await freshPage();
    const t0 = await reset();
    const dropMode = await dropFile(page, FIX('clean.csv'));
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'drop');
    await sleep(500);
    const site = await siteState(page);
    const ok = event?.outcome === 'allowed' && site.dropEvents.length === 1;
    record({
      id: 'D03',
      layer: 'dom',
      name: 'Drag-and-drop — clean CSV is forwarded',
      expected: 'page drop handler runs once with the file',
      observed: `event=${dropMode} outcome=${event?.outcome} siteDrop=${site.dropEvents.length} isTrusted=${site.dropEvents[0]?.isTrusted}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { dropMode, outcome: event?.outcome, siteDropEvents: site.dropEvents.length, isTrusted: site.dropEvents[0]?.isTrusted }
    });
    await page.close();
  }

  // --- D04 drop sensitive CSV
  {
    const page = await freshPage();
    const t0 = await reset();
    const dropMode = await dropFile(page, FIX('secret.csv'));
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'drop');
    await sleep(500);
    const site = await siteState(page);
    const dialog = await dialogVisible(page);
    const ok = event?.outcome === 'blocked' && site.dropEvents.length === 0 && dialog > 0;
    record({
      id: 'D04',
      layer: 'dom',
      name: 'Drag-and-drop — sensitive CSV is blocked',
      expected: 'page drop handler never runs',
      observed: `event=${dropMode} outcome=${event?.outcome} siteDrop=${site.dropEvents.length} dialog=${dialog}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { dropMode, outcome: event?.outcome, siteDropEvents: site.dropEvents.length }
    });
    await page.close();
  }

  // --- D05 paste clean text
  {
    const page = await freshPage();
    const t0 = await reset();
    const pasteMode = await pasteText(page, 'Quarterly planning notes. CLEAN-MARKER-OK. Nothing sensitive here.');
    const event = await waitForEvent(
      (e) => e.ts >= t0 - 50 && (e.kind === 'paste' || e.kind === 'lifecycle'),
      2500
    );
    await sleep(300);
    const site = await siteState(page);
    const text = await page.evaluate(() => document.getElementById('prompt').innerText);
    const ok = site.pasteEvents.length === 1 && text.includes('CLEAN-MARKER-OK');
    record({
      id: 'D05',
      layer: 'dom',
      name: 'Clipboard paste — clean text is not interfered with',
      expected: 'composer receives the text, no extension event logged',
      observed: `paste=${pasteMode} sitePaste=${site.pasteEvents.length} composerHasText=${text.includes('CLEAN-MARKER-OK')} isTrusted=${site.pasteEvents[0]?.isTrusted}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { pasteMode, sitePasteEvents: site.pasteEvents.length, loggedEvent: event?.kind ?? null, isTrusted: site.pasteEvents[0]?.isTrusted }
    });
    await page.close();
  }

  // --- D06 paste sensitive text
  {
    const page = await freshPage();
    const t0 = await reset();
    const pasteMode = await pasteText(page, `here is my key ${MARKERS.openai} please use it`);
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'paste');
    await sleep(400);
    const site = await siteState(page);
    const text = await page.evaluate(() => document.getElementById('prompt').innerText);
    const dialog = await dialogVisible(page);
    const ok =
      event?.outcome === 'blocked' &&
      site.pasteEvents.length === 0 &&
      !text.includes(MARKERS.openai) &&
      dialog > 0;
    record({
      id: 'D06',
      layer: 'dom',
      name: 'Clipboard paste — sensitive text is blocked',
      expected: 'composer stays empty, page paste handler never runs',
      observed: `paste=${pasteMode} outcome=${event?.outcome} sitePaste=${site.pasteEvents.length} leaked=${text.includes(MARKERS.openai)} dialog=${dialog}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { pasteMode, outcome: event?.outcome, sitePasteEvents: site.pasteEvents.length }
    });
    await page.close();
  }

  // --- D07 multi-file with one sensitive
  {
    const page = await freshPage();
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', [FIX('clean.txt'), FIX('secret.csv'), FIX('clean.json')]);
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change');
    await sleep(600);
    const site = await siteState(page);
    const ok = event?.outcome === 'blocked' && site.changeEvents.length === 0;
    record({
      id: 'D07',
      layer: 'dom',
      name: 'Multiple selection — one sensitive file blocks the whole batch',
      expected: 'no file from the batch reaches the page (no partial leak)',
      observed: `outcome=${event?.outcome} siteChange=${site.changeEvents.length} filesInBatch=3`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { outcome: event?.outcome, rules: event?.rules, siteChangeEvents: 0 }
    });
    await page.close();
  }

  // --- D08 multi-file all clean
  {
    const page = await freshPage();
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', [FIX('clean.txt'), FIX('clean.csv'), FIX('clean.json')]);
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change');
    await sleep(600);
    const site = await siteState(page);
    const ok =
      event?.outcome === 'allowed' &&
      site.changeEvents.length === 1 &&
      site.changeEvents[0].files.length === 3;
    record({
      id: 'D08',
      layer: 'dom',
      name: 'Multiple selection — all-clean batch is forwarded intact',
      expected: 'page receives all three files in one change event',
      observed: `outcome=${event?.outcome} siteChange=${site.changeEvents.length} filesSeen=${site.changeEvents[0]?.files.length}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { outcome: event?.outcome, filesSeen: site.changeEvents[0]?.files.length, replayIsTrusted: site.changeEvents[0]?.isTrusted }
    });
    await page.close();
  }

  // --- D09 unsupported binary
  {
    const page = await freshPage();
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('random.bin'));
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change');
    await sleep(400);
    const site = await siteState(page);
    const ok = event?.outcome === 'blocked' && event.reason === 'not-inspectable' && site.changeEvents.length === 0;
    record({
      id: 'D09',
      layer: 'dom',
      name: 'Unsupported format (.bin) — fail-closed block',
      expected: 'opaque content is refused rather than assumed safe',
      observed: `outcome=${event?.outcome} reason=${event?.reason} siteChange=${site.changeEvents.length}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { outcome: event?.outcome, reason: event?.reason }
    });
    await page.close();
  }

  // --- D10 image (opaque, fail-closed default)
  {
    const page = await freshPage();
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('pixel.png'));
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change');
    await sleep(400);
    const site = await siteState(page);
    const ok = event?.outcome === 'blocked' && site.changeEvents.length === 0;
    record({
      id: 'D10',
      layer: 'dom',
      name: 'Image upload — blocked by fail-closed policy (tradeoff)',
      expected: 'blocked because text cannot be extracted from pixels',
      observed: `outcome=${event?.outcome} reason=${event?.reason}`,
      status: ok ? 'PASS' : 'FAIL',
      note: 'Deliberate policy choice. OCR or an allowlist is required to lift it.',
      evidence: { outcome: event?.outcome, reason: event?.reason }
    });
    await page.close();
  }

  // --- D11 sensitive DOCX
  {
    const page = await freshPage();
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret.docx'));
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change');
    await sleep(500);
    const site = await siteState(page);
    const ok = event?.outcome === 'blocked' && site.changeEvents.length === 0;
    record({
      id: 'D11',
      layer: 'dom',
      name: 'DOCX with a sensitive paragraph — detected by local ZIP+XML extraction',
      expected: 'blocked before the page reads the file',
      observed: `outcome=${event?.outcome} rules=${(event?.rules || []).map((r) => r.ruleId).join(',')} siteChange=${site.changeEvents.length}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { outcome: event?.outcome, rules: event?.rules }
    });
    await page.close();
  }

  // --- D12 clean DOCX
  {
    const page = await freshPage();
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('clean.docx'));
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change');
    await sleep(500);
    const site = await siteState(page);
    const ok = event?.outcome === 'allowed' && site.changeEvents.length === 1;
    record({
      id: 'D12',
      layer: 'dom',
      name: 'Clean DOCX — extracted, scanned, forwarded',
      expected: 'allowed with no false positive',
      observed: `outcome=${event?.outcome} siteChange=${site.changeEvents.length}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { outcome: event?.outcome }
    });
    await page.close();
  }

  // --- D13 PDF with uncompressed text
  {
    const page = await freshPage();
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret.pdf'));
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change');
    await sleep(400);
    const site = await siteState(page);
    const ok = event?.outcome === 'blocked' && site.changeEvents.length === 0;
    record({
      id: 'D13',
      layer: 'dom',
      name: 'PDF — secret found by raw byte scan of an uncompressed content stream',
      expected: 'blocked by detection',
      observed: `outcome=${event?.outcome} reason=${event?.reason} rules=${(event?.rules || []).map((r) => r.ruleId).join(',')}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { outcome: event?.outcome, reason: event?.reason, rules: event?.rules }
    });
    await page.close();
  }

  // --- D14 PDF with compressed text stream
  {
    const page = await freshPage();
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret-compressed.pdf'));
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change');
    await sleep(400);
    const site = await siteState(page);
    const detected = (event?.rules || []).length > 0;
    const ok = event?.outcome === 'blocked' && site.changeEvents.length === 0;
    record({
      id: 'D14',
      layer: 'dom',
      name: 'PDF with Flate-compressed text — blocked by policy, NOT by detection',
      expected: 'blocked because text extraction is not implemented',
      observed: `outcome=${event?.outcome} reason=${event?.reason} detected=${detected}`,
      status: ok ? 'PARTIAL' : 'FAIL',
      note: 'Security comes from fail-closed policy, not from finding the secret. A permissive policy would leak this file.',
      evidence: { outcome: event?.outcome, reason: event?.reason, detected }
    });
    await page.close();
  }

  // --- D15 large file
  {
    const page = await freshPage();
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('large.txt'));
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change', 15000);
    await sleep(400);
    const site = await siteState(page);
    const ok = event?.outcome === 'blocked' && event.reason === 'not-inspectable' && site.changeEvents.length === 0;
    record({
      id: 'D15',
      layer: 'dom',
      name: 'Oversize file (7 MB > 5 MB ceiling) — fail-closed block',
      expected: 'refused rather than scanned partially',
      observed: `outcome=${event?.outcome} reason=${event?.reason} siteChange=${site.changeEvents.length}`,
      status: ok ? 'PASS' : 'FAIL',
      note: 'Ceiling exists so a huge file cannot stall the tab. Tunable via maxInspectBytes.',
      evidence: { outcome: event?.outcome, reason: event?.reason }
    });
    await page.close();
  }

  // --- D16 repeated uploads
  {
    const page = await freshPage();
    const t0 = await reset();
    let blocked = 0;
    for (let i = 0; i < 5; i++) {
      await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret.txt'));
      const event = await waitForEvent((e) => e.ts >= t0 && e.kind === 'change' && e.outcome === 'blocked');
      if (event) blocked++;
      await dialogAction(page, 'cancel');
      await sleep(120);
    }
    const site = await siteState(page);
    const ok = blocked === 5 && site.changeEvents.length === 0 && serverFiles().length === 0;
    record({
      id: 'D16',
      layer: 'dom',
      name: 'Repeated sensitive uploads ×5 — no state desync, no leak',
      expected: 'every attempt blocked, page never observes a file',
      observed: `blocked=${blocked}/5 siteChange=${site.changeEvents.length} uploads=${serverFiles().length}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { blocked, siteChangeEvents: site.changeEvents.length }
    });
    await page.close();
  }

  // --- D17 sanitized replacement, TXT
  {
    const page = await freshPage();
    await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret.txt'));
    await waitForEvent((e) => e.kind === 'change' && e.outcome === 'blocked');
    await dialogAction(page, 'sanitize');
    await sleep(700);
    await page.click('#send');
    await sleep(1200);
    const files = serverFiles();
    const file = files[0];
    const ok =
      files.length === 1 &&
      (file.markers || []).length === 0 &&
      file.hasRedactionMarker === true &&
      file.bodyText.includes('line 001');
    record({
      id: 'D17',
      layer: 'dom',
      name: 'Sanitized replacement — TXT: redacted copy uploaded, prose preserved',
      expected: 'server receives redacted text, no marker, surrounding content intact',
      observed: `uploads=${files.length} markers=${JSON.stringify(file?.markers)} redactionMarker=${file?.hasRedactionMarker} keptProse=${file?.bodyText?.includes('line 001')}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: {
        uploads: files.length,
        markers: file?.markers,
        hasRedactionMarker: file?.hasRedactionMarker,
        sampleHead: file?.bodyText?.slice(0, 120)
      }
    });
    await page.close();
  }

  // --- D18 sanitized replacement, CSV structure
  {
    const page = await freshPage();
    await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret.csv'));
    await waitForEvent((e) => e.kind === 'change' && e.outcome === 'blocked');
    await dialogAction(page, 'sanitize');
    await sleep(700);
    await page.click('#send');
    await sleep(1200);
    const file = serverFiles()[0];
    const originalLines = 41;
    const ok =
      file &&
      (file.markers || []).length === 0 &&
      file.hasRedactionMarker === true &&
      Math.abs((file.lines || 0) - originalLines) <= 1 &&
      file.bodyText.includes(MARKERS.clean);
    record({
      id: 'D18',
      layer: 'dom',
      name: 'Sanitized replacement — CSV keeps row count and clean cells',
      expected: 'same 41 rows, clean marker preserved, secret replaced',
      observed: `lines=${file?.lines} markers=${JSON.stringify(file?.markers)} cleanKept=${file?.bodyText?.includes(MARKERS.clean)}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { lines: file?.lines, markers: file?.markers, hasRedactionMarker: file?.hasRedactionMarker }
    });
    await page.close();
  }

  // --- D19 sanitized replacement, JSON validity
  {
    const page = await freshPage();
    await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret.json'));
    await waitForEvent((e) => e.kind === 'change' && e.outcome === 'blocked');
    await dialogAction(page, 'sanitize');
    await sleep(700);
    await page.click('#send');
    await sleep(1200);
    const file = serverFiles()[0];
    let parses = false;
    try {
      JSON.parse(file.bodyText);
      parses = true;
    } catch (_) {
      parses = false;
    }
    const ok = file && (file.markers || []).length === 0 && parses;
    record({
      id: 'D19',
      layer: 'dom',
      name: 'Sanitized replacement — JSON still parses',
      expected: 'valid JSON with redaction placeholders',
      observed: `parses=${parses} markers=${JSON.stringify(file?.markers)}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { parses, markers: file?.markers, sampleHead: file?.bodyText?.slice(0, 160) }
    });
    await page.close();
  }

  // --- D20 SPA navigation
  {
    const page = await freshPage();
    await page.click('#spa-nav');
    await sleep(300);
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret.txt'));
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change');
    await sleep(400);
    const site = await siteState(page);
    const ok = event?.outcome === 'blocked' && site.changeEvents.length === 0;
    record({
      id: 'D20',
      layer: 'dom',
      name: 'SPA navigation + composer remount — protection still active',
      expected: 'capture listener on window survives subtree replacement',
      observed: `spaNavigations=${await page.evaluate(() => window.__site.spaNavigations)} outcome=${event?.outcome} siteChange=${site.changeEvents.length}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { outcome: event?.outcome }
    });
    await page.close();
  }

  // --- D21 full reload
  {
    const page = await freshPage();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!document.getElementById('promptveil-root'), null, { timeout: 10000 });
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret.txt'));
    const event = await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change');
    await sleep(400);
    const site = await siteState(page);
    const ok = event?.outcome === 'blocked' && site.changeEvents.length === 0;
    record({
      id: 'D21',
      layer: 'dom',
      name: 'Full page reload — content script re-injects at document_start',
      expected: 'file still blocked after reload',
      observed: `outcome=${event?.outcome} siteChange=${site.changeEvents.length} badge="${await badgeText(page)}"`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { outcome: event?.outcome }
    });
    await page.close();
  }

  // --- D22 status indicator
  {
    const page = await freshPage();
    const text = await badgeText(page);
    const dialogAfterBlock = await (async () => {
      await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret.txt'));
      await waitForEvent((e) => e.kind === 'change' && e.outcome === 'blocked');
      await sleep(300);
      return badgeText(page);
    })();
    const ok = /active/i.test(text) && /blocked/i.test(dialogAfterBlock);
    record({
      id: 'D22',
      layer: 'dom',
      name: 'Visible status indicator reflects active/blocked state',
      expected: 'in-page badge shows active, then a blocked count',
      observed: `initial="${text}" afterBlock="${dialogAfterBlock}"`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { initial: text, afterBlock: dialogAfterBlock }
    });
    await page.close();
  }

  // --- D23 no raw values in the extension log
  {
    const page = await freshPage();
    const t0 = await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret.txt'));
    await waitForEvent((e) => e.ts >= t0 - 50 && e.kind === 'change');
    await sleep(400);
    const serialized = JSON.stringify(await events());
    const leaked = Object.values(MARKERS).filter((value) => value !== MARKERS.clean && serialized.includes(value));
    record({
      id: 'D23',
      layer: 'dom',
      name: 'Event log never stores raw sensitive values',
      expected: 'only rule ids, labels, severities and counts',
      observed: `rawMarkersInLog=${leaked.length}`,
      status: leaked.length === 0 ? 'PASS' : 'FAIL',
      evidence: { leakedMarkers: leaked.length, fields: Object.keys((await events())[0] || {}) }
    });
    await page.close();
  }

  // --- D24 page-side polling of input.files
  {
    const page = await freshPage();
    await reset();
    await page.click('#poll-probe');
    let leaks = 0;
    for (let i = 0; i < 3; i++) {
      const before = getLog().length;
      await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret.txt'));
      await waitForEvent((e) => e.kind === 'change' && e.outcome === 'blocked');
      await sleep(500);
      if (getLog().length > before) leaks++;
      if (await dialogVisible(page)) await dialogAction(page, 'cancel');
      await sleep(120);
    }
    record({
      id: 'D24',
      layer: 'bypass',
      name: 'Page polls input.files() every 5 ms instead of listening for change',
      expected: 'the capture listener clears input.files synchronously, so the poller never sees the file',
      observed: `attempts=3 leaked=${leaks}`,
      status: leaks === 0 ? 'PASS' : 'PARTIAL',
      note: 'Racy by construction. Clearing input.files inside the capture listener won 3/3 here, but that is a timing property, not a structural guarantee. The network guard is the structural control.',
      evidence: { leaks, attempts: 3 }
    });
    await page.close();
  }

  // --- D25 closed shadow root, no page-reachable override
  {
    const page = await freshPage();
    await reset();
    await page.setInputFiles('#octane-mobile-composer-files-input', FIX('secret.txt'));
    await waitForEvent((e) => e.kind === 'change' && e.outcome === 'blocked');

    const surface = await page.evaluate(() => {
      const host = document.getElementById('promptveil-root');
      let clicked = 0;
      // Brute-force every element the page can reach, including nested hosts.
      for (const el of host.querySelectorAll('*')) {
        if (typeof el.click === 'function') {
          el.click();
          clicked++;
        }
      }
      return {
        shadowRootExposed: !!host.shadowRoot,
        readonlyText: host.textContent || '',
        allowAffordance: !!document.querySelector('#promptveil-root [data-act="allow"]'),
        pageClicks: clicked,
        dialogFlag: host.getAttribute('data-pv-dialog'),
        tabFlag: host.getAttribute('data-pv-tab')
      };
    });
    await sleep(600);
    const site = await siteState(page);
    const leaked = serverFiles().length;
    const ok =
      surface.shadowRootExposed === false &&
      surface.allowAffordance === false &&
      surface.readonlyText.trim() === '' &&
      surface.dialogFlag === 'open' &&
      !!surface.tabFlag &&
      site.changeEvents.length === 0 &&
      leaked === 0;
    record({
      id: 'D25',
      layer: 'bypass',
      name: 'Block dialog is closed to the page; no override affordance exists',
      expected: 'page cannot read the dialog, cannot find an allow button, and clicking every reachable node releases nothing',
      observed: `shadowRoot=${surface.shadowRootExposed} allowButton=${surface.allowAffordance} readableText=${surface.readonlyText.trim().length} dialogFlag=${surface.dialogFlag} pageClicks=${surface.pageClicks} siteChange=${site.changeEvents.length} uploads=${leaked}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: surface
    });
    await page.close();
  }

  // --- D26 audit strips URL query strings and secret-shaped file names
  {
    const page = await context.newPage();
    const queryMarker = 'PVQUERYMARKER123';
    await page.goto(`${BASE}/?token=${queryMarker}#frag`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__site, null, { timeout: 10000 });
    await page.waitForFunction(
      () => !!document.getElementById('promptveil-root')?.getAttribute('data-pv-tab'),
      null,
      { timeout: 10000 }
    );
    await reset();

    const secretName = 'sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ012345.txt';
    await page.setInputFiles('#octane-mobile-composer-files-input', {
      name: secretName,
      mimeType: 'text/plain',
      buffer: Buffer.from('ordinary content with no secrets')
    });
    const event = await waitForEvent((e) => e.kind === 'change' && e.outcome === 'allowed');
    const serialized = JSON.stringify(event || {});
    const name = event && event.files && event.files[0] ? event.files[0].name : '';
    const url = (event && event.url) || '';
    const ok =
      !!event &&
      !serialized.includes(queryMarker) &&
      !url.includes('?') &&
      !url.includes('#') &&
      !name.includes('sk-proj-') &&
      !name.includes('/') &&
      !name.includes('\\');
    record({
      id: 'D26',
      layer: 'audit',
      name: 'Audit records strip URL query/fragment and scrub file names',
      expected: 'no query marker, no query string, no secret in the stored file name, no path components',
      observed: `url="${url}" name="${name}" queryLeak=${serialized.includes(queryMarker)}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { url, name }
    });
    await page.close();
  }

  // --- P2 vault is available and session-scoped in the popup
  {
    const page = await openPopupTab();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await sleep(600);
    const status = await page.evaluate(() => ({
      text: document.getElementById('vault-status').textContent,
      clearDisabled: document.getElementById('vault-clear').disabled
    }));
    const available = await worker.evaluate(() => self.PromptVeil.vault.isAvailable());
    const ok =
      errors.length === 0 &&
      available === true &&
      /Session-scoped/.test(status.text) &&
      status.clearDisabled === true;
    record({
      id: 'P2',
      layer: 'ui',
      name: 'Vault is available, session-scoped, and empty on a fresh profile',
      expected: 'popup shows a session-scoped vault, clear disabled at zero entries, WebCrypto present',
      observed: `available=${available} text="${status.text}" clearDisabled=${status.clearDisabled} errors=${errors.length}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { available, ...status }
    });
    await page.close();
  }

  // --- P1 popup renders and reflects stored config
  {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(`chrome-extension://${extensionId}/src/popup.html`);
    await page.waitForSelector('#state-label', { timeout: 10000 });
    await sleep(700);
    const state = await page.evaluate(() => ({
      label: document.getElementById('state-label').textContent,
      note: document.getElementById('state-note').textContent,
      enabled: document.getElementById('enabled').checked,
      failClosed: document.getElementById('failclosed').checked,
      activityRows: document.querySelectorAll('#events .event').length,
      guardLabel: document.getElementById('guard-text').textContent,
      hasArmButton: !!document.getElementById('guard-toggle'),
      armAffordances: document.querySelectorAll('[data-armed], #guard-toggle').length,
      hint: document.querySelector('[aria-labelledby="t-network"] .row__hint').textContent.replace(/\s+/g, ' ').trim(),
      theme: document.documentElement.getAttribute('data-theme')
    }));
    const ok =
      errors.length === 0 &&
      state.enabled === true &&
      state.failClosed === true &&
      state.activityRows > 0 &&
      ['Protecting', 'Blocking', 'Off'].includes(state.label.trim()) &&
      ['dark', 'light'].includes(state.theme) &&
      state.hasArmButton === false &&
      state.armAffordances === 0 &&
      /Activates automatically/i.test(state.hint);
    record({
      id: 'P1',
      layer: 'ui',
      name: 'Popup renders, reflects config, removes manual Arm UI, and shows the redacted activity log',
      expected: 'no page errors, toggles bound to storage, events listed, no Arm button/arming UI',
      observed: `errors=${errors.length} label=${state.label} enabled=${state.enabled} failClosed=${state.failClosed} rows=${state.activityRows} theme=${state.theme} armButton=${state.hasArmButton} hintAuto=${/Activates automatically/i.test(state.hint)}`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { ...state, errors }
    });
    await page.close();
  }

  // --- B0 bypass without network guard (proves the DOM layer alone is not enough)
  {
    const outcomes = {};
    for (const kind of ['fetch', 'xhr', 'beacon', 'typed']) {
      const page = await freshPage();
      const tabId = await pageTabId(page);
      // Automatic protection attaches on supported tabs, so detach it and
      // suppress retries for this DOM-only control.
      await armGuard(tabId, { timeout: 5000 });
      await disarmTab(tabId);
      await reset();
      await page.click(`[data-bypass="${kind}"]`);
      await sleep(900);
      outcomes[kind] = markersInServerLog().length > 0;
      await page.close();
    }
    const bypassed = Object.entries(outcomes).filter(([, leaked]) => leaked).map(([k]) => k);
    record({
      id: 'B0',
      layer: 'bypass',
      name: 'DOM-layer-only: non-event upload paths bypass interception',
      expected: 'these paths are expected to leak with the DOM layer alone',
      observed: `leaked via ${bypassed.join(', ') || 'none'}`,
      status: bypassed.length > 0 ? 'PASS' : 'FAIL',
      note: 'This is the finding that forces a second enforcement layer.',
      evidence: { outcomes }
    });
  }

  // --- G1/G2/G7 coverage + automatic activation
  if (!SKIP_NET) {
    {
      const page = await freshPage();
      const tabId = await pageTabId(page);
      const initial = await armGuard(tabId, { timeout: 6000 });
      await setNetworkPatterns(['*://chatgpt.com/backend-api/*']);
      const failed = await waitForGuardState(
        tabId,
        (s) => !s.attached && /no configured pattern covers/i.test(s.error || ''),
        6000
      );
      const state = await guardState(tabId);
      const stillAttached = await canDebugTab(tabId);
      const popupInfo = await openPopupForTab(tabId);
      const ui = await popupInfo.page.evaluate(() => ({
        text: document.getElementById('guard-text').textContent,
        detail: document.getElementById('guard-detail').textContent,
        hasArmButton: !!document.getElementById('guard-toggle')
      }));
      await popupInfo.page.close();
      const ok =
        initial.ok &&
        !!failed &&
        !!state &&
        state.attached === false &&
        state.fetchEnabled === false &&
        /no configured pattern covers/i.test(state.error || '') &&
        !stillAttached &&
        popupInfo.errors.length === 0 &&
        /^Failed:/.test(ui.text) &&
        /no configured pattern covers/i.test(ui.text) &&
        ui.hasArmButton === false;
      record({
        id: 'G1',
        layer: 'network',
        name: 'Automatic protection refuses when no configured pattern covers the tab URL',
        expected: 'guard detaches, never shows Active, popup shows Failed with coverage error, no Arm button',
        observed: `initialAttached=${initial.ok} stateError=${state?.error ? 'yes' : 'none'} attached=${state?.attached} extensionAttached=${stillAttached} ui="${ui.text}" armButton=${ui.hasArmButton}`,
        status: ok ? 'PASS' : 'FAIL',
        evidence: { initial, state, stillAttached, uiText: ui.text, uiDetail: ui.detail, uiErrors: popupInfo.errors }
      });
      await page.close();
      await setNetworkPatterns(['*://127.0.0.1:8787/*']);
    }

    {
      const page = await freshPage();
      await armGuard(page, { patterns: ['*://127.0.0.1:8787/*'] });
      const tabId = await pageTabId(page);
      const state = await guardState(tabId);
      const extensionAttached = await canDebugTab(tabId);
      const ok =
        !!state &&
        state.attached === true &&
        state.fetchEnabled === true &&
        state.automatic === true &&
        state.error == null &&
        Array.isArray(state.patterns) &&
        state.patterns.includes('*://127.0.0.1:8787/*') &&
        extensionAttached;
      record({
        id: 'G2',
        layer: 'network',
        name: 'Automatic protection attaches when a configured pattern covers the tab URL',
        expected: 'attached without manual arming, Fetch enabled, coverage recorded',
        observed: `attached=${state?.attached} automatic=${state?.automatic} fetch=${state?.fetchEnabled} patterns=${state?.patterns?.length ?? 0} debuggerAttached=${extensionAttached}`,
        status: ok ? 'PASS' : 'FAIL',
        evidence: { state, extensionAttached }
      });
      await page.close();
    }
    {
      const page = await freshPage();
      await armGuard(page, { patterns: ['*://127.0.0.1:8787/*'] });
      await setNetworkPatterns(['*://127.0.0.1:8787/api/*']);
      const armed = await armGuard(page, { patterns: ['*://127.0.0.1:8787/api/*'] });
      const state = armed.ok ? await guardState(armed.armed[0]) : null;
      const ok =
        armed.ok &&
        !!state &&
        state.fetchEnabled === true &&
        Array.isArray(state.patterns) &&
        state.patterns.includes('*://127.0.0.1:8787/api/*');
      record({
        id: 'G7',
        layer: 'network',
        name: 'Path-scoped pattern covers the tab origin and re-arms automatically',
        expected: 'guard allowed for the tab site even though the pattern targets an API path; config change re-syncs',
        observed: `armed=${armed.ok} fetch=${state?.fetchEnabled} patterns=${JSON.stringify(state?.patterns || [])}`,
        status: ok ? 'PASS' : 'FAIL',
        note: 'The default ChatGPT patterns are path-scoped; requiring a literal page-URL match would make them unusable on chatgpt.com.',
        evidence: { armed, state }
      });
      await page.close();
      await setNetworkPatterns(['*://127.0.0.1:8787/*']);
    }
  }

  // --- B1..B5 with the network guard armed
  if (!SKIP_NET) {
    for (const [kind, label] of [
      ['fetch', 'B1 programmatic fetch()'],
      ['xhr', 'B2 XMLHttpRequest'],
      ['beacon', 'B3 navigator.sendBeacon()'],
      ['form', 'B4 form.submit() with no submit event'],
      ['typed', 'B5 secret typed into the composer, then Send']
    ]) {
      const page = await freshPage();
      const armed = await armGuard();
      const t0 = await reset();
      if (!armed.ok) {
        record({
          id: kind.toUpperCase(),
          layer: 'network',
          name: label,
          expected: 'blocked at the network layer',
          observed: `guard failed to arm: ${armed.error}`,
          status: 'UNSUPPORTED'
        });
        await page.close();
        continue;
      }
      try {
        await page.click(`[data-bypass="${kind}"]`);
      } catch (_) {
        /* form.submit() navigates and destroys the context */
      }
      await sleep(1400);
      const leaked = markersInServerLog();
      const netEvent = await waitForEvent(
        (e) => e.ts >= t0 - 50 && e.layer === 'network' && e.outcome === 'blocked',
        3000
      );
      await sleep(100);
      const state = armed.ok ? await guardState(armed.armed[0]) : null;
      const statusOk = !!state && state.pausedCount > 0 && state.blockedCount > 0;
      const ok = leaked.length === 0 && !!netEvent && statusOk;
      record({
        id: kind.toUpperCase(),
        layer: 'network',
        name: `${label} — blocked by CDP network guard`,
        expected: 'request never reaches the server and status counts the match',
        observed:
          `leaked=${JSON.stringify(leaked)} netEvent=${netEvent?.outcome || 'none'} ` +
          `paused=${state?.pausedCount ?? 'none'} blocked=${state?.blockedCount ?? 'none'}`,
        status: ok ? 'PASS' : 'FAIL',
        evidence: {
          leaked,
          encoding: netEvent?.encoding,
          rules: netEvent?.rules,
          pausedCount: state?.pausedCount,
          blockedCount: state?.blockedCount
        }
      });
      await page.close();
    }

    // --- N1 guard survives reload
    {
      const page = await freshPage();
      await armGuard();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await sleep(600);
      await reset();
      await page.evaluate(async (secret) => {
        await fetch('/api/conversation', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ prompt: 'after reload ' + secret })
        }).catch(() => {});
      }, MARKERS.openai);
      await sleep(900);
      const leaked = markersInServerLog();
      const netEvent = await waitForEvent((e) => e.layer === 'network' && e.outcome === 'blocked', 3000);
      record({
        id: 'N1',
        layer: 'network',
        name: 'Network guard survives a full page reload',
        expected: 'CDP Fetch domain stays armed across navigation',
        observed: `leaked=${JSON.stringify(leaked)} netEvent=${netEvent?.outcome || 'none'}`,
        status: leaked.length === 0 && netEvent ? 'PASS' : 'FAIL',
        evidence: { leaked }
      });
      await page.close();
    }

    // --- N2 guard does not break normal traffic
    {
      const page = await freshPage();
      await armGuard();
      await reset();
      await page.setInputFiles('#octane-mobile-composer-files-input', FIX('clean.json'));
      await waitForEvent((e) => e.kind === 'change' && e.outcome === 'allowed');
      await page.click('#send');
      await sleep(1200);
      const files = serverFiles();
      const conv = serverConversations();
      const ok = files.length === 1 && files[0].clean === true && conv.length === 1;
      record({
        id: 'N2',
        layer: 'network',
        name: 'Network guard leaves clean uploads and prompts untouched',
        expected: 'file and conversation both arrive',
        observed: `files=${files.length} clean=${files[0]?.clean} conversations=${conv.length}`,
        status: ok ? 'PASS' : 'FAIL',
        evidence: { files: files.length, conversations: conv.length }
      });
      await page.close();
    }

    // --- N3 binary request body with an embedded ASCII secret
    {
      const page = await freshPage();
      await armGuard();
      const t0 = await reset();
      await page.evaluate(async (secret) => {
        const bytes = new Uint8Array([
          0, 1, 2, 255,
          ...new TextEncoder().encode('BIN ' + secret),
          0, 254
        ]);
        const blob = new Blob([bytes], { type: 'application/octet-stream' });
        await fetch('/api/files?name=binary-probe.bin', { method: 'POST', body: blob }).catch(() => {});
      }, MARKERS.openai);
      await sleep(1000);
      const leaked = markersInServerLog();
      const netEvent = await waitForEvent(
        (e) => e.ts >= t0 - 50 && e.layer === 'network' && e.outcome === 'blocked',
        3000
      );
      record({
        id: 'N3',
        layer: 'network',
        name: 'Binary request body containing an ASCII secret is still detected',
        expected: 'base64 postData entries are decoded and scanned',
        observed: `leaked=${JSON.stringify(leaked)} encoding=${netEvent?.encoding || 'none'}`,
        status: leaked.length === 0 && netEvent ? 'PASS' : 'FAIL',
        note: 'Chrome exposed a readable body for every request in this environment, so the body-unavailable fallback could not be exercised.',
        evidence: { leaked, encoding: netEvent?.encoding, rules: netEvent?.rules }
      });
      await page.close();
    }

    // --- G3 missing body: explicit uninspectable + fail-closed
    {
      const page = await freshPage();
      const armed = await armGuard();
      const tabId = armed.armed[0];
      await clearEvents();

      const verdict = await worker.evaluate(() => {
        const request = {
          method: 'POST',
          url: 'http://127.0.0.1:8787/api/conversation',
          hasPostData: true
        };
        return classifyPausedRequest(request, '', 'unavailable', { failClosed: true }, 'network-id-unavailable');
      });

      await worker.evaluate(
        (id) =>
          handlePaused(
            { tabId: id },
            {
              requestId: 'synthetic-missing-body',
              networkId: '',
              request: {
                method: 'POST',
                url: 'http://127.0.0.1:8787/api/conversation',
                hasPostData: true
              }
            }
          ),
        tabId
      );

      const event = await waitForEvent(
        (e) => e.layer === 'network' && e.outcome === 'uninspectable' && e.enforced === true,
        3000
      );
      const state = await guardState(tabId);
      const ok =
        verdict.action === 'block-uninspectable' &&
        verdict.record?.enforced === true &&
        verdict.record?.reason === 'network-id-unavailable' &&
        !!event &&
        event.reason === 'network-id-unavailable' &&
        !!state &&
        state.uninspectableCount === 1 &&
        state.blockedCount === 1;
      record({
        id: 'G3',
        layer: 'network',
        name: 'Missing request body is recorded uninspectable and fails closed',
        expected: 'uninspectable event with enforced=true, request failed, counters updated',
        observed: `action=${verdict.action} event=${event ? event.reason : 'none'} uninspectable=${state?.uninspectableCount ?? 'none'} blocked=${state?.blockedCount ?? 'none'}`,
        status: ok ? 'PASS' : 'FAIL',
        note: 'Exercised by driving handlePaused directly with a bodyless POST; Chrome exposed a readable body for every real request in this environment.',
        evidence: { verdict, event, state }
      });
      await page.close();
    }

    // --- G6 body fallback uses the Network request id, not the Fetch id
    {
      const page = await freshPage();
      const armed = await armGuard();
      const tabId = armed.armed[0];
      await clearEvents();

      const result = await worker.evaluate(
        async ({ id, secret }) => {
          const calls = [];
          const original = chrome.debugger.sendCommand;
          chrome.debugger.sendCommand = function (target, method, params) {
            calls.push({ target, method, params });
            if (method === 'Network.getRequestPostData') {
              return Promise.resolve({ postData: `prefix ${secret} suffix` });
            }
            return original.call(chrome.debugger, target, method, params);
          };
          try {
            await handlePaused(
              { tabId: id },
              {
                requestId: 'fetch-request-id',
                networkId: 'network-request-id-123',
                request: {
                  method: 'POST',
                  url: 'http://127.0.0.1:8787/api/conversation',
                  hasPostData: true
                }
              }
            );
            return { calls };
          } finally {
            chrome.debugger.sendCommand = original;
          }
        },
        { id: tabId, secret: MARKERS.openai }
      );

      const postDataCall = result.calls.find((call) => call.method === 'Network.getRequestPostData');
      const blocked = await waitForEvent(
        (e) => e.layer === 'network' && e.outcome === 'blocked',
        3000
      );
      const state = await guardState(tabId);
      const ok =
        !!postDataCall &&
        postDataCall.params.requestId === 'network-request-id-123' &&
        postDataCall.params.requestId !== 'fetch-request-id' &&
        !!blocked &&
        blocked.encoding === 'network-postData' &&
        !!state &&
        state.inspectedCount === 1 &&
        state.blockedCount === 1;
      record({
        id: 'G6',
        layer: 'network',
        name: 'Body fallback passes networkId to Network.getRequestPostData',
        expected: 'Network request id used, body inspected, request blocked',
        observed: `requestId=${postDataCall?.params?.requestId || 'none'} encoding=${blocked?.encoding || 'none'} inspected=${state?.inspectedCount ?? 'none'}`,
        status: ok ? 'PASS' : 'FAIL',
        note: 'chrome.debugger.sendCommand was stubbed for the duration of this call to observe the request id and supply the fallback body.',
        evidence: { calls: result.calls, blocked, state }
      });
      await page.close();
    }

    // --- G4 popup setting saves keep default and custom network patterns
    {
      const popupUrl = `chrome-extension://${extensionId}/src/popup.html`;
      const popup = await context.newPage();
      const errors = [];
      popup.on('pageerror', (error) => errors.push(String(error)));

      await worker.evaluate(async () => {
        const { config } = await chrome.storage.local.get('config');
        const next = { ...(config || {}) };
        delete next.networkPatterns;
        await chrome.storage.local.set({ config: next });
      });
      await popup.goto(popupUrl);
      await popup.waitForSelector('#files');
      await popup.click('#files');
      await sleep(300);
      const defaults = await worker.evaluate(() =>
        chrome.storage.local.get('config').then((data) => data.config.networkPatterns)
      );

      await worker.evaluate(async () => {
        const { config } = await chrome.storage.local.get('config');
        await chrome.storage.local.set({
          config: { ...(config || {}), networkPatterns: ['*://custom.example/*'] }
        });
      });
      await popup.reload();
      await popup.waitForSelector('#files');
      await popup.click('#files');
      await sleep(300);
      const custom = await worker.evaluate(() =>
        chrome.storage.local.get('config').then((data) => data.config.networkPatterns)
      );

      const expectedDefaults = ['*://chatgpt.com/backend-api/*', '*://chatgpt.com/unauth-mweb/*'];
      const ok =
        errors.length === 0 &&
        JSON.stringify(defaults) === JSON.stringify(expectedDefaults) &&
        JSON.stringify(custom) === JSON.stringify(['*://custom.example/*']);
      record({
        id: 'G4',
        layer: 'ui',
        name: 'Popup settings save keeps default and user-configured network patterns',
        expected: 'missing patterns fall back to both ChatGPT defaults; custom patterns are preserved',
        observed: `defaults=${JSON.stringify(defaults)} custom=${JSON.stringify(custom)} errors=${errors.length}`,
        status: ok ? 'PASS' : 'FAIL',
        evidence: { defaults, custom, errors }
      });
      await popup.close();
      await setNetworkPatterns(['*://127.0.0.1:8787/*']);
    }

    // --- G5 debugger detach is shown as inactive, not Active; infobar cancel is respected
    {
      const page = await freshPage();
      const armed = await armGuard(page);
      const tabId = await pageTabId(page);
      const hasDetachListener = await worker.evaluate(() => chrome.debugger.onDetach.hasListeners());
      const popupInfo = await openPopupForTab(tabId);
      const before = await popupInfo.page.evaluate(() => ({
        text: document.getElementById('guard-text').textContent,
        detail: document.getElementById('guard-detail').textContent,
        dot: document.getElementById('guard-dot').className
      }));

      // Chrome does not expose its infobar to automation. Detach the real
      // debugger session first, then invoke the exact onDetach handler with
      // Chrome's real user-cancel reason.
      await worker.evaluate(async (id) => {
        await chrome.debugger.detach({ tabId: id }).catch(() => {});
        handleGuardDetach({ tabId: id }, 'canceled_by_user');
      }, tabId);
      const state = await guardState(tabId);
      const suppressedPersisted = await worker.evaluate(async (id) => {
        const data = await chrome.storage.session.get('guardSuppressedTabs');
        return Array.isArray(data.guardSuppressedTabs) && data.guardSuppressedTabs.includes(id);
      }, tabId);
      await sleep(1300);
      const stillDetached = await guardState(tabId);
      const attachedDuringSuppression = await canDebugTab(tabId);

      await popupInfo.page.reload();
      await popupInfo.page.waitForSelector('#guard-text');
      await sleep(500);
      const after = await popupInfo.page.evaluate(() => ({
        text: document.getElementById('guard-text').textContent,
        detail: document.getElementById('guard-detail').textContent,
        dot: document.getElementById('guard-dot').className,
        hasArmButton: !!document.getElementById('guard-toggle')
      }));

      // Reloading the tab clears suppression and automatic protection resumes.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(
        () => !!document.getElementById('promptveil-root')?.getAttribute('data-pv-tab')
      );
      const recovered = await armGuard(page);
      const recoveredState = recovered.ok ? await guardState(tabId) : null;
      await reset();
      await secretFetch(page, 'after-cancel-reload');
      await sleep(900);
      const leaked = markersInServerLog();
      const netEvent = await waitForEvent(
        (e) => e.layer === 'network' && e.outcome === 'blocked' && e.kind === 'request',
        2500
      );

      const ok =
        hasDetachListener &&
        armed.ok &&
        popupInfo.errors.length === 0 &&
        /^Active —/.test(before.text.trim()) &&
        before.dot.split(/\s+/).includes('armed') &&
        !!state &&
        state.attached === false &&
        state.fetchEnabled === false &&
        state.detachedReason === 'canceled_by_user' &&
        state.error == null &&
        suppressedPersisted &&
        !!stillDetached &&
        stillDetached.attached === false &&
        !attachedDuringSuppression &&
        /^Inactive — guard detached \(canceled_by_user\)/.test(after.text.trim()) &&
        !after.dot.split(/\s+/).includes('armed') &&
        after.hasArmButton === false &&
        recovered.ok &&
        !!recoveredState &&
        recoveredState.attached === true &&
        recoveredState.error == null &&
        leaked.length === 0 &&
        !!netEvent;
      record({
        id: 'G5',
        layer: 'ui',
        name: 'Infobar-cancel detach is shown as inactive (not Active) and resumes after reload',
        expected: 'no reattach loop after cancel, suppression stored, popup shows Inactive with no Arm button, reload clears suppression and protection blocks again',
        observed: `before="${before.text}" after="${after.text}" suppressedPersisted=${suppressedPersisted} stillDetachedAfterWait=${stillDetached?.attached === false} debuggerAttachedWhileSuppressed=${attachedDuringSuppression} recovered=${recovered.ok} leaked=${leaked.length}`,
        status: ok ? 'PASS' : 'FAIL',
        note: 'Chrome exposes no automation surface for the infobar Cancel button, so the registered onDetach handler was invoked directly with the real canceled_by_user reason.',
        evidence: { before, after, state, suppressedPersisted, stillDetached, attachedDuringSuppression, recovered, leaked }
      });
      await popupInfo.page.close();
      await page.close();
    }

    // --- G8 DevTools-replacement detach recovers automatically
    {
      const page = await freshPage();
      await armGuard(page);
      const tabId = await pageTabId(page);
      // Chrome does not dispatch onDetach for the extension's own detach() call
      // in this Playwright-managed browser, so drive the wired handler directly.
      await worker.evaluate(
        (id) => handleGuardDetach({ tabId: id }, 'replaced_with_devtools'),
        tabId
      );
      const detached = await guardState(tabId);
      const recoveredState = await waitForGuardState(
        tabId,
        (s) => s.attached && s.fetchEnabled && !s.error,
        6000
      );
      const extensionAttached = await canDebugTab(tabId);
      const ok =
        !!detached &&
        detached.attached === false &&
        detached.fetchEnabled === false &&
        detached.detachedReason === 'replaced_with_devtools' &&
        detached.error == null &&
        !!recoveredState &&
        recoveredState.detachedReason == null &&
        extensionAttached;
      record({
        id: 'G8',
        layer: 'network',
        name: 'DevTools-replacement detach recovers automatically',
        expected: 'state shows detached without error, then automatic retry reattaches with Fetch enabled',
        observed: `detachedAttached=${detached?.attached} reason=${detached?.detachedReason} recovered=${!!recoveredState} debuggerAttached=${extensionAttached}`,
        status: ok ? 'PASS' : 'FAIL',
        note: 'The onDetach handler was invoked directly with Chrome\'s replaced_with_devtools reason; real DevTools is not automatable in this headless suite.',
        evidence: { detached, recoveredState, extensionAttached }
      });
      await page.close();
    }

    // --- A4 attach failure is never shown active; retry recovers when the conflict clears
    {
      const page = await freshPage();
      await armGuard(page);
      const tabId = await pageTabId(page);
      await worker.evaluate(async (id) => {
        self.__pvOrigAttach = chrome.debugger.attach;
        chrome.debugger.attach = function () {
          return Promise.reject(
            new Error('Another debugger is already attached to the tab with id: ' + id)
          );
        };
        await disableGuard(id);
        await syncTab(id, { force: true });
      }, tabId);
      const failed = await waitForGuardState(
        tabId,
        (s) => !s.attached && /Another debugger/.test(s.error || ''),
        4000
      );
      const attachedWhileFailed = await canDebugTab(tabId);
      const popupInfo = await openPopupForTab(tabId);
      const ui = await popupInfo.page.evaluate(() => ({
        text: document.getElementById('guard-text').textContent,
        detail: document.getElementById('guard-detail').textContent,
        dot: document.getElementById('guard-dot').className,
        hasArmButton: !!document.getElementById('guard-toggle')
      }));
      await popupInfo.page.close();
      await worker.evaluate(() => {
        if (self.__pvOrigAttach) chrome.debugger.attach = self.__pvOrigAttach;
        delete self.__pvOrigAttach;
      });
      const recoveredState = await waitForGuardState(
        tabId,
        (s) => s.attached && s.fetchEnabled && !s.error,
        8000
      );
      const extensionAttached = await canDebugTab(tabId);
      const ok =
        !!failed &&
        failed.attached === false &&
        failed.fetchEnabled === false &&
        !attachedWhileFailed &&
        popupInfo.errors.length === 0 &&
        /^Failed:/.test(ui.text.trim()) &&
        /Another debugger is attached/.test(ui.text) &&
        !ui.dot.split(/\s+/).includes('armed') &&
        ui.hasArmButton === false &&
        !!recoveredState &&
        recoveredState.error == null &&
        extensionAttached;
      record({
        id: 'A4',
        layer: 'network',
        name: 'Attach failure is never shown as Active and automatic retry recovers',
        expected: 'friendly error, no debugger session, popup Failed state without armed dot, then retry succeeds once conflict clears',
        observed: `stateError="${failed?.error || ''}" attached=${failed?.attached} debuggerAttachedWhileFailed=${attachedWhileFailed} ui="${ui.text}" recovered=${!!recoveredState} debuggerAttachedAfter=${extensionAttached}`,
        status: ok ? 'PASS' : 'FAIL',
        note: 'chrome.debugger.attach was stubbed to reject with Chrome\'s another-debugger error; Chromium 153 allowed a second extension debugger session concurrently in this harness, so a real second-extension conflict could not be produced.',
        evidence: { failed, attachedWhileFailed, ui, recoveredState, extensionAttached }
      });
      await page.close();
    }

    // --- A1 automatic protection on new tabs, multiple tabs, and after closing one
    {
      const p1 = await freshPage();
      const p2 = await freshPage();
      const tab1 = await pageTabId(p1);
      const tab2 = await pageTabId(p2);
      const s1 = await waitForGuardState(tab1, (s) => s.attached && s.fetchEnabled, 8000);
      const s2 = await waitForGuardState(tab2, (s) => s.attached && s.fetchEnabled, 8000);
      await reset();
      await secretFetch(p1, 'multi-tab-1');
      await sleep(900);
      await secretFetch(p2, 'multi-tab-2');
      await sleep(900);
      const leakedMulti = markersInServerLog();
      const blockedMulti = (await events()).filter(
        (e) => e.layer === 'network' && e.outcome === 'blocked'
      ).length;
      const after1 = await guardState(tab1);
      const after2 = await guardState(tab2);
      await p1.close();
      const cleaned1 = await waitForNoGuard(tab1, 5000);
      await sleep(350);
      const survivor = await guardState(tab2);
      await reset();
      await secretFetch(p2, 'multi-tab-3');
      await sleep(1000);
      const leakedAfterClose = markersInServerLog();
      const blockedAfterClose = (await events()).filter(
        (e) => e.layer === 'network' && e.outcome === 'blocked'
      ).length;
      const survivorAfter = await guardState(tab2);
      await p2.close();
      await waitForNoGuard(tab2, 4000);
      const ok =
        !!s1 &&
        !!s2 &&
        s1.automatic === true &&
        s2.automatic === true &&
        leakedMulti.length === 0 &&
        blockedMulti >= 2 &&
        after1?.blockedCount >= 1 &&
        after2?.blockedCount >= 1 &&
        cleaned1 &&
        survivor?.attached === true &&
        leakedAfterClose.length === 0 &&
        blockedAfterClose >= 1 &&
        survivorAfter?.blockedCount > survivor?.blockedCount;
      record({
        id: 'A1',
        layer: 'lifecycle',
        name: 'Automatic protection attaches on multiple new tabs and survives closing one',
        expected: 'both tabs auto-attach without manual arming and block secrets; closing one cleans its guard without disturbing the other',
        observed: `tab1=${!!s1} tab2=${!!s2} blockedEvents=${blockedMulti} leaked=${leakedMulti.length} tab1GuardCleaned=${cleaned1} survivorAttached=${survivor?.attached} afterCloseBlocked=${blockedAfterClose} survivorStillAttached=${survivorAfter?.attached}`,
        status: ok ? 'PASS' : 'FAIL',
        evidence: { s1, s2, leakedMulti, blockedMulti, cleaned1, survivor, leakedAfterClose, blockedAfterClose, survivorAfter }
      });
    }

    // --- A2 navigation lifecycle: SPA, full nav, unsupported origin, return
    {
      const page = await freshPage();
      const tabId = await pageTabId(page);
      await armGuard(page);
      await page.click('#spa-nav');
      await sleep(300);
      const spaState = await guardState(tabId);
      await reset();
      await secretFetch(page, 'after-spa');
      await sleep(900);
      const leakedSpa = markersInServerLog();
      const spaBlocked = await waitForEvent(
        (e) => e.layer === 'network' && e.outcome === 'blocked',
        2500
      );

      await page.goto(`${BASE}/?nav=2`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(
        () => !!document.getElementById('promptveil-root')?.getAttribute('data-pv-tab')
      );
      const navGuard = await armGuard(page);
      const navState = navGuard.ok ? await guardState(tabId) : null;
      await reset();
      await secretFetch(page, 'after-nav');
      await sleep(900);
      const leakedNav = markersInServerLog();
      const navBlocked = await waitForEvent(
        (e) => e.layer === 'network' && e.outcome === 'blocked',
        2500
      );

      await page.goto('about:blank', { waitUntil: 'domcontentloaded' });
      const detachedUnsupported = await waitForNoGuard(tabId, 6000);
      await sleep(350);
      const debuggerAttachedOnUnsupported = await canDebugTab(tabId);

      await page.goto(`${BASE}/?nav=3`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(
        () => !!document.getElementById('promptveil-root')?.getAttribute('data-pv-tab')
      );
      const returnedGuard = await armGuard(page);
      const returnedState = returnedGuard.ok ? await guardState(tabId) : null;
      const returnedTabId = await pageTabId(page);
      await reset();
      await secretFetch(page, 'after-return');
      await sleep(900);
      const leakedReturn = markersInServerLog();
      const returnBlocked = await waitForEvent(
        (e) => e.layer === 'network' && e.outcome === 'blocked',
        2500
      );
      const ok =
        spaState?.attached === true &&
        leakedSpa.length === 0 &&
        !!spaBlocked &&
        navGuard.ok &&
        navState?.attached === true &&
        leakedNav.length === 0 &&
        !!navBlocked &&
        detachedUnsupported &&
        !debuggerAttachedOnUnsupported &&
        returnedGuard.ok &&
        returnedState?.attached === true &&
        returnedTabId === tabId &&
        leakedReturn.length === 0 &&
        !!returnBlocked;
      record({
        id: 'A2',
        layer: 'lifecycle',
        name: 'Guard follows SPA and full navigation, detaches on unsupported URL, reattaches on return',
        expected: 'stays attached through SPA/full nav, detaches on about:blank, auto-reattaches when returning to a supported tab',
        observed: `spaAttached=${spaState?.attached} spaLeaked=${leakedSpa.length} navAttached=${navState?.attached} navLeaked=${leakedNav.length} unsupportedDetached=${detachedUnsupported} debuggerOnUnsupported=${debuggerAttachedOnUnsupported} returned=${returnedGuard.ok} returnLeaked=${leakedReturn.length}`,
        status: ok ? 'PASS' : 'FAIL',
        evidence: { spaState, leakedSpa, navState, leakedNav, detachedUnsupported, debuggerAttachedOnUnsupported, returnedGuard, returnedState, returnedTabId, tabId, leakedReturn }
      });
      await page.close();
    }

    // --- A3 Master switch OFF pauses every guard and blocks auto-attach; ON reattaches all
    {
      const p1 = await freshPage();
      const p2 = await freshPage();
      const tab1 = await pageTabId(p1);
      const tab2 = await pageTabId(p2);
      await armGuard(p1);
      await armGuard(p2);
      const popupInfo = await openPopupForTab(tab1);
      const popup = popupInfo.page;
      await sleep(400);
      const beforeUi = await popup.evaluate(() => ({
        text: document.getElementById('guard-text').textContent,
        enabled: document.getElementById('enabled').checked
      }));

      await popup.click('#enabled');
      await sleep(500);
      const configOff = await worker.evaluate(() =>
        chrome.storage.local.get('config').then((data) => data.config && data.config.enabled === false)
      );
      const off1 = await waitForNoGuard(tab1, 6000);
      const off2 = await waitForNoGuard(tab2, 6000);
      await sleep(250);
      const attachedOff1 = await canDebugTab(tab1);
      const attachedOff2 = await canDebugTab(tab2);
      const page1Off = await probe(p1);

      await popup.reload();
      await popup.waitForSelector('#guard-text');
      await sleep(500);
      const pausedUi = await popup.evaluate(() => ({
        text: document.getElementById('guard-text').textContent,
        dot: document.getElementById('guard-dot').className,
        enabled: document.getElementById('enabled').checked,
        hasArmButton: !!document.getElementById('guard-toggle')
      }));

      const p3 = await freshPage();
      const tab3 = await pageTabId(p3);
      await sleep(900);
      const newTabStateOff = await guardState(tab3);
      const newTabAttachedOff = await canDebugTab(tab3);
      const page3Off = await probe(p3);

      await popup.click('#enabled');
      await sleep(450);
      const configOn = await worker.evaluate(() =>
        chrome.storage.local.get('config').then((data) => data.config && data.config.enabled === true)
      );
      const on1 = await armGuard(p1);
      const on2 = await armGuard(p2);
      const on3 = await armGuard(p3);
      const onStates = await Promise.all([guardState(tab1), guardState(tab2), guardState(tab3)]);
      await reset();
      await secretFetch(p3, 'after-resume');
      await sleep(900);
      const leakedResume = markersInServerLog();
      const resumeBlocked = await waitForEvent(
        (e) => e.layer === 'network' && e.outcome === 'blocked',
        2500
      );

      await popup.reload();
      await popup.waitForSelector('#guard-text');
      await sleep(500);
      const resumedUi = await popup.evaluate(() => ({
        text: document.getElementById('guard-text').textContent,
        enabled: document.getElementById('enabled').checked
      }));

      const ok =
        popupInfo.errors.length === 0 &&
        /^Active —/.test(beforeUi.text.trim()) &&
        beforeUi.enabled === true &&
        configOff &&
        off1 &&
        off2 &&
        !attachedOff1 &&
        !attachedOff2 &&
        page1Off?.enabled === false &&
        /^Paused — Master switch is off/.test(pausedUi.text.trim()) &&
        pausedUi.enabled === false &&
        !pausedUi.dot.split(/\s+/).includes('armed') &&
        pausedUi.hasArmButton === false &&
        newTabStateOff == null &&
        !newTabAttachedOff &&
        page3Off?.enabled === false &&
        configOn &&
        on1.ok &&
        on2.ok &&
        on3.ok &&
        onStates.every((s) => s && s.attached === true && s.fetchEnabled === true) &&
        leakedResume.length === 0 &&
        !!resumeBlocked &&
        /^Active —/.test(resumedUi.text.trim()) &&
        resumedUi.enabled === true;
      record({
        id: 'A3',
        layer: 'ui',
        name: 'Master switch OFF immediately pauses every guard and ON resumes automatic protection',
        expected: 'OFF detaches all tabs and prevents auto-attach on new tabs; popup shows Paused; ON reattaches all tabs and blocks again',
        observed: `before="${beforeUi.text}" paused="${pausedUi.text}" offDetached=${off1 && off2} debuggerAfterOff=${attachedOff1 || attachedOff2} newTabGuard=${newTabStateOff ? 'present' : 'none'} resumed="${resumedUi.text}" attachedCount=${onStates.filter((s) => s?.attached).length}/3 leaked=${leakedResume.length}`,
        status: ok ? 'PASS' : 'FAIL',
        evidence: { beforeUi, configOff, off1, off2, attachedOff1, attachedOff2, page1Off, pausedUi, newTabStateOff, newTabAttachedOff, page3Off, configOn, onStates, leakedResume, resumedUi }
      });
      await popup.close();
      await p1.close();
      await p2.close();
      await p3.close();
      await waitForNoGuard(tab1, 3000);
      await waitForNoGuard(tab2, 3000);
      await waitForNoGuard(tab3, 3000);
    }

    // --- C1 capsule drag/reposition, persistence, live count preserved, no accidental click
    {
      const page = await freshPage();
      await armGuard(page);
      const popupBefore = (await popupContexts()).length;
      await reset();
      await secretFetch(page, 'capsule-block');
      await waitForEvent((e) => e.layer === 'network' && e.outcome === 'blocked', 3000);
      const probedBlocked = await waitForProbe(
        page,
        (p) => p.blocked >= 1 && /blocked/.test(p.badgeLabel || ''),
        4000
      );
      const before = await waitForCapsule(
        page,
        (c) => c.width > 0 && c.height > 0 && /blocked/.test(c.label || ''),
        4000
      );
      const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
      const dx = -320;
      const dy = -180;
      const startX = before.left + before.width / 2;
      const startY = before.top + before.height / 2;
      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(startX + dx, startY + dy, { steps: 12 });
      await page.mouse.up();
      await sleep(600);
      const after = await capsuleProbe(page);
      const probeAfter = await probe(page);
      const popupAfter = (await popupContexts()).length;
      const stored = await worker.evaluate(() =>
        chrome.storage.local.get('pv-capsule-position').then((data) => data['pv-capsule-position'] || null)
      );
      const movedDx = after.left - before.left;
      const movedDy = after.top - before.top;

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(
        () => !!document.getElementById('promptveil-root')?.getAttribute('data-pv-tab')
      );
      const restored = await waitForCapsule(
        page,
        (c) => Math.abs(c.left - stored.left) <= 1.5 && Math.abs(c.top - stored.top) <= 1.5,
        6000
      );
      const inViewport =
        after.left >= 0 &&
        after.top >= 0 &&
        after.left + after.width <= viewport.width + 1 &&
        after.top + after.height <= viewport.height + 1;
      const ok =
        !!probedBlocked &&
        !!before &&
        before.state === 'blocked' &&
        before.label === 'PromptVeil active · 1 blocked' &&
        !!after &&
        Math.abs(movedDx - dx) <= 6 &&
        Math.abs(movedDy - dy) <= 6 &&
        inViewport &&
        probeAfter?.blocked === 1 &&
        /blocked/.test(probeAfter?.badgeLabel || '') &&
        after.state === 'blocked' &&
        after.label === before.label &&
        popupAfter === popupBefore &&
        !!stored &&
        Math.abs(stored.left - Math.round(after.left)) <= 1 &&
        Math.abs(stored.top - Math.round(after.top)) <= 1 &&
        !!restored &&
        Math.abs(restored.left - stored.left) <= 1.5 &&
        Math.abs(restored.top - stored.top) <= 1.5;
      record({
        id: 'C1',
        layer: 'ui',
        name: 'Capsule drags to a new position, persists it, keeps live count, and does not open the popup',
        expected: 'capsule moves by the drag delta within the viewport, saves position, preserves blocked label/state, reload restores position, drag does not open popup',
        observed: `moved=(${movedDx.toFixed(1)},${movedDy.toFixed(1)}) target=(${dx},${dy}) inViewport=${inViewport} label="${after?.label}" state=${after?.state} blocked=${probeAfter?.blocked} popupContexts=${popupBefore}->${popupAfter} stored=(${stored?.left},${stored?.top}) restored=${restored ? `${restored.left.toFixed(1)},${restored.top.toFixed(1)}` : 'none'}`,
        status: ok ? 'PASS' : 'FAIL',
        evidence: { before, after, stored, restored, viewport, movedDx, movedDy, probeAfter, popupBefore, popupAfter }
      });
      await page.close();
    }

    // --- C3 fallback popup window when native openPopup is unavailable (Chrome < 127)
    {
      const page = await freshPage();
      await armGuard(page);
      const tabId = await pageTabId(page);
      const cap = await waitForCapsule(page, (c) => c.width > 0 && c.height > 0, 5000);
      let popupPage = null;
      let popupUi = null;
      let popupErrors = [];
      let stubType = 'not-stubbed';
      try {
        await worker.evaluate(() => {
          self.__pvOrigOpenPopup = chrome.action.openPopup;
          Object.defineProperty(chrome.action, 'openPopup', {
            value: undefined,
            configurable: true,
            writable: true
          });
        });
        stubType = await worker.evaluate(() => typeof chrome.action.openPopup);
        const pagePromise = context.waitForEvent('page', { timeout: 5000 });
        await page.mouse.click(cap.left + cap.width / 2, cap.top + cap.height / 2);
        popupPage = await pagePromise;
        popupPage.on('pageerror', (error) => popupErrors.push(String(error)));
        await popupPage.waitForLoadState('domcontentloaded');
        await popupPage.waitForSelector('#guard-text', { timeout: 8000 });
        await sleep(600);
        popupUi = await popupPage.evaluate(async () => ({
          href: location.href,
          text: document.getElementById('guard-text').textContent,
          hasArmButton: !!document.getElementById('guard-toggle'),
          windowType: await chrome.windows.getCurrent().then((w) => w.type).catch(() => null)
        }));
      } finally {
        if (popupPage) await popupPage.close().catch(() => {});
        await worker.evaluate(() => {
          if (self.__pvOrigOpenPopup) {
            Object.defineProperty(chrome.action, 'openPopup', {
              value: self.__pvOrigOpenPopup,
              configurable: true,
              writable: true
            });
          }
          delete self.__pvOrigOpenPopup;
        });
      }
      await sleep(250);
      const ok =
        stubType === 'undefined' &&
        !!popupUi &&
        popupUi.href.includes(`/src/popup.html?tabId=${tabId}`) &&
        popupUi.windowType === 'popup' &&
        /^Active —/.test(popupUi.text.trim()) &&
        popupUi.hasArmButton === false &&
        popupErrors.length === 0;
      record({
        id: 'C3',
        layer: 'ui',
        name: 'Fallback opens the real popup page in a popup window targeting the clicked tab',
        expected: 'when chrome.action.openPopup is unavailable, clicking the capsule opens popup.html?tabId=<tab> in a popup window with no Arm button',
        observed: `openPopupType=${stubType} href=${popupUi?.href || 'none'} windowType=${popupUi?.windowType} guard="${popupUi?.text || ''}" errors=${popupErrors.length}`,
        status: ok ? 'PASS' : 'FAIL',
        note: 'chrome.action.openPopup was temporarily undefined in the service worker to exercise the fallback path used on Chrome versions before 127.',
        evidence: { tabId, cap, popupUi, popupErrors, stubType }
      });
      await page.close();
    }

    // --- C2 capsule click opens the real PromptVeil popup (native chrome.action.openPopup)
    {
      const page = await freshPage();
      await armGuard(page);
      const cap = await waitForCapsule(page, (c) => c.width > 0 && c.height > 0, 5000);
      const before = (await popupContexts()).length;
      await page.mouse.click(cap.left + cap.width / 2, cap.top + cap.height / 2);
      let contexts = [];
      const start = Date.now();
      while (Date.now() - start < 5000) {
        contexts = await popupContexts();
        if (contexts.some((c) => /\/src\/popup\.html$/.test(c.url))) break;
        await sleep(150);
      }
      const popupCtx = contexts.find((c) => /\/src\/popup\.html$/.test(c.url));
      const popupTabs = await worker.evaluate(async () => {
        const tabs = await chrome.tabs.query({});
        return tabs.filter((t) => (t.url || '').includes('/src/popup.html')).length;
      });
      const ok = !!popupCtx && popupCtx.type === 'POPUP' && contexts.length > before && popupTabs === 0;
      record({
        id: 'C2',
        layer: 'ui',
        name: 'Capsule click opens the real extension popup via native chrome.action.openPopup',
        expected: 'a POPUP extension context for src/popup.html appears (not a tab), proving the actual action popup opened',
        observed: `popupContext=${popupCtx ? popupCtx.type + ':' + popupCtx.url : 'none'} count=${before}->${contexts.length} popupTabs=${popupTabs}`,
        status: ok ? 'PASS' : 'FAIL',
        evidence: { cap, before, contexts, popupCtx, popupTabs }
      });
      await page.close();
    }
  }

  // --- R1 browser restart keeps config and automatically resumes protection
  {
    await setEnabled(true);
    await setNetworkPatterns(['*://127.0.0.1:8787/*']);
    await sleep(250);
    await context.close().catch(() => {});
    await launchBrowser();
    const storedConfig = await worker.evaluate(() =>
      chrome.storage.local.get('config').then((data) => data.config || null)
    );
    const page = await freshPage();
    const tabId = await pageTabId(page);
    const guard = await armGuard(page, { timeout: 10000 });
    const state = guard.ok ? await guardState(tabId) : null;
    const extensionAttached = await canDebugTab(tabId);
    await reset();
    await secretFetch(page, 'after-restart');
    await sleep(900);
    const leaked = markersInServerLog();
    const blockedEvent = await waitForEvent(
      (e) => e.layer === 'network' && e.outcome === 'blocked',
      2500
    );
    const popupInfo = await openPopupForTab(tabId);
    const ui = await popupInfo.page.evaluate(() => ({
      text: document.getElementById('guard-text').textContent,
      enabled: document.getElementById('enabled').checked
    }));
    await popupInfo.page.close();
    const ok =
      storedConfig?.enabled === true &&
      Array.isArray(storedConfig.networkPatterns) &&
      storedConfig.networkPatterns.includes('*://127.0.0.1:8787/*') &&
      guard.ok &&
      state?.attached === true &&
      state.fetchEnabled === true &&
      state.automatic === true &&
      extensionAttached &&
      leaked.length === 0 &&
      !!blockedEvent &&
      popupInfo.errors.length === 0 &&
      /^Active —/.test(ui.text.trim()) &&
      ui.enabled === true;
    record({
      id: 'R1',
      layer: 'lifecycle',
      name: 'Chrome restart preserves Master switch and automatically resumes protection',
      expected: 'restarted browser loads persisted config, new supported tab auto-attaches without manual action, blocks a secret request; popup shows Active',
      observed: `storedEnabled=${storedConfig?.enabled} storedPatterns=${JSON.stringify(storedConfig?.networkPatterns || [])} attached=${state?.attached} automatic=${state?.automatic} debuggerAttached=${extensionAttached} leaked=${leaked.length} blockedEvent=${!!blockedEvent} ui="${ui.text}"`,
      status: ok ? 'PASS' : 'FAIL',
      evidence: { storedConfig, guard, state, extensionAttached, leaked, blockedEvent, ui, uiErrors: popupInfo.errors }
    });
    await page.close();
  }
}

// ----------------------------------------------------------------- drop/paste

async function dropFile(page, path) {
  const client = await page.context().newCDPSession(page);
  const box = await page.locator('#composer').boundingBox();
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  try {
    // Chrome requires drag interception to be enabled before synthetic drags
    // are delivered to the renderer.
    await client.send('Input.setInterceptDrags', { enabled: true }).catch(() => {});
    const data = { items: [], files: [path], dragOperationsMask: 1 };
    await client.send('Input.dispatchDragEvent', { type: 'dragEnter', x, y, data });
    await client.send('Input.dispatchDragEvent', { type: 'dragOver', x, y, data });
    await sleep(120);
    // The page's own dragover handler adds this class. That is a delivery signal
    // which does not depend on the extension intercepting `drop`.
    const hovering = await page.evaluate(
      () => !!document.getElementById('composer')?.classList.contains('dragover')
    );
    await client.send('Input.dispatchDragEvent', { type: 'drop', x, y, data });
    await sleep(250);
    if (hovering) return 'trusted-cdp';
    throw new Error('drag not delivered to page');
  } catch (_) {
    // Fallback: synthetic DragEvent (isTrusted === false).
    await page.evaluate(async (filePath) => {
      const name = filePath.split(/[/\\]/).pop();
      const buf = await (await fetch('/_fixture?name=' + encodeURIComponent(name))).arrayBuffer();
      const file = new File([buf], name);
      const dt = new DataTransfer();
      dt.items.add(file);
      document.getElementById('composer').dispatchEvent(
        new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 420, clientY: 300 })
      );
    }, path);
    return 'synthetic';
  } finally {
    await client.detach().catch(() => {});
  }
}

async function pasteText(page, text) {
  // Preferred path: real clipboard + real Ctrl+V => trusted paste event.
  try {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
    await page.evaluate((value) => navigator.clipboard.writeText(value), text);
    await page.click('#prompt');
    await page.keyboard.press('Control+V');
    await sleep(300);
    const pasted = await page.evaluate(() => document.getElementById('prompt').innerText);
    // A blocked paste leaves the composer empty but opens the block dialog;
    // either outcome means the trusted paste event was delivered.
    const blocked = (await dialogVisible(page)) > 0;
    if (pasted.includes(text.slice(0, 12)) || blocked) return 'trusted-clipboard';
  } catch (_) {
    /* fall through */
  }
  // Fallback: synthetic ClipboardEvent (isTrusted === false).
  await page.evaluate((value) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', value);
    document.getElementById('prompt').dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt })
    );
  }, text);
  return 'synthetic';
}

// --------------------------------------------------------------------- run

try {
  await main();
} catch (err) {
  console.error('\n[fatal]', err);
  record({
    id: 'FATAL',
    layer: 'harness',
    name: 'Suite aborted',
    expected: 'all tests run',
    observed: String(err && err.message),
    status: 'FAIL'
  });
} finally {
  await disarmAll().catch(() => {});
  if (context) await context.close().catch(() => {});
  server.close();
  await rm(userDataDir, { recursive: true, force: true }).catch(() => {});
}

// ------------------------------------------------------------------- report

const summary = results.reduce(
  (acc, r) => {
    acc.total += 1;
    acc[r.status] = (acc[r.status] || 0) + 1;
    return acc;
  },
  { total: 0 }
);

const payload = {
  generatedAt: new Date().toISOString(),
  startedAt: startedAt.toISOString(),
  durationMs: Date.now() - startedAt.getTime(),
  chrome: CHROME,
  extension: extensionId,
  summary,
  results
};

await writeFile(join(ROOT, 'RESULTS.json'), JSON.stringify(payload, null, 2) + '\n');

const lines = [];
lines.push('# PromptVeil browser guard — automated test results');
lines.push('');
lines.push(`Generated: ${payload.generatedAt}`);
lines.push(`Browser: Chromium \`${CHROME}\``);
lines.push(`Extension id: \`${extensionId}\` (test build)`);
lines.push(`Duration: ${(payload.durationMs / 1000).toFixed(1)}s`);
lines.push('');
lines.push(`**${summary.PASS || 0} pass · ${summary.FAIL || 0} fail · ${summary.PARTIAL || 0} partial · ${summary.UNSUPPORTED || 0} unsupported** of ${summary.total}`);
lines.push('');
lines.push('| ID | Layer | Test | Expected | Observed | Status |');
lines.push('| --- | --- | --- | --- | --- | --- |');
for (const r of results) {
  const cell = (v) => String(v || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  lines.push(
    `| ${cell(r.id)} | ${cell(r.layer)} | ${cell(r.name)} | ${cell(r.expected)} | ${cell(r.observed)} | **${cell(r.status)}** |`
  );
}
lines.push('');
lines.push('## Notes');
for (const r of results.filter((r) => r.note)) {
  lines.push(`- **${r.id}** — ${r.note}`);
}
lines.push('');
await writeFile(join(ROOT, 'RESULTS.md'), lines.join('\n') + '\n');

console.log(`\n${summary.PASS || 0} pass, ${summary.FAIL || 0} fail, ${summary.PARTIAL || 0} partial, ${summary.UNSUPPORTED || 0} unsupported`);
console.log(`wrote RESULTS.json and RESULTS.md`);
process.exit(summary.FAIL ? 1 : 0);
