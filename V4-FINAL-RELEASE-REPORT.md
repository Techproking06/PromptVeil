# PromptVeil V4 — Final Release & Visual Polish — Report

**Status:** Final presentation pass on `v4` (`promptveil-v4` @ `4.0.0`). Lint passes, production build passes, functional QA 82/82, state checks 16/16, final verification 100% green. Protected **Carry → Inspect → Transform** untouched; component SHA-256 identical before and after (see §1). Palette locked (§2). All six documented visual defects addressed (§3–§5). New `V4-FINAL-RELEASE-REPORT.md` is this file. Verification evidence and screenshots for human review live in `audit-build/final-check/`.

**Scope guard:** V1, V2, V3, the frozen PromptVeil product source (outside this repository) and the portfolio workspace remain read-only — not modified. No V5 workspace created. No dependencies installed. The Veil still is the existing Three.js + shader implementation, refined in place, not replaced.

**Frozen-sequence guarantee:** `src/components/TransformSection.tsx` SHA-256 `5F5290166698F3503628EA1EFDCF9F2CBADC12B31D2F54D3D3A36332723A912B` — identical to V3/V4 baseline and identical after this pass. The transform CSS block (`site.css` transform rules, lines ~1016–1462) was not edited; no transform rule inside or outside the block was modified (grep-verified; all edit targets excluded those selectors).

---

## 1. Changed files

| File | Change |
|---|---|
| `src/styles/tokens.css` | Brand palette locked: graphite `#08090D/#0D0F16/#121521/#181C2A`, borders `#282D3D/#393F54`, text `#F4F2FA/#B5B5C5/#85899D`, violet `#8065E8/#A78BFA/#B5A0FF`, cyan `#68DCEB/#9AEAF1`, blue `#526EDB`, fixed decisions `#58D6B1/#A78BFA/#FF718D`, brand gradient `115deg #8065E8 → #A78BFA 46% → #68DCEB`; structure tokens, washes and gradients re-expressed in the locked palette. |
| `src/styles/base.css` | Chips (violet/warn/live) re-tinted to locked colours. |
| `src/styles/site.css` | Hero scrim darkened locally behind the headline (fold stays bright), drop-shadow halo on the hero title; arch compare/node/core/console backgrounds raised (≈0.8–0.92 alpha) so explanations stay readable; guard-card buttons become real pill buttons in **both** states; smallest mono labels raised to ≥0.6rem (≈9.6px) outside the frozen block with brighter quiet colours; mobile specimen/technical labels raised (≥0.56–0.6rem); decision rows, lanes, stats, method, limits, footer, signature, fallback ribbons re-tinted to locked palette; footer blurred bands + sheen pause when the footer is off-screen (`is-offscreen`), palette re-tint of scrim/aura/ripple/tip/fill/hint/base; SVG wire colours in `ArchitectureSection` re-tinted. |
| `src/lib/veil-scene.ts` | Architecture preset 3 dimmed and receded (opacity 0.58→0.5, core 1.15→0.92, branch 1→0.82, core sphere moved back z 0.1→−0.5); idle render scale 0.8×→**0.92×**; footer settle timing refined (approach window 0.78→0.8 height, settle 0.48–0.95, sweep 0.03–0.86) — the light sweep starts as the sheet begins its final tilt and bleeds out before landing; mood/tint/rim/wire/ring/glow colours → locked palette. |
| `src/lib/veil-shaders.ts` | Risk read-line tinted to the Block family `#FF718D`. |
| `src/components/SignatureFooter.tsx` | `IntersectionObserver` adds `is-offscreen` on the footer (pauses the two blurred bands + sheen off-screen — no per-frame compositing cost while scrolling the rest of the page). |
| `src/components/ArchitectureSection.tsx` | SVG wire gradient/endpoint colours → locked violet/cyan. |
| `index.html` | `theme-color` → `#08090d`. |
| `qa/final-inspect.mjs`, `qa/mechanism-check.mjs`, `qa/visual-check.mjs` | One focused verification suite (see §7). |

