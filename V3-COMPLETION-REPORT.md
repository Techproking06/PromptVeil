# PromptVeil V3 — Completion Report

**Status:** Complete. All work was done inside `v3` (`promptveil-v3`, version `3.0.0`). Production build and lint pass, functional QA passes 82/82, and the Veil state checks pass 16/16.

**Scope guard:** V1, V2, the frozen PromptVeil product files, and the portfolio workspace were treated as read-only references. No new V1/V2/V3 folders were created and nothing outside `v3` was modified.

**Frozen-sequence guarantee:** **Carry → Inspect → Transform is completely frozen** — design, copy, timing, animation, scroll behaviour, and interactions. Proof is in §4.

---

## 1. What was delivered

A single-page, scroll-driven product experience in which one continuous 3D membrane follows the reader from the hero to the signature footer, changing physically at each section. The page keeps normal controlled scroll (no scroll hijacking), keeps the V2 navigation, breakpoints, accessibility behaviour, reduced-motion handling, WebGL fallback, and cleanup lifecycle, and adds new copy and a new footer treatment everywhere except the frozen transform sequence.

### Narrative structure

| # | Section (`data-veil-section`) | V3 implementation |
|---|-------------------------------|-------------------|
| 00 | Hero | Exact tagline “Let AI Read Your Code, Not Your Credentials.” Editorial copy with a minimal state rail (Allow / Redact / Block) at the right edge; the 3D membrane owns the right side of the viewport. The old hero manifest was removed. |
| 01 | Everyday risk | A pasted synthetic credential in an ordinary code moment. The membrane recoils and tightens at the credential’s height (threat focus driven by `[data-veil-focus]`) with a thin red read line. |
| 02 | Transformation | **Frozen.** Carry → Inspect → Transform, byte-for-byte identical to V2 (see §4). Token remains `[[PV:stripe_test_key_01]]`. |
| 03 | Architecture | “One core. Two edges. No second brain.” The membrane physically separates into two halves with a lit seam at the tear; Browser Guard and Agent Guard converge through one shared core (compare strip + keyboard-operable tabs, IDs `arch-tab-browser` / `arch-tab-agent`). |
| 04 | Three decisions | “Nothing silent. Three decisions.” Allow / Redact / Block produce three distinct physical membrane states driven by `#decisions[data-veil-decision]`: a clean vertical aperture (Allow), a sealed horizontal band (Redact, the default), and hard accordion pleats (Block). Each row exposes its signal, result, and receipt — Allow’s drawer includes `Payload unchanged`. |
| 05 | In practice | “Two ways in. One set of answers.” Supported Chromium browser path and supported OpenCode agent path, converging on the same core and decision grammar. |
| 06 | Evidence | “The evidence, at its actual size.” Frozen v6 results only, labelled as frozen v6 — not V3 results and not production tests. The single false positive stays visible. |
| 07 | Boundaries | “A membrane, not a wall.” Three boundary clusters covering supported paths, transform-vs-rejection, and what PromptVeil is not. |
| 08 | Signature footer | Translucent footer so the fixed Veil shows through continuously. The membrane lies down into a band behind the ADITYA signature, ripples on engagement, and the lettering fills cleanly. Exact credits preserved (see §3). |

### Copy

All copy outside the frozen transform sequence was rewritten in a human, technical, confident voice. Internal-feeling labels such as “Specimen”, “Manifest”, and “Readout” no longer appear in user-facing copy (the frozen transform section’s internal class names are unchanged, as required by the freeze). The only remaining “aperture” in source is the internal shader uniform name `uAperture`, which is not user-facing text.

---

## 2. The 3D membrane

Implemented in `src/lib/veil-scene.ts` with custom shaders in `src/lib/veil-shaders.ts`. It is real geometry, not particles and not a CSS fade.

