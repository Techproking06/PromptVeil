/* Real-GPU cadence sample (headed Chrome) with headless fallback. */
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://localhost:4173'

for (const headed of [false, true]) {
  let browser
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: !headed })
    if (headed) console.log('\nHEADED (real display pipeline; GPU acceleration depending on machine)')
    else console.log('\nHEADLESS (SwiftShader)')
  } catch (error) {
    console.log(`headed unavailable: ${error.message.split('\n')[0]}`)
    continue
  }
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const errors = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(BASE, { waitUntil: 'load' })
  await page.waitForSelector('.veil-stage.is-live', { timeout: 15000 })
  await page.waitForTimeout(2500)

  const sample = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          const deltas = []
          let last = performance.now()
          const loop = (now) => {
            deltas.push(now - last)
            last = now
            if (deltas.length >= 120) resolve(deltas)
            else requestAnimationFrame(loop)
          }
          requestAnimationFrame(loop)
        }),
    )
  const stats = (deltas) => {
    const avg = deltas.reduce((s, v) => s + v, 0) / deltas.length
    const sorted = [...deltas].sort((a, b) => a - b)
    return `rAF ${Math.round(1000 / avg)} Hz · avg ${avg.toFixed(2)} ms · p95 ${sorted[113].toFixed(2)} ms`
  }
  console.log('[active]', stats(await sample()))
  await page.waitForTimeout(1600)
  console.log('[idle]  ', stats(await sample()))
  await page.evaluate(() => {
    const s = document.getElementById('signature')
    const top = s.getBoundingClientRect().top + window.scrollY
    window.scrollTo(0, top)
  })
  console.log('[active]', stats(await sample()))
  await page.waitForTimeout(1600)
  console.log('[idle]  ', stats(await sample()))
  console.log('errors :', errors.length ? errors.join(' || ') : 'none')
  await browser.close()
}
