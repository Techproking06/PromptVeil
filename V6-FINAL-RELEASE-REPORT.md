# PromptVeil V6 — Final Release Report

Scope: the V6 website at the local `v6` workspace. V5 and V1–V4 remain read-only references. No new dependencies, no new workspace, no redesign of unrelated sections. `TransformSection.tsx` and its protected stylesheet block were not modified; all existing interactions, animations, scroll behaviour, responsiveness and reduced-motion support are preserved.

This report covers both release passes: the logo/favicon/copy pass and the subsequent corrections, theme toggle and metadata pass.

## Protected file

| File | Expected SHA-256 | Actual (verified before and after) | Match |
|---|---|---|---|
| `src/components/TransformSection.tsx` | `5F5290166698F3503628EA1EFDCF9F2CBADC12B31D2F54D3D3A36332723A912B` | `5F5290166698F3503628EA1EFDCF9F2CBADC12B31D2F54D3D3A36332723A912B` | identical |

## Pass 1 — Logo, favicon, copy (shipped previously)

- `public/pv-logo.png` kept exactly; navbar renders it 28×28 inside a 44×44 near-white tile (`#f4f2fa`, 7 px padding, 1 px border, 8px radius), no glow/shadow/filter/animation, identical in normal/hover/focus/scrolled states.
- `public/favicon.svg` is the high-contrast vector adaptation: near-white tile, charcoal `#131313` diamond, violet `#6727cb` kite, recognisable at 16 and 32 px; the single `<link rel="icon" href="/favicon.svg">` remains the only favicon reference (none were stale).
- Copy tables from the original brief applied exactly; hero identifier `PROMPTVEIL / v6` (lowercase `v6`), nav `V4` chip removed, evaluation-table-heading variant had no separate occurrence.

## Pass 2 — Final corrections, theme toggle, metadata

### 1. Content inconsistencies fixed (`src/components/*`)
- "Two edges" terminology aligned with **Two integrations**:
  - Architecture compare-cell label `Two edges` → `Two integrations`.
  - "The guards differ only at the edge" → "The guards differ only at their integration points".
  - "The same decision grammar at each edge" → "…at each integration".
  - Per-guard labels (`Edge A / extension`, `Edge B / plugin`, console tabs) kept — they name individual integration paths, not "two edges" as a pair.
- PDF wording corrected in both places (no more fail-closed/not-detected ambiguity):
  - Evidence methodology D14: "PDF is inspected as raw bytes only; text inside compressed PDF streams is not extracted or detected." (D14 still recorded as the one documented partial, not counted as a pass).
  - Limitations Reading cluster: "PDF is inspected as raw bytes only; text inside compressed PDF streams is not extracted or detected."
  - QA's "Methodology states the D14 partial honestly" check updated to pin the corrected wording (same assertion intent).
- No other technical contradictions found; frozen v6 figures, disclosures, disclaimers, creator details and social links untouched.

### 2. Theme toggle (one button, no dependency)
- `index.html`: tiny inline script in `<head>` seeds `data-theme="light"` from `localStorage` before first paint → no wrong-theme flash; `meta[name="theme-color"]` follows the theme.
- `Nav.tsx`: single `.nav__theme` button in the top-right of the navbar (before the mobile menu toggle) with a moon (dark) / sun (light) icon, `aria-label` describing the action ("Switch to light theme" / "Switch to dark theme"), working by click and keyboard (Enter/Space/focus-visible), on desktop and mobile. Persists via `localStorage` key `pv-theme`; dark is the default when no preference exists.
- `tokens.css`: `html[data-theme='light']` palette block — warm paper field (`--bg-0 #f4f3ef`), ink type (`--paper #191a21`), deepened violet/teal/decision accents, translucent-white lines/surfaces, `color-scheme: light`.
- `site.css`: theme-button styles plus a clearly-marked light override section at the end giving the hardcoded graphite surfaces light analogues (veil stage/scrim, nav scrolled, mobile panel, hero scrim, headline gradients, specimen/code card, arch nodes/core/console, decision washes, lanes, stat cards, footer, signature tooltip/outline/fill, button shadows). Veil WebGL art, gradients, layout, type and motion untouched; `prefers-reduced-motion` still collapses everything (verified by toggle under reduced motion).
- Logo container stays near-white `#f4f2fa` in light mode (explicit override) and keeps full contrast.