- **One sculpted sheet, three layers.** Three normally-blended membrane layers share one `PlaneGeometry`. Sculpting happens in the vertex stage: long held folds plus a finer crease, a slow twist, horizontal gather, risk recoil, architecture split, the Allow aperture, the Redact seal band, Block pleats, the footer band, a pointer lens, and the signature ripple.
- **Lit like a physical sheet.** The fragment stage computes a true surface normal from neighbouring sculpted points, then applies fresnel rim, two virtual studio lights, specular highlights, a procedural reflection environment, interior flow, and a restrained thin-film interference shift at the edges.
- **Readable silhouette.** A final tuning pass added a silhouette rim line at the sheet border and a lit seam along the architecture tear, so the membrane edge and the split read as physical features rather than fading into the page. The architecture core was also reduced (preset `core: 1.55 → 1.15`) and the split’s depth offset raised, so the two halves — not the core — dominate that section.
- **Colour pipeline fix.** The custom `ShaderMaterial`s include Three.js’ `<tonemapping_fragment>` and `<colorspace_fragment>` chunks. Without them the whole Veil rendered near-black; with them the membrane renders at its intended luminance and retains its alpha.
- **State comes from the DOM, not from timers.** Section presets remain the camera/composition engine, but material states are driven by live DOM state: `#decisions[data-veil-decision]` (`allow` / `redact` / `block`), `[data-veil-focus]` for the risk threat, and `#signature[data-veil-signature]` (`idle` / `active`) for the footer. Risk, decision materials, and the footer band/ripple are local uniforms layered over the preset engine.
- **Shared core.** A faceted icosahedral core with wireframe cage and orbit rings persists across sections, scaling and changing mood with the active decision. Mood colour follows the dominant decision state (neutral violet, Allow, Redact, Block).
- **Pointer and scroll response.** The sheet leans toward the cursor with a soft lens dent and gentle camera sway; scroll velocity briefly increases fold amplitude. No scroll hijacking: the native scrollbar drives everything.
- **Mobile composition.** Segment counts, offsets, and camera distance adapt below the mobile breakpoint instead of compressing the desktop scene.
- **Fallbacks preserved.** The scene lazy-loads only when WebGL is available and reduced motion is off. Context loss, missing WebGL, or reduced motion falls back to the CSS veil; reduced motion also renders the transform sequence statically with all three steps visible.

### Footer Veil continuity

The footer background is translucent (a dark wash over the fixed canvas, not an opaque fill), so the band that settles behind the signature is the same persistent membrane the reader has followed since the hero. Engagement is available by pointer hover, keyboard focus, and touch; the tooltip follows and clamps to the viewport, click/tap/Enter spawn a ripple, and reduced motion suppresses ripples and freezes the band while keeping the lettering fully readable.

### Reveal fix

Scroll reveals now use a `data-revealed` attribute (`useReveals.ts` sets it; `base.css` selects on it) instead of an imperative `.is-revealed` class. React re-renders were wiping imperative classes, which left sections stuck unrevealed; the attribute survives re-renders and no content is ever gated behind animation.

---

## 3. Product accuracy

Copy was checked against the frozen v6 product documentation. The site states, without inflation:

- PromptVeil is **local-first**; no cloud account is required and no ML is mandatory.
- Browser Guard covers **supported Chromium paths** only.
- Agent Guard covers **supported OpenCode paths** only, using its lifecycle hooks.
- **Transform hooks cannot hard-block.** `permission.evaluate` is the only verified hard deny in Agent Guard; transform hooks can redact but **cannot reject**.
- PromptVeil is **not** an OS sandbox, firewall, or universal DLP — a membrane, not a wall.
- **13 built-in regex rules**; DOCX text is extracted; PDF is inspected as **raw bytes only**; compressed-PDF text is fail-closed and **not detected** (D14); the default inspect cap is **5 MB**; detokenization is intentionally disabled.
- The transformation sequence is labelled a synthetic demonstration, not live interception.
- No invented integrations, customer claims, testimonials, benchmarks, or coverage guarantees appear on the page.

### Frozen v6 evidence, reproduced exactly

| Claim | Frozen source |
|-------|---------------|
| 43/44 browser checks passed, 0 failures, 1 partial | `v6/browser/RESULTS.md` (generated `2026-12-12T14:35:04.153Z`) |
| D14 compressed-PDF text is fail-closed, not detected — recorded as a partial, not a pass | `v6/browser/RESULTS.md` |
| 29 Agent Guard checks passed | Frozen v6 agent suite |
| 12/12 demo checks passed | Frozen v6 demo path |
| TP 64, FP 1, FN 0; precision 0.985, recall 1.000 | `v6/core/tests/benchmark/README.md` |
| The single FP is `password = correcthorsebatterystaple`; clean-negative FP rate 1/48; detection-only, synthetic | Benchmark README |