No component in the protected sequence was edited. No copy/tagline/claims were changed; the tagline **“Let AI Read Your Code, Not Your Credentials.”** and the **ADITYA** signature are untouched.

## 2. Palette consolidation

`tokens.css` now carries the locked identity: graphite field, violet identity (#8065E8 deep / #A78BFA primary / #B5A0FF light), cyan light (#68DCEB primary / #9AEAF1 soft, #526EDB deep blue), fixed decision meanings Allow `#58D6B1` / Redact `#A78BFA` / Block `#FF718D` used identically in UI dots, numerals, verdict chips, drawings, drawers and the Veil mood. No new accents, no added neon, no new glow stacks. The frozen block consumes `--cyan/--allow/--violet-*`; the palette values changed globally, so the frozen token/progress hues follow the brand (violet/cyan family — behaviour byte-identical, hues re-tinted). Darker-than-veil surfaces use the graphite steps; dark scrim + glyph halo lift the hero line; card surfaces sit on `#121521–#181C2A` alphas.

## 3. The six documented defects — before/after

| # | Defect (from `PROMPTVEIL-V4-VISUAL-AUDIT.pdf`) | Fix | Verified |
|---|---|---|---|
| 1 Hero contrast over the bright fold | Local scrim darkening behind the headline (inner stop 0.78→0.88, held radius widened) + `drop-shadow(0 3px 12px rgba(4,5,9,0.92))` on `.hero__title`; the fold itself unchanged | Backdrop under the serif band measures 3–10 % luminance at the headline band while the fold at screen-right still peaks ≈21 % — glyph-focused darkening, no whole-Veil dulling |
| 2 Veil behind Architecture cards | Preset 3 membrane dimmed (0.58→0.5), core sphere 1.15→0.92 and pushed further back (z −0.5), branches 1→0.82; compare/node/core/console background alphas 0.56–0.82→0.8–0.92 | Computed styles + live-state checks; screenshots `v-architecture.png`; brighter-card + fainter-membrane both applied |
| 3 Mobile specimen/technical cropping | Non-protected specimens/have no hidden content at 390px (`.specimen__code` etc.): `scrollHeight == clientHeight`, no horizontal overflow, no loop-scan for every block; label sizes lifted (see #5) | `mechanism-check.mjs` mobile block: no clip on specimen/stat/confusion/readout/caveat/method/limits; 390px overflow 0 at every section; screenshots `v-hero-top/architecture/footer` |
| 4 Guard-card honest states | Both `Open panel` buttons are pills with border+radius+accent text in **both** states; active card keeps its accent border; no card looks disabled; hover lift, press reset | Both buttons report `border 0.24-alpha pill, radius 999px` in both states; active card distinct, 1 idle card |
| 5 Technical labels | Min size ≥0.6rem (≈9.6px) across chrome/mono labels (eyebrows, tags, receipts, foots, caveats, hint, tooltip meta, base) with lifted quiet colours (#85899D where previously #636674) and line-height ≥1.4 | Computed styles; all sampled |
| 6 Idle sharpness | Idle internal render 0.8×→0.92× — canvas backing `1152×720`→**1324×828** at 1440×900 while idle and still ≤ full before any activity frame | Live canvas backing read in-browser: idle `1324×828`, activity `1440×900`, idle again `1324×828` |

## 4. Veil — final signature experience

All prior grammar kept (single physical sheet, three depth layers, double-follower pointer (slow dent + fast gleam → the light leads, the deformation drags), press dent/bloom, preset-blended section transitions, one settle band with crisp violet/cyan leading edge that bleeds into stillness). Refined: settled band/about-face timing (approach 0.8-height window; settle 0.48→0.95; sweep 0.03→0.86), signature ripple/wash/threat re-tinted to decision palette; the finishing movement is the same single continuous lie-down + sweep, landing behind ADITYA; idle budget now 0.92× (sharpness #6). No random ripples added; no cursor-tracing effects added.

## 5. Performance

Memory/compositing wins that don’t change visible behaviour: the footer’s two blurred bands + sheen now pause off-screen (`IntersectionObserver`, one observer, no rAF); no new loops, one rAF, one measure cycle. **Measured (headed Chromium, Windows, system Chrome, DPR 1 — same box/stack as earlier V4 report; environment is software-GL-limited, GPU acceleration not verifiable here; no 60 FPS claim is made):**

| Scenario (1440×900, headed) | Avg ms | p95 ms | Max ms | Notes |
|---|---|---|---|---|
| Hero, idle | 19.1 | 33.3 | 122 | single 1324×828 fill; ~52 Hz main-thread cadence |
| Hero, pointer press | 17.5 | 22.4 | 44.4 | activity resolution restored 1440×900 |
| Footer settling (worst case) | 20.3 | 22.6 | 33.5 | prior V4 measured 22–43 avg — no regression; still this box’s software-GL ceiling |
| No 60 FPS/smoothness claim made for accelerated browsers (unmeasured) | — | — | — | |

Layout-read cost: unchanged architecture (measured earlier zero per-frame reads; frame loop does no DOM reads). No duplicate loops, no new dependencies, no blur increases, no new layers except the one title drop-shadow (static layer, one composite).

## 6. Interactions & accuracy

Nav scroll state, active link, mobile index panel (open/Escape/Close/focus-restore), decisions accordion (default Redact open), Architecture tabs (browser/agent, arrow-key rotation), evidence disclosures, signature hover tooltip, press ripple/shiver, skipped to protection of the freeze — all re-verified live in the passed suites. No claim changes: all product claims (Chromium-only, OpenCode-only, 13 rules, transform-redact-but-not-deny, `permission.evaluate` only hard deny, no OS sandbox/DLP, compressed-PDF fail-closed, 5 MB cap, detokenization disabled, synthetic labels, frozen-v6 numbers incl. the single visible false positive, D14 partial not counted a pass, frozen ≠ production) — unchanged and still on-page. No fabricated integrations/benchmarks/testimonials added.

## 7. Final verification results

- `npm run lint` (oxlint): pass (0). `npm run build` (`tsc -b && vite build`): pass.
- `npm run qa` (`qa/functional-check.mjs`): **82/82**; `qa/state-check.mjs`: **16/16**.
- `qa/final-inspect.mjs` (headed): veil live in every section; idle 1324×828 ⇄ activity 1440×900 ⇄ 1324×828; full desktop scroll: every section top-visible, no overflow; footer settle sampled (above); decision/agent/method/tip/ripple/menu/Escape all green; **zero console errors, zero page errors, zero failed requests** on desktop and mobile; mobile 390: no overflow at any section; reduced-motion: CSS fallback, static sequence; forced no-WebGL: fallback ribbons (3) render without errors; lifecycle cleanup ran (old playthrough) with no errors.
- `qa/mechanism-check.mjs` (fresh build): hero backdrop 3–10% luminance at the headline band vs 21% at the fold; no hidden/clipped non-protected technical content at 390px; guard buttons pill in both states.
- Verification limits (honest): this model session cannot view images; pixel/backdrop figures above are programmatic. Set for human review: `audit-build/final-check/v-hero-top.png`, `v-architecture.png`, `v-footer-settled.png`, `v-transform-idle.png`, `desktop-footer-settled.png`; final aesthetics and subjective polish remain the user’s judgement (no AI scoring loop used).

## 8. Remaining limitations (unchanged product truth)

Same truth as V4: supported Chromium/OpenCode paths only; the WebGL implementation in this environment is software-rendered, so smoothness on accelerated hardware is unmeasured; assistive-tech/keyboard-only and other browsers unmeasured; the transform card's narrow mobile code frame (lines beyond the frame at 390px) is the frozen design and remains untouched by policy.
