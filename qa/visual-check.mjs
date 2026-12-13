import { chromium } from 'playwright'

const OUT = 'audit-build/final-check'
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)))
await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' })
await page.waitForTimeout(2400)
await page.screenshot({ path: OUT + '/v-hero-top.png' }) // hero idle-ish (activity)
await page.evaluate(() => document.getElementById('architecture')?.scrollIntoView({ block: 'start' }))
await page.waitForTimeout(1700)
await page.screenshot({ path: OUT + '/v-architecture.png' })
await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
await page.waitForTimeout(1900)
await page.screenshot({ path: OUT + '/v-footer-settled.png' })
await page.evaluate(() => document.getElementById('transform')?.scrollIntoView({ block: 'start' }))
await page.waitForTimeout(2400)
await page.screenshot({ path: OUT + '/v-transform-idle.png' })
console.log('VISUAL-JSON ' + JSON.stringify({ errors: errs, shots: 4 }))
await browser.close()
