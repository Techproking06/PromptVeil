import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const results = []
let failed = 0

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
  if (!ok) failed += 1
  const mark = ok ? 'PASS' : 'FAIL'
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const near = (a, b, tolerance = 2) => Math.abs(a - b) <= tolerance

async function settle(page, ms = 900) {
  await page.waitForTimeout(ms)
}

async function openPage(browser, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ...options,
  })
  const page = await context.newPage()
  const errors = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  await page.goto(BASE, { waitUntil: 'networkidle' })
  return { context, page, errors }
}

async function pageOverflow(page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }))
}

async function scrollToTransform(page, ratio) {
  await page.evaluate((value) => {
    const section = document.getElementById('transform')
    const top = section.getBoundingClientRect().top + window.scrollY
    const travel = Math.max(0, section.offsetHeight - window.innerHeight)
    window.scrollTo({ top: top + travel * value, behavior: 'instant' })
  }, ratio)
  await page.waitForTimeout(450)
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  let mainErrors = []

  try {
    const main = await openPage(browser)
    const page = main.page
    mainErrors = main.errors

    await page.waitForSelector('#hero-title')

    // Identity and required content
    const tagline = await page.getAttribute('#hero-title', 'aria-label')
    check('Hero tagline is exact', tagline === 'Let AI Read Your Code, Not Your Credentials.', tagline)
    const heroText = (await page.locator('#hero-title').innerText()).replace(/\s+/g, ' ').trim()
    check(
      'Hero tagline renders in the DOM',
      heroText === 'Let AI Read Your Code, Not Your Credentials.',
      heroText,
    )
    check('Exactly one h1', (await page.locator('h1').count()) === 1)

    const sections = ['top', 'risk', 'transform', 'architecture', 'decisions', 'workflows', 'evidence', 'limitations', 'signature']
    const missing = []
    for (const id of sections) {
      if ((await page.locator(`#${id}`).count()) !== 1) missing.push(id)
    }
    check('All required sections present', missing.length === 0, missing.join(', '))

    const token = (await page.locator('.readout__token code').textContent())?.trim()
    check('Transformation token is exact', token === '[[PV:stripe_test_key_01]]', token)

    const footerLine = (await page.locator('.footer__line').innerText()).replace(/\s+/g, ' ').trim()
    check(
      'Footer credit copy is exact',
      footerLine === 'Designed and built by ADITYA — Aditya Singh Tomar',
      footerLine,
    )
    const edu = (await page.locator('.footer__edu').innerText()).replace(/\s+/g, ' ').trim()
    check('Footer education copy is exact', edu === 'B.Tech Mathematics & Computing, MITS Gwalior.', edu)

    const social = await page.locator('.footer__links a').evaluateAll((links) =>
      links.map((link) => ({
        label: link.querySelector('.footer__link-label')?.textContent,
        href: link.getAttribute('href'),
        target: link.getAttribute('target'),
        rel: link.getAttribute('rel') ?? '',
      })),
    )
    check('Footer has three social links', social.length === 3)
    check(
      'Social links point to the documented profiles',
      social[0]?.href === 'https://github.com/Techproking06' &&
        social[1]?.href === 'https://www.linkedin.com/in/aditya-singh-tomar06' &&
        social[2]?.href === 'https://x.com/Techproking06',
      social.map((item) => item.href).join(' | '),
    )
    check(
      'Social links open safely in a new tab',
      social.every((item) => item.target === '_blank' && item.rel.includes('noopener')),
    )

    // WebGL scene / fallback state
    await page.waitForSelector('.veil-stage.is-live', { timeout: 15000 }).catch(() => {})
    check('WebGL veil scene is live', await page.locator('.veil-stage.is-live').count() === 1)
    check(
      'WebGL canvas has a rendered size',
      await page.locator('.veil-stage__canvas').evaluate((canvas) => canvas.width > 0 && canvas.height > 0),
    )

    // Skip link and primary navigation
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.keyboard.press('Tab')
    await settle(page, 300)
    check('Skip link takes first focus', await page.evaluate(() => document.activeElement?.classList.contains('skip-link')))
    const skipBox = await page.locator('.skip-link').boundingBox()
    check('Skip link becomes visible on focus', Boolean(skipBox && skipBox.y >= 0 && skipBox.y < 120), skipBox ? `y ${skipBox.y.toFixed(0)}` : 'no box')

    const scrollPad = await page.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop))
    await page.locator('.nav__link[href="#transform"]').click()
    await settle(page, 1100)
    const transformTop = await page.evaluate(() => document.getElementById('transform').getBoundingClientRect().top)
    check(
      'Nav anchor lands below the fixed nav',
      Math.abs(transformTop - scrollPad) < 8,
      `${transformTop.toFixed(1)}px vs scroll padding ${scrollPad.toFixed(1)}px`,
    )
    check('Hash reflects nav destination', await page.evaluate(() => location.hash) === '#transform')
    check(
      'Active nav state follows the reader',
      (await page.locator('.nav__link[aria-current="true"]').getAttribute('href')) === '#transform',
    )

    // Scroll-driven transformation
    await scrollToTransform(page, 0.08)
    check(
      'Transform starts at CARRY',
      (await page.locator('#transform').getAttribute('data-active-step')) === '0',
    )
    const keyAtStart = await page.locator('.code-card__key').evaluate((element) => {
      const style = getComputedStyle(element)
      return { opacity: Number(style.opacity), text: element.textContent }
    })
    check('Synthetic credential is visible at start', keyAtStart.opacity > 0.9, keyAtStart.text)

    await scrollToTransform(page, 0.5)
    check(
      'Transform advances to INSPECT',
      (await page.locator('#transform').getAttribute('data-active-step')) === '1',
    )
    check(
      'INSPECT panel is the active readout',
      (await page.locator('.readout__panel.is-active .readout__step').textContent()).includes('Inspect'),
    )

    await scrollToTransform(page, 0.93)
    check(
      'Transform advances to TRANSFORM',
      (await page.locator('#transform').getAttribute('data-active-step')) === '2',
    )
    const tokenState = await page.locator('.code-card__token').evaluate((element) => {
      const style = getComputedStyle(element)
      return { opacity: Number(style.opacity), text: element.textContent, innerText: element.innerText }
    })
    check(
      'Reference token replaces the credential',
      tokenState.opacity > 0.9 &&
        tokenState.innerText.replaceAll('"', '').trim() === '[[PV:stripe_test_key_01]]',
      `${tokenState.innerText} / opacity ${tokenState.opacity}`,
    )
    const keyEnd = await page.locator('.code-card__key').evaluate((element) => Number(getComputedStyle(element).opacity))
    check('Original credential leaves the frame', keyEnd < 0.1, `opacity ${keyEnd}`)
    check(
      'Prompt context is preserved',
      (await page.locator('.code-card__prompt').innerText()).includes('Review this checkout flow.'),
    )
    check(
      'Demo is labelled synthetic',
      (await page.locator('.transform__disclaimer').innerText()).includes('Synthetic front-end concept simulation'),
    )

    // Step controls
    await page.locator('.transform__step-button').nth(1).click()
    await settle(page, 1100)
    check(
      'Step control jumps to INSPECT',
      (await page.locator('#transform').getAttribute('data-active-step')) === '1',
    )
    check(
      'Step control marks aria-current',
      (await page.locator('.transform__step-button[aria-current="step"]').textContent()).includes('Inspect'),
    )

    // Architecture tabs
    await page.locator('#architecture').scrollIntoViewIfNeeded()
    await settle(page, 500)
    await page.locator('#arch-tab-agent').click()
    check('Architecture tab selects Agent Guard', (await page.getAttribute('#arch-tab-agent', 'aria-selected')) === 'true')
    check('Browser Guard panel is hidden', await page.locator('#arch-panel-browser').isHidden())
    const agentPanel = await page.locator('#arch-panel-agent').innerText()
    check(
      'Agent readout states the hard-deny boundary',
      agentPanel.includes('permission.evaluate is the only hard deny') &&
        agentPanel.includes('cannot reject'),
    )
    await page.locator('#arch-tab-agent').press('ArrowLeft')
    check('Arrow keys move between guard tabs', (await page.getAttribute('#arch-tab-browser', 'aria-selected')) === 'true')
    check('Focused tab follows arrow key', await page.evaluate(() => document.activeElement?.id) === 'arch-tab-browser')

    // Decisions
    await page.locator('#decisions').scrollIntoViewIfNeeded()
    await settle(page, 400)
    const redact = page.locator('.decision--redact .decision__trigger')
    const allow = page.locator('.decision--allow .decision__trigger')
    check('Redact decision is open by default', (await redact.getAttribute('aria-expanded')) === 'true')
    await allow.click()
    await settle(page, 600)
    check('Allow decision expands', (await allow.getAttribute('aria-expanded')) === 'true')
    check('Opening one decision closes the previous', (await redact.getAttribute('aria-expanded')) === 'false')
    check('Allow drawer exposes its receipt', (await page.locator('#decision-panel-allow').textContent()).includes('Payload unchanged'))
    await allow.click()
    check('Allow decision collapses again', (await allow.getAttribute('aria-expanded')) === 'false')

    // Evidence methodology
    await page.locator('#evidence').scrollIntoViewIfNeeded()
    await settle(page, 400)
    const method = page.locator('.method__item').first()
    await method.locator('summary').click()
    check('Evidence methodology expands', await method.evaluate((element) => element.hasAttribute('open')))
    check(
      'Methodology states the D14 partial honestly',
      (await method.innerText()).includes('D14') &&
        (await method.innerText()).includes('not extracted or detected'),
    )

    // Signature interaction
    await page.locator('#signature').scrollIntoViewIfNeeded()
    await settle(page, 600)
    const mark = page.locator('.signature__mark')
    const markBox = await mark.boundingBox()
    check('Signature mark is visible', Boolean(markBox && markBox.width > 100 && markBox.height > 40))

    await mark.focus()
    await settle(page, 350)
    check('Keyboard focus reveals the signature tooltip', await page.locator('.signature__tip.is-visible').count() === 1)
    const tipBox = await page.locator('.signature__tip').boundingBox()
    check(
      'Tooltip stays inside the viewport',
      Boolean(
        tipBox &&
          tipBox.x >= 0 &&
          tipBox.y >= 0 &&
          tipBox.x + tipBox.width <= 1440 &&
          tipBox.y + tipBox.height <= 900,
      ),
      tipBox ? `x ${tipBox.x.toFixed(0)} y ${tipBox.y.toFixed(0)} w ${tipBox.width.toFixed(0)} h ${tipBox.height.toFixed(0)}` : 'no box',
    )

    await page.mouse.move(markBox.x + markBox.width * 0.36, markBox.y + markBox.height * 0.45)
    await settle(page, 250)
    const mx = await mark.evaluate((element) => element.style.getPropertyValue('--mx'))
    check('Pointer movement drives the signature highlight', mx !== '', mx)
    check('Pointer hover keeps the tooltip visible', await page.locator('.signature__tip.is-visible').count() === 1)

    await page.mouse.click(markBox.x + markBox.width * 0.5, markBox.y + markBox.height * 0.5)
    await page.waitForTimeout(120)
    check('Click spawns a signature ripple', (await page.locator('.signature__ripple').count()) > 0)

    await page.mouse.move(8, 8)
    await page.keyboard.press('Tab')
    await settle(page, 300)
    check('Blur and pointer leave dismiss the tooltip', await page.locator('.signature__tip.is-visible').count() === 0)

    await mark.focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(120)
    check('Keyboard activation spawns a ripple', (await page.locator('.signature__ripple').count()) > 0)

    // Layout integrity at the primary breakpoints
    const viewports = [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 360, height: 640 },
    ]
    for (const viewport of viewports) {
      await page.setViewportSize(viewport)
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.waitForTimeout(250)
      const overflow = await pageOverflow(page)
      check(
        `No horizontal overflow at ${viewport.width}×${viewport.height}`,
        overflow.scrollWidth <= overflow.innerWidth + 1,
        `${overflow.scrollWidth}px / ${overflow.innerWidth}px`,
      )
    }

    check(
      'Hero remains legible at 360px',
      await page.locator('#hero-title').evaluate((element) => {
        const style = getComputedStyle(element)
        return Number.parseFloat(style.fontSize) >= 40 && element.getBoundingClientRect().width <= window.innerWidth
      }),
    )

    check('No console or page errors on the main pass', mainErrors.length === 0, mainErrors.join(' || '))
    await main.context.close()

    // Mobile navigation
    const mobile = await openPage(browser, {
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    })
    const mobilePage = mobile.page
    await mobilePage.waitForSelector('.nav__toggle')
    check('Mobile menu trigger is visible', await mobilePage.locator('.nav__toggle').isVisible())
    await mobilePage.locator('.nav__toggle').click()
    await settle(mobilePage, 200)
    check('Mobile index opens', (await mobilePage.getAttribute('.nav-panel', 'aria-hidden')) === 'false')
    check('Mobile index takes focus', await mobilePage.evaluate(() => document.activeElement?.classList.contains('nav-panel__close')))
    check('Mobile index locks body scroll', await mobilePage.evaluate(() => document.body.style.overflow) === 'hidden')
    await mobilePage.keyboard.press('Escape')
    await settle(mobilePage, 150)
    check('Escape closes the mobile index', (await mobilePage.getAttribute('.nav-panel', 'aria-hidden')) === 'true')
    check('Escape restores focus to the trigger', await mobilePage.evaluate(() => document.activeElement?.classList.contains('nav__toggle')))

    await mobilePage.locator('.nav__toggle').click()
    await settle(mobilePage, 150)
    await mobilePage.locator('.nav-panel__links a[href="#risk"]').click()
    await settle(mobilePage, 1100)
    check('Mobile index link closes the panel', (await mobilePage.getAttribute('.nav-panel', 'aria-hidden')) === 'true')
    check('Mobile index link navigates', await mobilePage.evaluate(() => location.hash) === '#risk')
    const riskTop = await mobilePage.evaluate(() => document.getElementById('risk').getBoundingClientRect().top)
    const mobileScrollPad = await mobilePage.evaluate(() =>
      Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
    )
    check(
      'Mobile index destination is aligned',
      Math.abs(riskTop - mobileScrollPad) < 8,
      `${riskTop.toFixed(1)}px vs scroll padding ${mobileScrollPad.toFixed(1)}px`,
    )
    check('Mobile destination restores scrolling', await mobilePage.evaluate(() => document.body.style.overflow) === '')

    // Touch signature behavior
    await mobilePage.locator('#signature').scrollIntoViewIfNeeded()
    await settle(mobilePage, 500)
    const mobileMark = await mobilePage.locator('.signature__mark').boundingBox()
    await mobilePage.touchscreen.tap(mobileMark.x + mobileMark.width / 2, mobileMark.y + mobileMark.height / 2)
    await mobilePage.waitForTimeout(250)
    check('Tap reveals the signature tooltip', await mobilePage.locator('.signature__tip.is-visible').count() === 1)
    check('Tap spawns a ripple', (await mobilePage.locator('.signature__ripple').count()) > 0)
    await mobilePage.waitForTimeout(1900)
    check('Touch tooltip dismisses on its timer', await mobilePage.locator('.signature__tip.is-visible').count() === 0)

    const mobileOverflow = await pageOverflow(mobilePage)
    check(
      'No horizontal overflow after mobile interactions',
      mobileOverflow.scrollWidth <= mobileOverflow.innerWidth + 1,
      `${mobileOverflow.scrollWidth}px / ${mobileOverflow.innerWidth}px`,
    )
    check('No console or page errors on mobile', mobile.errors.length === 0, mobile.errors.join(' || '))
    await mobile.context.close()

    // Reduced motion
    const reduced = await openPage(browser, { reducedMotion: 'reduce' })
    const reducedPage = reduced.page
    await reducedPage.waitForSelector('.veil-stage.is-fallback')
    check('Reduced motion uses the CSS veil fallback', await reducedPage.locator('.veil-stage.is-fallback').count() === 1)
    check('Reduced motion has no live canvas', await reducedPage.locator('.veil-stage.is-live').count() === 0)
    check('Reveals are not gated by animation', await reducedPage.evaluate(() => !document.documentElement.classList.contains('reveal-ready')))
    const reducedTransform = await reducedPage.evaluate(() => {
      const section = document.getElementById('transform')
      const sticky = document.querySelector('.transform__sticky')
      const panels = Array.from(document.querySelectorAll('.readout__panel'))
      return {
        height: getComputedStyle(section).height,
        position: getComputedStyle(sticky).position,
        panelOpacity: panels.map((panel) => Number(getComputedStyle(panel).opacity)),
        tokenOpacity: Number(getComputedStyle(document.querySelector('.code-card__token')).opacity),
        keyDisplay: getComputedStyle(document.querySelector('.code-card__key')).display,
        stepsHidden: document.querySelector('.transform__steps').offsetParent === null,
      }
    })
    check('Reduced motion removes the tall scroll pin', Number.parseFloat(reducedTransform.height) < 2000, reducedTransform.height)
    check('Reduced motion makes the stage static', reducedTransform.position === 'static')
    check('Reduced motion reveals all three steps', reducedTransform.panelOpacity.every((value) => value > 0.99))
    check('Reduced motion shows the replacement token', reducedTransform.tokenOpacity > 0.99 && reducedTransform.keyDisplay === 'none')
    check('Reduced motion removes scrub controls', reducedTransform.stepsHidden)
    check(
      'Reduced motion does not gate content behind reveals',
      (await reducedPage.locator('.decision.is-open').count()) === 1,
    )
    const reducedMark = await reducedPage.locator('.signature__mark').boundingBox()
    await reducedPage.mouse.click(reducedMark.x + reducedMark.width / 2, reducedMark.y + reducedMark.height / 2)
    await reducedPage.waitForTimeout(150)
    check('Reduced motion suppresses ripples', (await reducedPage.locator('.signature__ripple').count()) === 0)
    check('No console or page errors under reduced motion', reduced.errors.length === 0, reduced.errors.join(' || '))
    await reduced.context.close()
  } finally {
    await browser.close()
  }

  console.log(`\n${results.length - failed}/${results.length} checks passed.`)
  if (failed) {
    console.log(`${failed} check(s) failed.`)
    process.exit(1)
  }
}

main().catch((error) => {
  console.error('QA run crashed:', error)
  process.exit(1)
})
