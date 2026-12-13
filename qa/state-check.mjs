import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const results = []
let failed = 0

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const rect = (box) => box && { x: box.x, y: box.y, w: box.width, h: box.height }
const intersects = (a, b) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    const errors = []
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`)
    })
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))

    await page.goto(BASE, { waitUntil: 'networkidle' })
    await page.waitForSelector('.veil-stage.is-live', { timeout: 15000 })
    await page.waitForTimeout(1200)

    const hero = await page.evaluate(() => {
      const pick = (selector) => {
        const element = document.querySelector(selector)
        if (!element) return null
        const box = element.getBoundingClientRect()
        return { x: box.x, y: box.y, w: box.width, h: box.height }
      }
      return {
        title: pick('#hero-title'),
        lede: pick('.hero__lede'),
        rail: pick('.hero__rail'),
        aside: pick('.hero__aside'),
        asideDisplay: getComputedStyle(document.querySelector('.hero__aside')).display,
        canvas: pick('.veil-stage__canvas'),
        canvasOpacity: Number(getComputedStyle(document.querySelector('.veil-stage__canvas')).opacity),
      }
    })

    check('Hero aside is rendered on desktop', hero.asideDisplay !== 'none' && hero.aside, JSON.stringify(hero.aside))
    check('Hero aside stays inside the viewport', hero.aside && hero.aside.x + hero.aside.w <= 1440)
    for (const key of ['title', 'lede', 'rail']) {
      check(`Hero aside does not overlap ${key}`, hero[key] && !intersects(hero.aside, hero[key]))
    }
    check('WebGL canvas spans the viewport', hero.canvas && hero.canvas.w === 1440 && hero.canvas.h === 900)
    check('WebGL canvas is visible', hero.canvasOpacity > 0.9, String(hero.canvasOpacity))

    await page.locator('#decisions').scrollIntoViewIfNeeded()
    await page.waitForTimeout(700)
    check(
      'Decisions expose the default redact state',
      (await page.getAttribute('#decisions', 'data-veil-decision')) === 'redact',
    )
    await page.locator('.decision--allow .decision__trigger').click()
    await page.waitForTimeout(500)
    check(
      'Opening Allow drives the allow state',
      (await page.getAttribute('#decisions', 'data-veil-decision')) === 'allow',
    )
    await page.locator('.decision--block .decision__trigger').click()
    await page.waitForTimeout(500)
    check(
      'Opening Block drives the block state',
      (await page.getAttribute('#decisions', 'data-veil-decision')) === 'block',
    )

    await page.mouse.move(8, 8)
    await page.locator('#signature').scrollIntoViewIfNeeded()
    await page.waitForTimeout(900)
    check(
      'Footer starts with an idle Veil state',
      (await page.getAttribute('#signature', 'data-veil-signature')) === 'idle',
    )
    const mark = await page.locator('.signature__mark').boundingBox()
    await page.mouse.move(mark.x + mark.width * 0.4, mark.y + mark.height * 0.5)
    await page.waitForTimeout(400)
    check(
      'Pointer engagement drives the signature Veil state',
      (await page.getAttribute('#signature', 'data-veil-signature')) === 'active',
    )
    const engaged = await page.evaluate(() => {
      const fill = document.querySelector('.signature__fill')
      const aura = document.querySelector('.signature__aura')
      const footer = document.querySelector('.footer')
      return {
        fillOpacity: Number(getComputedStyle(fill).opacity),
        auraOpacity: Number(getComputedStyle(aura).opacity),
        footerBackground: getComputedStyle(footer).backgroundImage,
      }
    })
    check('Signature lettering reaches full fill on engagement', engaged.fillOpacity > 0.95, String(engaged.fillOpacity))
    check('Signature aura lifts on engagement', engaged.auraOpacity > 0.5, String(engaged.auraOpacity))
    check(
      'Footer background lets the fixed Veil through',
      !engaged.footerBackground.includes('rgb(6, 7, 10)'),
      engaged.footerBackground.slice(0, 80),
    )

    check('No console or page errors during state checks', errors.length === 0, errors.join(' || '))

    await context.close()
  } finally {
    await browser.close()
  }

  console.log(`\n${results.length - failed}/${results.length} state checks passed.`)
  if (failed) process.exit(1)
}

main().catch((error) => {
  console.error('State check crashed:', error)
  process.exit(1)
})
