/* PromptVeil V4 — one focused final verification pass.
   Headed Chromium (system Chrome) against the built dist on :4173.
   Covers: veil state + idle sharpness, full scroll, interactions,
   footer settling timing, reduced-motion, WebGL fallback, console/network,
   mobile 390, and main-thread frame cadence during idle / pointer / settle.
   No source files are touched. */
import { chromium } from 'playwright'

const URL = 'http://127.0.0.1:4173'
const OUT = 'audit-build/final-check'
const results = {}

function report() {
  console.log('FINAL-CHECK-JSON ' + JSON.stringify(results))
}

async function quiet(page) {
  page.on('pageerror', (e) => results.errors.push(String(e).slice(0, 200)))
  page.on('console', (m) => {
    if (m.type() === 'error') results.consoleErrors.push(m.text().slice(0, 160))
  })
  page.on('requestfailed', (r) =>
    results.failedRequests.push({ url: r.url().slice(0, 120), why: r.failure()?.errorText ?? '' }),
  )
}

async function wait(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

async function canvasInfo(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('.veil-stage__canvas')
    return canvas ? { w: canvas.width, h: canvas.height, stage: document.querySelector('.veil-stage')?.className } : null
  })
}

async function frameStats(page, samples) {
  return page.evaluate((n) => {
    return new Promise((resolve) => {
      const gaps = []
      let last = performance.now()
      let frames = 0
      const tick = (now) => {
        gaps.push(now - last)
        last = now
        frames += 1
        if (frames < n) requestAnimationFrame(tick)
        else {
          const sorted = [...gaps].sort((a, b) => a - b)
          const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length
          resolve({
            avgMs: Math.round(avg * 10) / 10,
            p95Ms: Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10,
            maxMs: Math.round(sorted[sorted.length - 1] * 10) / 10,
            fps: Math.round(1000 / avg),
          })
        }
      }
      requestAnimationFrame(tick)
    })
  }, samples)
}

const browser = await chromium.launch({ channel: 'chrome', headless: false })

// ── 1 · desktop main pass ────────────────────────────────────────────────
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  results.errors = []
  results.consoleErrors = []
  results.failedRequests = []
  quiet(page)
  await page.goto(URL, { waitUntil: 'networkidle' })
  await wait(2200)
  results.desktop = {}

  const live = await page.evaluate(() => !!document.querySelector('.veil-stage.is-live'))
  results.desktop.veilLive = live
  await wait(1200)
  results.desktop.idleCanvas = await canvasInfo(page)
  await page.mouse.move(980, 340, { steps: 12 })
  await wait(700)
  results.desktop.activeCanvas = await canvasInfo(page)
  await wait(1600)
  results.desktop.idleCanvas2 = await canvasInfo(page)

  // full scroll, section by section
  const sections = ['risk', 'transform', 'architecture', 'decisions', 'workflows', 'evidence', 'limitations', 'signature']
  results.desktop.sections = {}
  for (const id of sections) {
    await page.evaluate((s) => document.getElementById(s)?.scrollIntoView({ block: 'start' }), id)
    await wait(1600)
    const state = await page.evaluate((s) => {
      const el = document.getElementById(s)
      const rect = el.getBoundingClientRect()
      return {
        topVisible: rect.top >= -4 && rect.top < window.innerHeight * 0.6,
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        veilSection: document.querySelector('[data-veil-section="' + (el?.dataset.veilSection ?? '') + '"]') != null,
      }
    }, id)
    results.desktop.sections[id] = state
  }

  // footer settle: scroll to very bottom, sample canvas + frames during approach
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
  await wait(400)
  results.desktop.settleFrames = await frameStats(page, 120)
  await wait(1400)
  results.desktop.settleCanvas = await canvasInfo(page)

  // idle perf back at hero
  await page.evaluate(() => document.getElementById('top')?.scrollIntoView())
  await wait(1800)
  results.desktop.idleFrames = await frameStats(page, 120)
  await page.mouse.move(720, 450, { steps: 2 })
  await page.mouse.down()
  await wait(600)
  results.desktop.pressFrames = await frameStats(page, 90)
  await page.mouse.up()

  // interactions
  await page.mouse.move(720, 900, { steps: 1 })
  await page.evaluate(() => document.getElementById('decisions')?.scrollIntoView())
  await wait(1500)
  const allowButton = page.locator('.decision--allow .decision__trigger')
  await allowButton.click()
  await wait(900)
  results.desktop.allowOpen = await page.evaluate(() => document.querySelector('#decisions')?.dataset.veilDecision)
  const invite = page.locator('.decision--redact .decision__trigger')
  await invite.click()
  await wait(700)

  await page.evaluate(() => document.getElementById('architecture')?.scrollIntoView())
  await wait(1400)
  await page.locator('#arch-tab-agent').click()
  await wait(700)
  results.desktop.agentTabActive = await page.evaluate(() => document.getElementById('arch-tab-agent')?.getAttribute('aria-selected'))
  await page.locator('.arch-node--agent .arch-node__focus').click()
  await wait(500)

  await page.evaluate(() => document.getElementById('evidence')?.scrollIntoView())
  await wait(1400)
  await page.locator('.method__item summary').first().click()
  await wait(600)
  results.desktop.methodOpen = await page.evaluate(() => document.querySelector('.method__item')?.hasAttribute('open'))

  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
  await wait(1800)
  const mark = page.locator('.signature__mark')
  await mark.hover()
  await wait(700)
  results.desktop.signatureTipVisible = await page.evaluate(() => document.querySelector('.signature__tip')?.classList.contains('is-visible'))
  await mark.dispatchEvent('pointerdown')
  await wait(250)
  results.desktop.rippleCount = await page.locator('.signature__ripple').count()
  await mark.dispatchEvent('pointerup')

  // footer DOM-settled check: sheet band pose is behind the mark (visual), we check veil swneeze values indirectly via canvas class
  await page.screenshot({ path: OUT + '/desktop-footer-settled.png' })

  results.desktop.finalCanvas = await canvasInfo(page)
  results.desktop.consoleErrors = results.consoleErrors
  results.desktop.failedRequests = results.failedRequests
  results.desktop.pageErrors = results.errors
  await page.close()
}

