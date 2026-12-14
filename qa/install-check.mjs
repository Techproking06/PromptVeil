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

  // 1. Hero CTA → install
  const heroCta = page.locator('.hero a[href="#install"]')
  check('hero has a Get PromptVeil CTA → #install', (await heroCta.count()) > 0, (await heroCta.textContent())?.trim().slice(0, 24))
  const ok1 = await page.locator('.hero__actions .hero__title, .hero .button--install').count()
  check('hero CTA uses the install style', ok1 >= 1)

  // 2. Nav order: 01 RISK / 02 TRANSFORM / 03 SYSTEM / 04 INSTALL / 05 EVIDENCE
  const navOrder = await page.locator('.nav__links .nav__link').evaluateAll((els) =>
    els.map((el) => {
      const index = el.querySelector('.nav__index')?.textContent?.trim() ?? ''
      const label = (el.textContent ?? '').replace(index, '').trim()
      return `${index}${label}`
    })
  )
  check('nav order is 01 Risk / 02 Transform / 03 System / 04 Install / 05 Evidence', JSON.stringify(navOrder) === JSON.stringify(['01Risk', '02Transform', '03System', '04Install', '05Evidence']), navOrder.join(' | '))

  // 3. Install section: two product cards
  const inst = page.locator('#install')
  check('install section renders', (await inst.count()) === 1)
  check('two product cards', (await inst.locator('.icard').count()) === 2)
  const labels = await inst.locator('.icard__action').allTextContents()
  check('download actions visible', labels.some((t) => t.includes('Download Extension')) && labels.some((t) => t.includes('Download / Install')), labels.map((l) => l.trim().slice(0, 20)).join(' | '))

  for (const [card, file] of [['.icard--browser', 'promptveil-browser-guard-1.0.0.zip'], ['.icard--agent', 'promptveil-agent-guard-1.0.0.zip']]) {
    const url = await inst.locator(`${card} .icard__action`).getAttribute('href')
    const res = await page.request.get(BASE + url)
    check(`${card} download link is real`, res.ok(), `${url} → ${res.status()}`)
  }

  // 4. Agent one-line CLI command with copy button
  const oneLine = await inst.locator('.icard--agent .icmd__pre').first().textContent()
  check('agent one-line install command shown', (oneLine?.includes('Invoke-WebRequest') ?? false) && (oneLine?.includes('opencode\\plugins') ?? false))
  const copyBtn = inst.locator('.icard--agent .icmd__copy').first()
  await copyBtn.click()
  await page.waitForTimeout(300)
  check('agent copy button gives feedback', /copied/.test((await copyBtn.textContent()) ?? ''))

  // 5. Expandable details keep GUI/CLI guidance
  check('details sections present', (await inst.locator('details.idetail').count()) === 2)
  const first = inst.locator('details.idetail').first()
  check('details start collapsed', !(await first.getAttribute('open')))
  await first.locator('summary').click()
  await page.waitForTimeout(300)
  check('details expand on click', (await first.getAttribute('open')) !== null)
  check('GUI guidance inside details', (await first.locator('.isteps').count()) >= 1)

  // 6. Version + compatibility chips
  const meta = await inst.locator('.idetail__meta, .icard__action small').first().textContent()
  check('version/compatibility shown', /1\.0\.0/.test(meta ?? ''))

  // 7. Themes + console + overflow
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'))
  await page.waitForTimeout(400)
  const blur = await inst.locator('.icard').first().evaluate((el) => getComputedStyle(el).getPropertyValue('backdrop-filter'))
  check('cards render glass under light theme', blur.includes('blur'))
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
