/* Load the EXTRACTED release zip as an unpacked extension and drive the popup. */
import { chromium } from 'playwright'
import { join } from 'node:path'

const TEMP = process.env.TEMP || 'C:/Users/adity/AppData/Local/Temp'
const ext = join(TEMP, 'promptveil-browser-guard')
const results = []
let failed = 0
const check = (name, ok, detail = '') => { results.push(ok); if (!ok) failed += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`) }

const userData = join(TEMP, 'pv-load-test')
await import('node:fs/promises').then((fs) => fs.rm(userData, { recursive: true, force: true }))
const ctx = await chromium.launchPersistentContext(userData, {
  executablePath: join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1243', 'chrome-win64', 'chrome.exe'),
  headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-first-run'],
})
let [worker] = ctx.serviceWorkers()
if (!worker) worker = await ctx.waitForEvent('serviceworker', { timeout: 20000 })
const id = new URL(worker.url()).host
check('extension service worker loaded from extracted ZIP folder', !!id, id)
const page = await ctx.newPage()
const errs = []
page.on('pageerror', (e) => errs.push(e.message))
await page.goto(`chrome-extension://${id}/src/popup.html`, { waitUntil: 'networkidle' })
await page.waitForSelector('#theme', { timeout: 10000 })
const ver = await page.locator('#ver').textContent()
check('popup renders from extracted ZIP folder', ver?.trim() === '1.0.0', ver?.trim())
const natural = await page.locator('.mark img').evaluate((img) => ({ w: img.naturalWidth, h: img.naturalHeight, src: img.getAttribute('src') }))
check('popup shows the official logo image', natural.w === 128 && natural.h === 128 && (natural.src || '').includes('icon-128.png'), JSON.stringify(natural))
check('logo image actually loaded', await page.locator('.mark img').evaluate((img) => img.complete && img.naturalWidth > 0))
await page.screenshot({ path: 'audit-shots/install-popup-logo-dark.png' })
const before = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
await page.locator('#theme').click()
const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
check('popup theme toggle works', theme !== before, `changed ${before} → ${theme}`)
await page.waitForTimeout(300)
await page.screenshot({ path: 'audit-shots/install-popup-logo-light.png' })
check('no page errors in popup', errs.length === 0, errs.join('|'))
await ctx.close()
console.log(failed ? `\n${results.length - failed}/${results.length} load checks passed` : `\n${results.length}/4 load checks passed`)
process.exit(failed ? 1 : 0)