// ── 2 · mobile 390 ───────────────────────────────────────────────────────
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: false })
  results.mobile = {}
  const errs = []
  const fails = []
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)))
  page.on('requestfailed', (r) => fails.push(r.url().slice(0, 120)))
  await page.goto(URL, { waitUntil: 'networkidle' })
  await wait(2400)
  results.mobile.overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  results.mobile.veilLive = await page.evaluate(() => !!document.querySelector('.veil-stage.is-live'))
  const ids = ['risk', 'transform', 'architecture', 'decisions', 'workflows', 'evidence', 'limitations']
  for (const id of ids) {
    await page.evaluate((s) => document.getElementById(s)?.scrollIntoView({ block: 'start' }), id)
    await wait(1300)
    results.mobile[id + 'OverflowX'] = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    )
  }
  await page.evaluate(() => window.scrollTo({ top: 0 }))
  await wait(1000)
  await page.locator('.nav__toggle').click()
  await wait(600)
  results.mobile.menuOpen = await page.evaluate(() => document.querySelector('.nav-panel')?.classList.contains('is-open'))
  await page.keyboard.press('Escape')
  await wait(500)
  results.mobile.menuClosedByEscape = await page.evaluate(() => !document.querySelector('.nav-panel')?.classList.contains('is-open'))
  results.mobile.errors = errs
  results.mobile.failedRequests = fails
  await page.close()
}

// ── 3 · reduced motion ───────────────────────────────────────────────────
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  results.reduced = {}
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)))
  await page.goto(URL, { waitUntil: 'networkidle' })
  await wait(1800)
  results.reduced.veilStage = await page.evaluate(() => document.querySelector('.veil-stage')?.className)
  results.reduced.canvasCount = await page.locator('.veil-stage__canvas').count()
  results.reduced.staticSequence = await page.evaluate(() => {
    const panel = document.querySelector('.readout__panel')
    return panel ? getComputedStyle(panel).position : null
  })
  results.reduced.errors = errs
  await page.close()
}

// ── 4 · WebGL fallback (disabled GPU) ────────────────────────────────────
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.grantPermissions([])
  const page = await context.newPage()
  await page.addInitScript(() => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type === 'webgl' || type === 'webgl2') {
        throw new Error('webgl disabled for fallback test')
      }
      return originalGetContext.call(this, type, ...args)
    }
  })
  results.fallback = {}
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)))
  await page.goto(URL, { waitUntil: 'networkidle' })
  await wait(1800)
  results.fallback.stageClass = await page.evaluate(() => document.querySelector('.veil-stage')?.className)
  results.fallback.ribbons = await page.locator('.veil-fallback__ribbon').count()
  results.fallback.errors = errs
  await page.close()
  await context.close()
}

await browser.close()
report()
