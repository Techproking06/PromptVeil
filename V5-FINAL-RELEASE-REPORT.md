# PromptVeil V5 — Final Release Report

Scope: the V5 copy at the local `v5` workspace. V4 and the product source were not touched. No new dependencies added. `TransformSection.tsx` and the protected transformation stylesheet block (site.css, the `Transformation — sticky scroll sequence` section) were not modified.

## Protected file

| File | Expected SHA-256 | Actual SHA-256 | Match |
|---|---|---|---|
| `src/components/TransformSection.tsx` | `5F5290166698F3503628EA1EFDCF9F2CBADC12B31D2F54D3D3A36332723A912B` | `5F5290166698F3503628EA1EFDCF9F2CBADC12B31D2F54D3D3A36332723A912B` | identical |

Verified before and after all changes. The associated protected CSS was not edited; the mobile scroll-sequence layout remains exactly as V4 shipped.

## Real changes made

### 1. Final logo integrated
- Inspected `pv-3.jpg` (1024×1024 RGB, white field): near-black veil-diamond outline with a violet kite core. It is the straightforward brand mark; no redesign.
- New `public/pv-logo.png` (512×512, ~49 KB): the exact logo with its white field keyed to transparency (min-channel alpha from the photographic field, content-bbox trimmed, LANCZOS downscale). This is the same asset the navbar shows, not an approximation.
- `Nav.tsx`: the previous placeholder line-mark SVG was replaced by `<img src="/pv-logo.png">` in the existing `nav__brand`. Replacement only — wordmark, version chip, spacing gaps and anchor behaviour unchanged.
- Navbar metrics measured in Chromium: logo renders 26×26 at 1440 px and 390 px, vertically centred on the wordmark (0 px offset), mobile x = gutter position, no distortion, no cropping, no decoration.
- `public/favicon.svg` rewritten as a clean small-size adaptation traced from the logo's measured geometry (dark tile, paper stroke for the veil diamond, violet kite core, faint cyan glint). The JPG itself would render as a white square at 16 px (JPG has no alpha), so the favicon is a vector adaptation of the same mark, per the brief.

### 2. Interaction polish (CSS only, restrained)
- Buttons: hover now adds a soft 28 px depth shadow behind the existing gradient fill; `:active` presses down 1 px; the quiet secondary button is excluded; arrow micro-motion kept.
- Navigation: link underline/colour now responds to `:focus-visible` as well as hover; toggle, index-close, section-index rows and back-to-top gained explicit hover/focus states (border, underline, colour) — no layout shift, no glow.
- Guard cards: both `arch-node` cards lift and lighten on hover; `:focus-within` gives the focused card the same border emphasis so the inactive card reads interactive in every state (V4 audit finding "Decision row dimming / button affordance"). The tab bar, pill buttons and methodology rows all extend the same behaviour to keyboard focus; footer link arrows shift 2 px on hover/focus; the ADITYA signature behaviour (tracked fill, tooltip, shimmer, ripple) is untouched.
- Decisions: rows now carry a faint hover wash; row numerals respond on hover; toggle border and focus states defined; reduced-motion overrides still collapse every new transition (global rule).

### 3. Copy pass
- Tagline preserved exactly: "Let AI Read Your Code, Not Your Credentials." (hero + footer + title).
- Tightened generic/intro lines in `Hero`, `RiskSection`, `DecisionsSection`, `WorkflowsSection`, `LimitationsSection`: hero lede now reads factually ("reads the payload before it leaves your machine…"), redundant coda replaced with an additive factual line, `"The surface changes. The decision language does not."` became `"Different edges, same answers."`; decisions intro lists the fields it actually shows; limitations intro loses the poetic close. Headlines that earned their place stay: "One core. Two edges. No second brain.", "Nothing silent. Three decisions.", "The evidence, at its actual size.", "A membrane, not a wall.", "The leak is rarely dramatic. It is a paste.".
- Meta/OG descriptions refreshed; all technical strings (token, receipts, hard-deny wording, D14 partial) untouched so every QA-copied string still matches.

### 4. V4 audit items addressed (no redesign)
- Architecture Veil: shared-core/compare cells sit on a denser surface (`rgba(10,12,18,0.92)`), the busiest text-over-sphere moment, the "13 rules" value, is now quieter behind the 13-rules cell; hero headline halo doubled (tight + broad drop-shadows) so the serif line holds contrast across the brightest fold; mobile technical content: re-verified no horizontal clipping anywhere at 390/360 px.

### 5. Verification performed (run against the rebuilt `dist`)
- `npm run build` (tsc + vite) — clean; `npm run lint` (oxlint) — clean; `npm run qa` — 82/82; `qa/state-check.mjs` — 16/16.
- `qa/mechanism-check.mjs` — hero halo applied, scrim intact, no clipped technical blocks on 390 px, guard pill chrome identical in both card states, demo disclaimer intact.
- `qa/gpu-cadence.mjs` — headless + headed runs, no console errors; `qa/visual-check.mjs` — 4 targeted stills written to `audit-build/final-check/`.
- `qa/final-inspect.mjs` — full scroll, veil live idles, interactions, mobile 390, reduced motion fallback, WebGL-disabled fallback, zero console, zero page errors, zero failed requests.
- Dedicated v5 logo/hover capture (`qa/v5-snapshot.mjs`): desktop + 390 px brand boxes, CTA hover fill/shadow, mobile menu, no errors.

## Remaining limitations (unchanged by V5)
- The protected transformation section and its CSS were intentionally not touched; the known 390 px code-card crop of outer code lines remains and was deliberately not "fixed" inside the protected area (by instruction).
- Veil motion, settle path and signature transient animations were still only verified at endpoints/stills; no motion capture, no assistive-tech pass, no DPR >1 hardware device. Frozen-v6 evidence numbers remain frozen-v6 evidence; the demo remains synthetic; detokenization stays disabled; favicon is a vector adaptation, and the alpha-keyed navbar asset is a keyed derivative of the JPG (the source field is near-uniform white, chosen for the key — the exact mark is unchanged).
