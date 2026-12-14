/* Targeted checks for the install experience (needs `npm run preview` on 4173).
   Run: npm run qa:install */
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const results = []
let failed = 0

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`))
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto(BASE, { waitUntil: 'networkidle' })

  // 1. Exact section header strings
  const head = await page.locator('#install .eyebrow').textContent()
  const h2 = await page.locator('#install h2').textContent()
  const intro = await page.locator('#install .section__intro').textContent()
  check('label is 04 / Install', (head?.includes('04') ?? false) && (head?.includes('Install') ?? false), head?.trim())
  check('heading exact', h2?.replace(/\s+/g, ' ') === 'Choose your guard. Download or install.', h2?.replace(/\s+/g, ' '))
  check('intro exact', intro?.replace(/\s+/g, ' ') === 'Two products, one shared core, three decisions. Pick the guard for your workflow — protection runs locally.')

  // 2. Browser Guard card — exact copy
  const bg = page.locator('.icard--browser')
  check('browser tag', (await bg.locator('.icard__tag').textContent())?.trim() === 'Browser Guard · Web uploads')
  check('browser title', (await bg.locator('h3').textContent())?.trim() === 'Protect your browser uploads')
  check('browser description', (await bg.locator('.icard__line').textContent())?.trim() === 'Detects and blocks exposed credentials in files and data sent through supported browser workflows.')
  const bgBtn = bg.locator('.icard__action')
  check('primary button says Add to Browser', (await bgBtn.textContent())?.includes('Add to Browser'))
  const bgUrl = await bgBtn.getAttribute('href')
  check('browser download is the real zip', (await page.request.get(BASE + bgUrl)).ok(), `${bgUrl} → ${(await page.request.get(BASE + bgUrl)).status()}`)
  check('browser details summary is Installation Guide', (await bg.locator('summary').textContent())?.includes('Installation Guide'))
  await bg.locator('summary').click()
  await page.waitForTimeout(300)
  const steps = await bg.locator('.istep h4').allTextContents()
  check('browser guide has the 5 steps', JSON.stringify(steps.slice(0, 5)) === JSON.stringify(['Download', 'Extract', 'Open extensions', 'Enable Developer mode', 'Load unpacked']), steps.join(' | '))
  const shortcut = await bg.locator('.icmd__pre').first().textContent()
  check('chrome://extensions shortcut copyable', shortcut?.includes('chrome://extensions'))
  const bgCopy = bg.locator('.icmd__copy').first()
  await bgCopy.click()
  await page.waitForTimeout(250)
  check('browser copy button gives feedback', /copied/i.test((await bgCopy.textContent()) ?? ''))
  const bgMeta = await bg.locator('.imeta').textContent()
  check('browser limits visible (no universal claim)', (bgMeta?.includes('Chromium-based') ?? false) && (bgMeta?.includes('Not Firefox or Safari') ?? false))

  // 3. Agent Guard card — exact copy
  const ag = page.locator('.icard--agent')
  check('agent tag', (await ag.locator('.icard__tag').textContent())?.trim() === 'Agent Guard · CLI workflows')
  check('agent title', (await ag.locator('h3').textContent())?.trim() === 'Protect your AI coding workflows')
  check('agent description', (await ag.locator('.icard__line').textContent())?.trim() === 'Detects and redacts exposed credentials in prompts, tool inputs and shell commands across supported CLI coding-agent workflows.')
  const agBtn = ag.locator('.icard__action')
  check('primary button says Download Agent Guard', (await agBtn.textContent())?.includes('Download Agent Guard'))
  const agUrl = await agBtn.getAttribute('href')
  check('agent download is the real zip', (await page.request.get(BASE + agUrl)).ok())
  const quickLine = await ag.locator('.icard__quick-line').textContent()
  check('quick-install line exact', quickLine?.trim() === 'Install into your CLI agent project with PowerShell:', quickLine?.trim())
  const oneLine = await ag.locator('.icmd__pre').first().textContent()
  check('one-line install command shown', (oneLine?.includes('Invoke-WebRequest') ?? false) && (oneLine?.includes('promptveil-agent-guard-1.0.0.zip') ?? false))
  await ag.locator('summary').click()
  await page.waitForTimeout(250)
  const agMeta = await ag.locator('.imeta').textContent()
  check('OpenCode is the supported integration', agMeta?.includes('OpenCode is the currently supported CLI integration'))
  check('no unsupported CLI agents advertised', agMeta?.includes('Claude Code') && agMeta?.includes('are not supported'))
  const agCopy = ag.locator('.icmd__copy').first()
  await agCopy.click()
  await page.waitForTimeout(250)
  check('agent copy button gives feedback', /copied/i.test((await agCopy.textContent()) ?? ''))

  // 4. Themes, overflow, console
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'))
  await page.waitForTimeout(400)
  const blur = await bg.evaluate((el) => getComputedStyle(el).getPropertyValue('backdrop-filter'))
  check('glass renders under light theme', blur.includes('blur'))
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  check('no console or page errors', errors.length === 0, errors.slice(0, 3).join(' | '))

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const mpage = await mobile.newPage()
  const merrors = []
  mpage.on('console', (m) => m.type() === 'error' && merrors.push(m.text()))
  mpage.on('pageerror', (e) => merrors.push(e.message))
  await mpage.goto(BASE, { waitUntil: 'networkidle' })
  const overflow = await mpage.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }))
  check('no horizontal overflow on mobile', overflow.sw <= overflow.iw, JSON.stringify(overflow))
  check('no console errors on mobile', merrors.length === 0, merrors.slice(0, 3).join(' | '))
  await mobile.close()

  await context.close()
  await browser.close()
  console.log(`\n${results.length - failed}/${results.length} install checks passed.`)
  process.exit(failed ? 1 : 0)
}

main().catch((err) => {
  console.error('install-check crashed:', err)
  process.exit(1)
})
