/* Main-thread Veil cost probe.
   Counts layout reads (patched before load) and samples rAF cadence in three
   scenarios: hero idle, transform scrub, footer settle. GPU cost is not
   measurable in headless SwiftShader; these numbers are main-thread only. */

import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://localhost:4173'

const SCENARIOS = [
  { name: 'hero-idle', target: 'top', settleMs: 2600, scrolls: 0 },
  { name: 'scrub-mid', target: 'transform', settleMs: 1500, scrolls: 12 },
  { name: 'footer-settle', target: 'signature', settleMs: 3600, scrolls: 0 },
]

async function sample(page, count) {
  return page.evaluate(
    (n) =>
      new Promise((resolve) => {
        const deltas = []
        let last = performance.now()
        const loop = (now) => {
          deltas.push(now - last)
          last = now
          if (deltas.length >= n) resolve(deltas)
          else requestAnimationFrame(loop)
        }
        requestAnimationFrame(loop)
      }),
    count,
  )
}

async function main() {
  await page_cleanup_marker()
}

async function page_cleanup_marker() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    await page.addInitScript(() => {
      const proto = Element.prototype
      const base = proto.getBoundingClientRect
      proto.getBoundingClientRect = function (...args) {
        window.__pvRectReads = (window.__pvRectReads ?? 0) + 1
        return base.apply(this, args)
      }
    })
    const errors = []
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(e.message))

    const avg = (arr) => arr.reduce((s, v) => s + v, 0) / arr.length
    const p95 = (arr) => [...arr].sort((x, y) => x - y)[Math.floor(arr.length * 0.95)]

    await page.goto(BASE, { waitUntil: 'load' })
    await page.waitForSelector('.veil-stage.is-live', { timeout: 15000 })

    for (const scenario of SCENARIOS) {
      const before = await page.evaluate(() => window.__pvRectReads)
      await page.evaluate((scenario) => {
        const section = document.getElementById(scenario.target)
        const top = section.getBoundingClientRect().top + window.scrollY
        const travel = Math.max(0, section.scrollHeight - window.innerHeight)
        const start = performance.now()
        let fired = 0
        const loop = () => {
          if (fired < scenario.scrolls) {
            fired += 1
            window.scrollTo(0, top + travel * (fired / scenario.scrolls))
          }
          if (performance.now() - start < scenario.settleMs) requestAnimationFrame(loop)
          else requestAnimationFrame(loop)
        }
        if (performance.now() - start < scenario.settleMs) requestAnimationFrame(loop)
      }, scenario)
      await new Promise((resolve) => setTimeout(resolve, scenario.settleMs + 2200))
      await page.waitForTimeout(300)
      const deltas = await sample(page, 120)
      const after = await page.evaluate(() => window.__pvRectReads)
      console.log(
        `[${scenario.name}] rAF ${Math.round(1000 / avg(deltas))} Hz · avg ${avg(deltas).toFixed(2)} ms · p95 ${p95(deltas).toFixed(2)} ms · rectReads ${after - before}`,
      )
    }
    console.log(errors.length ? `console errors: ${errors.join(' || ')}` : 'console errors: none')
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error('perf probe crashed:', error)
  process.exit(1)
})
