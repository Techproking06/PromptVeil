import { chromium } from 'playwright'
import { join } from 'node:path'

const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const OUT = 'audit-shots/install'
const browser = await chromium.launch({ channel: 'chrome', headless: true })

const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 } })
const page = await ctx.newPage()
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.locator('#install-browser').scrollIntoViewIfNeeded()
await page.waitForTimeout(1200)
await page.screenshot({ path: `${OUT}-browser-dark.png`, fullPage: false })
await page.locator('#install-agent').scrollIntoViewIfNeeded()
await page.waitForTimeout(1200)
await page.screenshot({ path: `${OUT}-agent-dark.png`, fullPage: false })
await page.locator('#install-agent').locator('.itabs__tab', { hasText: 'CLI' }).click()
await page.waitForTimeout(400)
await page.screenshot({ path: `${OUT}-agent-cli-dark.png`, fullPage: false })
await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'))
await page.waitForTimeout(500)
await page.locator('#install-browser').scrollIntoViewIfNeeded()
await page.waitForTimeout(600)
await page.screenshot({ path: `${OUT}-browser-light.png`, fullPage: false })
await ctx.close()

// popup — dark + light, in a real extension context
const userData = await import('node:fs/promises').then((fs) => fs.mkdtemp('pv-popup-shot-'))
const ext = 'products/browser-guard/browser/extension'
const pctx = await chromium.launchPersistentContext(userData, {
  executablePath: join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1243', 'chrome-win64', 'chrome.exe'),
  headless: true,
  args: [`--disable-extensions-except=${process.cwd()}\\${ext}`, `--load-extension=${process.cwd()}\\${ext}`, '--no-first-run'],
})
await pctx.grantPermissions(['clipboard-read', 'clipboard-write'])
const [worker] = pctx.serviceWorkers()
if (!worker) await pctx.waitForEvent('serviceworker', { timeout: 20000 })
const url = `chrome-extension://${new URL(worker.url()).host}/src/popup.html`
const ppage = await pctx.newPage()
await ppage.goto(url, { waitUntil: 'networkidle' })
await ppage.setViewportSize({ width: 384, height: 820 })
await ppage.waitForTimeout(600)
await ppage.screenshot({ path: `${OUT}-popup-dark.png` })
await ppage.evaluate(async () => {
  chrome.storage.local.set({ config: { enabled: true, interceptFiles: true, interceptDrop: true, interceptPaste: true, failClosed: true } })
  return new Promise((r) => setTimeout(r, 400))
})
await ppage.waitForTimeout(500)
await ppage.screenshot({ path: `${OUT}-popup-dark-on.png` })
await ppage.click('#theme')
await ppage.waitForTimeout(400)
await ppage.screenshot({ path: `${OUT}-popup-light.png` })
await pctx.close()
await browser.close()
console.log('shots written to audit-shots/install-*')
