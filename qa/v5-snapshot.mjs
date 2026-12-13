import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

mkdirSync('audit-build/v5-shots', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const out = { errors: [] }

// Desktop nav with logo
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', (e) => out.errors.push(String(e).slice(0, 160)))
  await page.goto('http://localhost:4173', { waitUntil: 'networkidle' })
  await page.waitForTimeout(1600)
  const box = await page.locator('.nav__mark img').boundingBox()
  const word = await page.locator('.nav__word').boundingBox()
  out.brand = {
    img: box ? { x: box.x, w: box.width, h: box.height, y: box.y } : null,
    word: word ? { x: word.x, w: word.width } : null,
    wordAlign: box && word ? Math.abs(box.y + box.height / 2 - (word.y + word.height / 2)) : null,
  }
  await page.locator('.nav__brand').screenshot({ path: 'audit-build/v5-shots/v5-nav-desktop.png' })
  // hover state on the primary CTA
  await page.mouse.move(0, 0)
  const cta = await page.locator('.button--solid')
  const cb = await cta.boundingBox()
  await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2)
  await page.waitForTimeout(450)
  out.ctaHover = await cta.evaluate((el) => {
    const cs = getComputedStyle(el)
    return { shadow: cs.boxShadow.slice(0, 60), before: getComputedStyle(el, '::before').transform, color: cs.color }
  })
  await page.screenshot({ path: 'audit-build/v5-shots/v5-hero-hover.png' })
  await page.close()
}

// Mobile nav
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await page.goto('http://localhost:4173', { waitUntil: 'networkidle' })
  await page.waitForTimeout(1600)
  const box = await page.locator('.nav__mark img').boundingBox()
  out.mobileBrand = box ? { x: box.x, y: box.y, w: box.width, h: box.height } : null
  const toggle = await page.locator('.nav__toggle')
  await toggle.hover()
  await toggle.click()
  await page.waitForTimeout(600)
  out.mobileMenuOpen = await page.evaluate(() => document.querySelector('.nav-panel')?.classList.contains('is-open'))
  await page.screenshot({ path: 'audit-build/v5-shots/v5-nav-mobile.png' })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  await page.locator('.arch-node__focus').first().hover()
  await page.waitForTimeout(60)
  await page.screenshot({ path: 'audit-build/v5-shots/v5-mobile-arch.png' })
  await page.close()
}
await browser.close()
console.log('SNAP-JSON ' + JSON.stringify(out))