### 3. Project metadata
- `package.json`: `name` → `promptveil-v6`, `version` → `6.0.0`.
- `package-lock.json`: top-level and root-package name/version updated to match (no dependency changes, no regeneration).
- V6 file headers: `site.css`, `tokens.css` and `veil-shaders.ts` header comments updated from "V4" to "V6" (genuinely version-identifying metadata; `base.css` carries its own "V2 — base reset" line, left as historical).
- `npm run dev` now prints `promptveil-v6@6.0.0 dev`. Workspace/repo/files not renamed.

## Verification (all actually run, against the rebuilt `dist`)

- `npm run build` (tsc + vite): clean. `npm run lint` (oxlint): clean. `npm run qa`: 82/82 (including the updated D14 wording check).
- `TransformSection.tsx` SHA-256 unchanged.
- Playwright (Chromium) theme battery:
  - Default dark (no `data-theme` attribute, body `rgb(8, 9, 13)`), moon icon shown, aria-label "Switch to light theme".
  - Click → `data-theme="light"` + `localStorage pv-theme=light`, sun icon, body `rgb(244, 243, 239)` (#f4f3ef), logo tile still `rgb(244, 242, 250)`, no filter/opacity, hero title ink `rgb(25, 26, 33)`, serif/`em` gradient text now dark-violet-ink graded.
  - Reload restores light from storage with the attribute already set at `domcontentloaded` (no flash path); removing the preference returns to dark.
  - Keyboard: button focusable, Enter toggles. Visible at 1440 and 390; works at 390.
  - Works under `prefers-reduced-motion: reduce`.
  - Light surfaces sampled: lane `rgba(246,245,241,.86)`, stat `rgba(246,245,241,.88)`, arch-core `rgba(246,245,241,.9)`, text `rgb(38,38,46)`.
- Copy/text probes on rendered page (textContent): D14 wording, "recorded as a partial, not counted as a pass", "differ only at their integration points", "at each integration", frozen v6 figures (43/44 · 29 · 12/12 · 0.985/1.000 · TP 64/FP 1/FN 0 · 1/48), 5 MB cap, detokenization disabled, seven hooks, `permission.evaluate` hard-deny, optional CDP backstop, exact tagline, `PROMPTVEIL / v6` hero, no `fail-closed`, no `Two edges`, no `promptveil-v4` in source or bundle.
- Screenshots: `audit-build/v6-light-hero.png`, `v6-light-architecture.png`, `v6-light-footer.png`, `v6-light-scrolled.png`, `v6-theme-btn-mobile.png` (plus the existing pass-1 nav captures).

## Pass 3 — Light theme visual refinement

### Theme-switch button
- Replaced the previous icon geometry with a clean, precisely dimensioned pair: the sun uses a 20-viewBox circle `r=3.2` with eight rays of identical 2.2-unit length at exact 45° positions; the moon is a symmetric crescent (`M10 3.6a4.5 4.5 …`) matched to the same visual height. Both render at a fixed 18×18, stroke 1.5, `currentColor`, round caps (inline SVG, no dependency).
- Button container refined: 36×36, 1 px border (`var(--line)`), slight 2 px radius, `:hover` border lift, `:active` 1 px press (no glow, no animation), `:focus-visible` teal border, ink colour in both themes (paper in dark, `#191a21` in light). Aria label, keyboard operation and `localStorage` persistence unchanged. Pixel-verified: icon 18×18, centred (cx 0), visible/works at 1440 and 390.

### Light surface refinements (`site.css`, appended overrides only — dark rules untouched)
- Architecture diagram ink: wiring paths and connector dots get violet (`rgba(109,79,216,…)`/`#6d4fd8`) and teal (`rgba(13,143,161,…)`/`#0d8fa1`) light-tuned strokes; core ring and core mark borders deepened.
- Decision/verdict accents: Allow/Redact/Block verdict chips, hero state-dot glows and decision toggle focus borders tuned to the deeper light palette.
- Transformation editor surfaces: code target wash, scan line (blend switched from `screen` to `normal` with deeper teal stops), token chip and dot grids re-inked; specimen and code-card surfaces nudged to a warm editor tone (`#e5e3dd` family) so they read as distinct surfaces against the paper.
- Signature membrane: veil bands move from `screen` to a normal ink-wash (violet/teal tints) so the ADITYA reveal reads on paper; tooltip, outlines and engaged states already light.
- Grain: light mode gets its own fine film grain — `multiply`, opacity 0.5, 140 px `feTurbulence` tile, static (no animation; reduced-motion verified), no pointer interaction.
- Veil membrane in light: the WebGL canvas keeps its full art and motion but is dialled to `opacity: 0.45` so it reads as a soft tint over the warm paper instead of a dark glass slab.

### Verification (run on the rebuilt `dist`)
- Dark mode unchanged: body `rgb(8, 9, 13)`, grain `soft-light`/`0.13`, icon paper-ink moon.
- Light: body `#f4f3ef`; every key surface sampled warm-light (lane/stat/core/console/tip/specimen); no leftover graphite surfaces (scan flagged only 5×5 accent dots — the intentional block-red/live/violet identity marks); canvas 0.45; wires/verdicts/token/scan/chips at the tuned inks; logo tile `#f4f2fa` in both themes; icon ink `#191a21` in light.
- Interactions: click and keyboard toggle, persistence, 390 px layout, reduced-motion all pass; grain static under reduced motion.
- `npm run build` clean, `npm run lint` clean, `npm run qa` 82/82, `TransformSection.tsx` SHA-256 unchanged.
- Screenshots: `audit-build/v6-refine-light-{hero,risk,transform,arch,decisions,evidence,limits,signature,mobile}.png`, `v6-refine-theme-btn-light.png`, `v6-refine-dark-hero.png`.

## Pass 4 — Light-theme gradient text & Veil fix

### Root cause (gradient blocks)
The previous light overrides set the gradient with the `background:` **shorthand**, which resets `background-clip` to `border-box`, painting the whole box as a solid gradient slab over `color: transparent` → the words appeared as rectangles in light mode. The dark rules declare `-webkit-background-clip: text / background-clip: text` after their shorthand, so dark mode was correct.

### Changes (all in `site.css`, light-only, `html[data-theme='light']` selectors)
- `.hero__line--serif` and `.section h2 em` light overrides changed from `background:` to `background-image:` — one central fix covering all six locations (hero serif line, Risk, Three Decisions, In Practice, Evidence, Boundaries), keeping `background-clip: text` from the base rules and `color: transparent`.
- Veil visibility: canvas raised `0.45 → 0.58`; `.hero__scrim` wash softened (0.8/0.36 → 0.55/0.2) and the fixed `.veil-scrim` edge washes reduced (0.82/0.4/0.34/0.74 → 0.52/0.2/0.18/0.5) so the violet/indigo/teal sheet keeps its definition on paper while staying translucent. Dark veil, shaders and animation untouched.

### Verified in Chromium (run against the rebuilt `dist`, both widths)
- Light: hero serif and all five section `em`s resolve `background-clip: text` **and** `-webkit-background-clip: text`, `-webkit-text-fill-color: rgba(0, 0, 0, 0)` (transparent), gradient `linear-gradient(98/100deg, rgb(27,28,36) 0%, #6d4fd8 …)` (navy→indigo→teal ink), text renders through the glyphs (no box possible with clip:text + transparent fill), wrapping/typography untouched; canvas settled at `0.58`.
- Dark: serif keeps the approved paper gradient with clip `text`; canvas returns to `1`; toggle/persistence/mobile/reduced-motion re-passed.
- `npm run lint` clean, `npm run qa` 82/82, `TransformSection.tsx` SHA-256 `5F5290…12B` unchanged (protected file untouched; edits were additions inside the existing light override block).
- Screenshots: `audit-build/v6-fix-light-hero.png`, `audit-build/v6-fix-light-mobile.png`.

## Remaining limitations (unchanged by this pass)

The protected transformation section and its CSS were intentionally not touched; the veil canvas renders its own graphite art identically in both themes (it is layered over a light surface in light mode, by design); the favicon remains a vector adaptation of the monogram; frozen-v6 evidence remains frozen-v6 evidence, and the demo remains a synthetic front-end simulation.