The evidence section states plainly that these are frozen v6 artifacts, not V3 build results and not production tests, and keeps the false positive visible rather than rounding it away.

### Credits (exact)

- `Designed and built by ADITYA — Aditya Singh Tomar`
- `B.Tech Mathematics & Computing, MITS Gwalior.`

GitHub, LinkedIn, and X links point to the documented profiles.

---

## 4. Frozen transform proof

The transform sequence was not edited in V3. Verified after all other work was complete:

- **`src/components/TransformSection.tsx` — SHA-256 identical in V2 and V3:**
  `5F5290166698F3503628EA1EFDCF9F2CBADC12B31D2F54D3D3A36332723A912B`
- **Transform CSS block — byte-identical.** The main `.transform` block (from the “Transformation — sticky scroll sequence” header through `.transform__disclaimer` and its media query) was extracted from both files and compared:
  - V3: `src/styles/site.css` lines 1016–1463
  - V2: `src/styles/site.css` lines 1054–1501
  - Length: 8,362 characters in both; `equal: true`
  - SHA-256 (both): `6951aa092fc3cbe1b9116d535513b62bf62a0382536e26f349c2a99decb68b12`

The replacement token remains `[[PV:stripe_test_key_01]]`, the section remains `data-veil-section="2"` with its 340vh pinned runway, and functional QA’s transform checks (CARRY / INSPECT / TRANSFORM positions, credential fade, token at full opacity, step buttons, reduced-motion static layout) all pass unchanged.

---

## 5. Verification

All results below are from the final build, after the last shader tuning and after debug-instrumentation removal.

### Build

```text
npm run build
✓ tsc -b
✓ 42 modules transformed
dist/index.html                       2.26 kB │ gzip:   0.88 kB
dist/assets/index-BSqdOBOM.css       62.28 kB │ gzip:  13.36 kB
dist/assets/index-UL3GXRF2.js       389.75 kB │ gzip: 127.51 kB
dist/assets/veil-scene-CiLgjaxj.js  571.37 kB │ gzip: 144.44 kB
✓ built in 1.25s
```

The only warning is Vite’s generic >500 kB note for the lazy Three.js scene chunk, which is intentionally code-split and only requested when WebGL is available and motion is allowed.

### Lint

```text
npm run lint
> oxlint src
(exit 0, no warnings or errors)
```

### Functional QA

```text
npm run qa
82/82 checks passed.
```

`qa/functional-check.mjs` launches installed Chrome through Playwright against `http://localhost:4173` and verifies, among other things:

- Exact hero tagline, one `h1`, and all section anchors.
- Exact transformation token and synthetic-demo label; CARRY / INSPECT / TRANSFORM at the correct scroll positions; step-button jumps with `aria-current`.
- Architecture tab click and arrow-key switching (`arch-tab-browser` / `arch-tab-agent`), hidden panels, and the exact hard-deny copy (`permission.evaluate is the only hard deny`, `cannot reject`).
- Decision expand/collapse with mutual exclusion; Allow drawer receipt `Payload unchanged`.
- Evidence methodology opens and reports D14 honestly.
- Footer credit, education line, and all three social URLs; signature hover/focus tooltip with viewport clamping, click and Enter ripples, blur dismissal, and touch tooltip/ripple/timed dismissal.
- Skip link first focus, nav offset and active state, mobile index open/focus/scroll-lock/Escape/close/focus-restoration, and no horizontal overflow at 1440×900, 1280×800, 1024×768, 768×1024, 390×844, and 360×640.
- Reduced motion: CSS fallback veil, no live canvas, no tall pin, all three transform steps visible, token shown, no ripples, and exactly one decision open (redact).
- No console or page errors on the desktop, mobile, or reduced-motion passes.

### Veil state checks

```text
node qa/state-check.mjs
16/16 state checks passed.
```

