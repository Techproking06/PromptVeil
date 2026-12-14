/* Targeted checks for the install sections (needs `npm run preview` on 4173).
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

  // 1. Sections present, in order
  const order = await page.evaluate(() => {
    const ids = ['evidence', 'install-browser', 'install-agent', 'limitations']
    return ids.map((id) => {
      const el = document.getElementById(id)
      return el ? el.getBoundingClientRect().top : null
    })
  })
  check('both install sections render', order.every((v) => v !== null), JSON.stringify(order))
  check('sections ordered evidence → browser → agent → limitations', order[0] < order[1] && order[1] < order[2] && order[2] < order[3])

  // 2. Browser Guard: tabs + commands + download card
  const bg = page.locator('#install-browser')
  await bg.scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  check('browser section has GUI and CLI tabs', (await bg.locator('.itabs__tab').count()) === 2)
  const guiLabel = await bg.locator('.itabs__tab[aria-selected="true"]').textContent()
  check('GUI tab is the default', guiLabel?.trim() === 'GUI', guiLabel?.trim())
  const downloadUrl = await bg.locator('.idown__button').getAttribute('href')
  const downloadStatus = await page.request.get(BASE + downloadUrl)
  check('browser download link is real', downloadStatus.ok(), `${BASE}${downloadUrl} → ${downloadStatus.status()}`)
  const sumText = await bg.locator('.idown__sum code').textContent()
  check('browser checksum shown', /^[0-9a-f]{16,}/.test(sumText ?? ''), sumText?.trim())
  await bg.locator('.itabs__tab', { hasText: 'CLI' }).click()
  await page.waitForTimeout(200)
  check('CLI tab shows command blocks', (await bg.locator('.icmd').count()) >= 4)
  const cliCopy = bg.locator('.icmd__copy').first()
  await cliCopy.click()
  await page.waitForTimeout(300)
  check('CLI copy button gives feedback', /copied/.test((await cliCopy.textContent()) ?? ''))

  // 3. Agent Guard: policy editor + CLI verification commands
  const ag = page.locator('#install-agent')
  await ag.scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  check('agent section has GUI and CLI tabs', (await ag.locator('.itabs__tab').count()) === 2)
  check('policy editor rendered in GUI tab', (await ag.locator('.ieditor__area').count()) === 1)
  const policyText = await ag.locator('.ieditor__area').inputValue()
  check('policy template is valid JSON', JSON.parse(policyText)?.agent?.denyOnSecret === true)
  await ag.locator('.itabs__tab', { hasText: 'CLI' }).click()
  await page.waitForTimeout(200)
  const cliText = await ag.locator('.icmd__pre').first().textContent()
  check('agent CLI download command targets live URL', cliText?.includes('promptveil-agent-guard-1.0.0.zip'))
  const agentDownloadUrl = await ag.locator('.idown__button').getAttribute('href')
  check('agent download link is real', (await page.request.get(BASE + agentDownloadUrl)).ok())

  // 4. Nav indexes the new sections
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(300)
  await page.locator('.nav__toggle').click()
  await page.waitForTimeout(300)
  const panelLabels = await page.locator('.nav-panel__links a').allTextContents()
  check('nav panel lists both install sections', panelLabels.some((l) => l.includes('Browser Guard')) && panelLabels.some((l) => l.includes('Agent Guard')))
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(300)

  // 5. Themes + console + overflow
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'))
  await page.waitForTimeout(400)
  const lightBg = await ag.evaluate((el) => getComputedStyle(el.querySelector('.install__main')).getPropertyValue('backdrop-filter'))
  check('install glass renders under light theme', lightBg.includes('blur'))
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  check('no console or page errors', errors.length === 0, errors.slice(0, 3).join(' | '))

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const mpage = await mobile.newPage()
  const merrors = []
  mpage.on('console', (m) => m.type() === 'error' && merrors.push(m.text()))
  mpage.on('pageerror', (e) => merrors.push(e.message))
  await mpage.goto(BASE, { waitUntil: 'networkidle' })
  const overflow = await mpage.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
  }))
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
