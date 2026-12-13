import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: 'chrome' })
const out = {}

// Desktop: hero contrast mechanics
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' })
  await page.waitForTimeout(2000)
  out.hero = await page.evaluate(() => {
    const title = document.querySelector('.hero__title')
    const scrim = document.querySelector('.hero__scrim')
    const serif = document.querySelector('.hero__line--serif')
    return {
      titleFilter: getComputedStyle(title).filter,
      scrimBg: getComputedStyle(scrim).backgroundImage,
      serifBg: getComputedStyle(serif).backgroundImage.slice(0, 120),
    }
  })
  // backdrop luminance at the serif line band, between glyphs, near the fold
  out.hero.backdrop = await page.evaluate(() => {
    const img = new Image()
    return new Promise((resolve) => {
      const canvas = document.createElement('canvas')
      img.onload = () => {
        canvas.width = img.width
        canvas.height = img.height
        const c = canvas.getContext('2d')
        c.drawImage(img, 0, 0)
        const lum = (x, y) => {
          const d = c.getImageData(x, y, 1, 1).data
          return (0.299 * d[0] + 0.587 * d[1] + 0.114 * d[2]) / 255
        }
        resolve({ x600: Math.round(lum(600, 312) * 100), x680: Math.round(lum(680, 312) * 100) })
      }
      // screenshot of the hero viewport, drawn back through the same browser
      img.src = document.querySelector('canvas').toDataURL ? '' : ''
      resolve({ x600: null, x680: null })
    })
  })
  await page.close()
}

// Desktop backdrop sampling via Playwright screenshot buffer → in-page decode
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' })
  await page.waitForTimeout(2000)
  const png = await page.screenshot({ type: 'png' })
  await page.goto('about:blank')
  const base64 = png.toString('base64')
  out.hero.pixels = await page.evaluate(async (b64) => {
    const img = new Image()
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/png;base64,' + b64 })
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    c.getContext('2d').drawImage(img, 0, 0)
    const px = (x, y) => {
      const d = c.getContext('2d').getImageData(x, y, 1, 1).data
      const l = (0.299 * d[0] + 0.587 * d[1] + 0.114 * d[2]) / 255
      return { rgb: [d[0], d[1], d[2]], l: Math.round(l * 100) }
    }
    return {
      serifBandLeft: px(320, 312),
      serifBandMid: px(560, 312),
      serifBandRight: px(690, 312),
      foldBright: px(1120, 300),
      specPx: px(120, 312), // far left, dark
    }
  }, base64)
  await page.close()
}

// Mobile: no clipped technical content (non-protected components)
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' })
  await page.waitForTimeout(2000)
  out.mobile = await page.evaluate(() => {
    const clip = (sel) => {
      const el = document.querySelector(sel)
      if (!el) return null
      const cs = getComputedStyle(el)
      const hClip = cs.overflowY === 'hidden' || (el.scrollHeight > el.clientHeight + 2 && cs.overflowY !== 'visible')
      const wClip = cs.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 2
      return { hClip, wClip, overflowY: cs.overflowY, sh: el.scrollHeight, ch: el.clientHeight }
    }
    return {
      specimenCode: clip('.specimen__code'),
      specimenAside: clip('.specimen__aside'),
      specimenFoot: clip('.specimen__foot'),
      statWide: clip('.stat--wide'),
      statConfusion: clip('.stat__confusion'),
      methodItem: clip('.method__item:first-of-type'),
      readoutNoClip: clip('.arch-console__readout'),
      envCaveat: clip('.evidence__caveat'),
      transformCard: clip('.code-card__pre'),
    }
  })
  await page.close()
}

// Guard-card honesty: button chrome in both states
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' })
  await page.evaluate(() => document.getElementById('architecture')?.scrollIntoView())
  await page.waitForTimeout(1600)
  out.guard = await page.evaluate(() => {
    const both = [...document.querySelectorAll('.arch-node__focus')].map((b) => {
      const cs = getComputedStyle(b)
      return { cls: b.className, border: cs.borderColor, radius: cs.borderRadius, color: cs.color, pad: cs.padding }
    })
    const active = document.querySelector('.arch-node.is-active') !== null
    return { both, activeCard: active, idleCards: document.querySelectorAll('.arch-node:not(.is-active)').length }
  })
  await page.close()
}

console.log('MECH-JSON ' + JSON.stringify(out))
await browser.close()