`qa/state-check.mjs` verifies the DOM-driven Veil states end to end: hero aside rendered, inside the viewport, and clear of the title/lede/rail; WebGL canvas spanning and visibly rendering the viewport; decisions defaulting to `redact` and following Allow/Block activation via `data-veil-decision`; the footer starting `idle` and becoming `active` on pointer engagement via `data-veil-signature`, with signature fill and aura lifting and the translucent footer letting the fixed Veil through; and no console/page errors.

### Visual check

One final screenshot pass covered the hero and architecture sections after the rim/seam tuning. The membrane silhouette and folds are legible in the hero, and the architecture split now reads against the reduced core. Per the project constraint there were no screenshot-based polish loops: legibility confirmed, then tuning stopped.

### Cleanup

Temporary debug instrumentation has been removed: the `window.__veilDebug` hook is gone from `src/lib/veil-scene.ts`, and the throwaway `qa/debug-veil.mjs` and `qa/shots.mjs` scripts were deleted. `qa/` now contains only `functional-check.mjs` and `state-check.mjs` (the latter kept as a useful regression check; it does not depend on the removed debug hook).

---

## 6. Known limits of this delivery

- **Visual review is manual.** One confirming screenshot pass was made for the hero and architecture; no scoring or repeated polish loops, per the project constraint. The user inspects the final visuals directly.
- **Automated browser coverage is Chrome stable on Windows.** The page targets the same Chromium-family paths described in the product evidence; Firefox and Safari were not part of this QA pass.
- **The WebGL scene is decorative.** It visualises the membrane concept; it does not depict live interception or real credential flow.
- **QA is functional, not a full accessibility audit.** Skip link, focus order, keyboard tabs/accordions, ARIA state, touch behaviour, viewport clamping, and reduced motion are covered. A dedicated screen-reader and contrast audit was not run.
- **The lazy Three.js chunk is 571 kB minified (144 kB gzip).** It is code-split and only loaded with WebGL + motion allowed. Further shader/chunk optimisation is possible but was not necessary for this delivery.
- **No git repository** exists in the `v3` folder; changes are present on disk and uncommitted.

---

## 7. Run locally

```bash
npm install
npm run dev        # development
npm run build      # production build
npm run preview    # serve dist
npm run qa         # functional checks against a running preview
npm run lint
node qa/state-check.mjs   # Veil DOM-state checks against the same preview
```

For QA, start the preview first:

```bash
npm run preview -- --port 4173 --strictPort
npm run qa
node qa/state-check.mjs
```

`BASE_URL` can override the default `http://localhost:4173` in both QA scripts.

---

## 8. Key files

| Path | Responsibility |
|------|----------------|
| `src/App.tsx` | Page composition and reveal lifecycle |
| `src/components/Hero.tsx` | Hero, editorial state rail, exact tagline |
| `src/components/RiskSection.tsx` | Everyday-risk moments; drives the threat focus |
| `src/components/TransformSection.tsx` | **Frozen** Carry / Inspect / Transform sequence (SHA-256 identical to V2) |
| `src/components/ArchitectureSection.tsx` | Shared core, compare strip, tabbed guard panels |
| `src/components/DecisionsSection.tsx` | Allow / Redact / Block; drives `data-veil-decision` |
| `src/components/WorkflowsSection.tsx` | Browser and OpenCode workflow lanes |
| `src/components/EvidenceSection.tsx` | Frozen v6 evidence and methodology |
| `src/components/LimitationsSection.tsx` | Product boundaries |
| `src/components/SignatureFooter.tsx` | ADITYA signature, Veil band/ripple, tooltip, credits; drives `data-veil-signature` |
| `src/lib/veil-scene.ts` | Three.js scene, presets, DOM-state uniforms, pointer/scroll response |
| `src/lib/veil-shaders.ts` | Membrane and core shaders (sculpt, fresnel, rim, seam, decision materials) |
| `src/styles/site.css` | Section, responsive, reduced-motion, and signature styling (transform block frozen) |
| `src/styles/base.css` | Base styles and `data-revealed` reveal selectors |
| `qa/functional-check.mjs` | Playwright functional QA suite (82 checks) |
| `qa/state-check.mjs` | Playwright Veil DOM-state checks (16 checks) |
