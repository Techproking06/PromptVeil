# PromptVeil V2 — Completion Report

**Status:** Complete. Built from scratch in `v2`, production build and lint pass, functional QA passes 82/82 checks.

**Scope guard:** `v1`, the frozen PromptVeil product files, and the portfolio workspace were treated as read-only. No product code, evidence, or portfolio source was modified.

---

## 1. What was delivered

A single-page, scroll-driven product experience for PromptVeil V2, built with React 19, TypeScript, Vite, GSAP ScrollTrigger, and Three.js. The page is not a static hero with placeholder sections: all eight content movements and the signature footer are implemented.

### Narrative structure

| # | Section | Implementation |
|---|---------|----------------|
| 00 | Hero | Exact tagline `Let AI Read Your Code, Not Your Credentials.`; membrane manifest; live WebGL veil behind the type; primary and secondary routes into the page. |
| 01 | Everyday risk | Synthetic `checkout.ts` specimen with a highlighted `sk_test_pv_demo_7f4a9c2e` key; three ordinary leak moments: paste, echo, hop. |
| 02 | Transformation | Sticky scroll sequence: **Carry → Inspect → Transform**. The credential is lifted, scanned by a dot-matrix sweep, and replaced by `[[PV:stripe_test_key_01]]` while the surrounding prompt remains readable. |
| 03 | Architecture | One shared core between Browser Guard and Agent Guard, with an interactive guard readout and tabbed keyboard support. |
| 04 | Three decisions | Allow / Redact / Block as three instrument-like expandable rows. Each exposes signal, result, and receipt. |
| 05 | In practice | Two workflow lanes — supported Chromium browser path and supported OpenCode agent path — sharing one decision grammar. |
| 06 | Evidence | Frozen v6 results only, with expandable methodology and explicit caveats. |
| 07 | Boundaries | Six limits: supported paths, redaction vs rejection, no OS boundary, bounded local reading, no detokenization, synthetic demo. |
| 08 | Signature | Portfolio-inspired ADITYA signature interaction and full credits. |

### Visual system

- **Palette:** graphite and near-black grounds, restrained violet, electric blue, cyan, and silver. No bright SaaS gradients or generic card grids.
- **Typography:** Bricolage Grotesque for display, Instrument Sans for body, Instrument Serif italic for editorial emphasis, IBM Plex Mono for data labels and receipts.
- **Composition:** asymmetric editorial grids, hairline rules, oversized serif italics, mono metadata, dimensional dark surfaces, deliberate negative space.
- **Continuity:** the veil is a persistent identity, not a hero-only decoration. It changes composition, camera, and density as the reader moves through the page.
- **Responsive behavior:** tablet and mobile have their own choreography, including a mobile section index, re-composed hero, stacked decision/limit rows, and a static stacked transform sequence on short or landscape screens.

---

## 2. Motion and interaction

### Persistent veil

Implemented in `src/lib/veil-scene.ts` with custom shaders in `src/lib/veil-shaders.ts`.

- Layered ribbon shaders with liquid distortion and refraction.
- Shared faceted core that persists across sections.
- Section-aware camera presets and spatial transitions.
- Pointer-driven deformation and parallax.
- Scroll-velocity response.
- Branch/convergence lines used behind the architecture map.
- Particle field and dot-matrix detection language.
- Mobile-specific composition rather than a compressed desktop scene.
- Lazy-loaded only when WebGL is available and reduced motion is off.
- Context-loss handling disposes the scene and falls back to the CSS veil.
- CSS ribbon/core fallback for reduced motion, missing WebGL, or failed scene startup.

### Scroll transformation

`src/components/TransformSection.tsx` uses native sticky positioning plus a GSAP ScrollTrigger scrub.

- 340vh narrative runway with a pinned stage.
- Three readable steps with live `data-active-step` state.
- Inline credential lift, blur, rotation, and fade.
- Scan line travels through the code specimen.
- Token reveal is tied to scroll progress, not a timer.
- Original prompt and code context remain visible throughout.
- Step buttons jump to the corresponding scroll position.
- `aria-live` announces the active step.
- Reduced motion removes the pin and renders all three steps as a static document.

### Architecture, decisions, evidence

- Guard tabs support click and Left/Right arrow keys with correct `aria-selected`, `tabIndex`, and hidden panels.
- Decision rows are real accordion controls with `aria-expanded` and animated drawers; opening one closes the other.
- Evidence methodology uses native `<details>` elements so it remains keyboard-accessible without custom JavaScript.

### Signature footer

`src/components/SignatureFooter.tsx` extends the portfolio signature instead of copying a static wordmark.

- Outline, gradient fill, and shine layers for the ADITYA mark.
- Pointer-following radial highlight driven by `--mx` / `--my`.
- Tooltip follows the pointer, is clamped to the viewport, and repositions above or beside the cursor.
- Tooltip appears on hover and keyboard focus, not only on click.
- Click, tap, and keyboard Enter spawn a ripple.
- Touch tooltip auto-dismisses after 1.6 seconds.
- Hover-leave and blur dismiss the tooltip without fighting focus.
- Reduced motion suppresses ripples and freezes the Veil bands.
- Animated veil bands flow across and refract the signature while the outline keeps it readable.
- Exact credits: `Designed and built by ADITYA — Aditya Singh Tomar` and `B.Tech Mathematics & Computing, MITS Gwalior.`
- GitHub, LinkedIn, and X links point to the documented profiles and open safely.

---

## 3. Product accuracy

Copy was checked against the frozen v6 documentation before the evidence and boundary sections were written.

The site states, without inflation:

- PromptVeil is **local-first**; no cloud account is required and no ML is mandatory.
- Browser Guard covers **supported Chromium paths** only.
- Agent Guard covers **supported OpenCode paths** only, using seven hooks.
- **Transform-only paths are not hard blocks.** `permission.evaluate` is the only hard deny in Agent Guard.
- PromptVeil is **not** an OS sandbox, firewall, or universal DLP.
- PDF is inspected as raw bytes only. Compressed-PDF text is **fail-closed, not detected** (D14).
- DOCX text is extracted.
- The default inspect cap is 5 MB.
- Detokenization is intentionally disabled.
- The transformation is labelled **"Synthetic front-end concept simulation. Not live interception."**
- No invented integrations, customer claims, testimonials, benchmarks, or coverage guarantees appear on the page.

---

## 4. Verification

### Build

```text
npm run build
✓ tsc -b
✓ 42 modules transformed
dist/index.html                       2.26 kB │ gzip:   0.88 kB
dist/assets/index-C1D2aCIK.css       60.48 kB │ gzip:  12.92 kB
dist/assets/index-DhvZzRCO.js       387.18 kB │ gzip: 127.01 kB
dist/assets/veil-scene-C-Q7mueA.js  562.78 kB │ gzip: 141.00 kB
✓ built in 2.05s
```

The only build warning is Vite's generic >500 kB warning for the lazy Three.js scene chunk. The scene is intentionally code-split and is not part of the initial bundle.

### Lint

```text
npm run lint
> oxlint src
(no warnings or errors)
```

### Functional QA

```text
npm run qa
82/82 checks passed.
```

`qa/functional-check.mjs` launches installed Chrome through Playwright against `http://localhost:4173` and verifies:

- Exact hero tagline in the accessible name and rendered text.
- All required section anchors and one `h1`.
- Exact transformation token and synthetic-demo label.
- Exact footer credit, education line, and all three social URLs.
- WebGL scene reaches `is-live` with a rendered canvas.
- Skip link receives first focus and becomes visible.
- Nav anchor lands at the designed scroll-padding offset.
- Active nav state follows the reader.
- Transform reaches CARRY, INSPECT, and TRANSFORM at the correct scroll positions.
- Credential fades out, token appears at full opacity, and prompt context remains.
- Step buttons jump correctly and expose `aria-current`.
- Architecture tab click, arrow-key switching, hidden panels, and hard-deny copy.
- Decision expand/collapse, mutual exclusion, and receipt content.
- Evidence methodology opens and reports D14 honestly.
- Signature hover highlight, keyboard focus tooltip, viewport clamping, click ripple, Enter ripple, and blur dismissal.
- No horizontal overflow at 1440×900, 1280×800, 1024×768, 768×1024, 390×844, and 360×640.
- Mobile index open, focus, scroll lock, Escape close, focus restoration, link navigation, and destination alignment.
- Touch tooltip, touch ripple, and timed dismissal.
- Reduced motion: CSS fallback, no live canvas, no tall pin, all three steps visible, token shown, controls removed, no ripples.
- No console errors or page errors on desktop, mobile, or reduced-motion passes.

### Frozen evidence reproduced

Only the frozen v6 artifacts were used:

| Claim | Frozen source |
|-------|---------------|
| 43/44 browser checks passed, 0 failed, 1 partial | `v6/browser/RESULTS.md` (generated `2026-12-12T14:35:04.153Z`) |
| D14 compressed-PDF text is fail-closed, not detected | `v6/browser/RESULTS.md` |
| 29 Agent Guard checks passed | Frozen v6 agent suite |
| 12/12 demo checks passed | Frozen v6 demo path |
| TP 64, FP 1, FN 0; precision 0.985; recall 1.000 | `v6/core/tests/benchmark/README.md` |
| FP is `password = correcthorsebatterystaple`; 1/48 clean-negative rate | Benchmark README |
| 13 built-in rules; PDF raw-byte only; DOCX extraction; 5 MB default cap | `v6/docs/SECURITY-LIMITS.md`, `v6/docs/ARCHITECTURE.md` |

The benchmark is described on the page as synthetic and detection-only. It is not presented as field performance.

---

## 5. Known limits of this delivery

- **Visual review is manual.** No screenshot scoring, AI aesthetic review, or repeated screenshot-polish loops were used, per the project constraint. The user inspects the final visuals directly.
- **Automated browser coverage is Chrome stable on Windows.** The production page targets the same Chromium-family paths described in the product evidence. Firefox and Safari were not part of this QA pass.
- **The WebGL scene is decorative.** It does not depict live interception or real credential flow.
- **QA is functional, not a full accessibility audit.** Skip link, focus order, keyboard tabs/accordions, ARIA state, touch behavior, viewport clamping, and reduced motion are covered. A dedicated screen-reader and contrast audit was not run.
- **The bundle includes a 563 kB lazy Three.js chunk.** It is intentionally split and only requested when WebGL is available and motion is allowed. Further shader/chunk optimisation is possible but was not necessary for this delivery.

---

## 6. Run locally

```bash
npm install
npm run dev       # development
npm run build     # production build
npm run preview   # serve dist
npm run qa        # functional checks against a running preview
npm run lint
```

For QA, start the preview first:

```bash
npm run preview -- --port 4173 --strictPort
npm run qa
```

`BASE_URL` can override the default `http://localhost:4173`.

---

## 7. Key files

| Path | Responsibility |
|------|----------------|
| `src/App.tsx` | Page composition and reveal lifecycle |
| `src/components/Hero.tsx` | Hero, manifest, exact tagline |
| `src/components/RiskSection.tsx` | Everyday-risk specimen and ledger |
| `src/components/TransformSection.tsx` | Carry / Inspect / Transform scroll narrative |
| `src/components/ArchitectureSection.tsx` | Shared core, guard map, tabbed readout |
| `src/components/DecisionsSection.tsx` | Allow / Redact / Block instruments |
| `src/components/WorkflowsSection.tsx` | Browser and OpenCode workflow lanes |
| `src/components/EvidenceSection.tsx` | Frozen v6 evidence and methodology |
| `src/components/LimitationsSection.tsx` | Product boundaries |
| `src/components/SignatureFooter.tsx` | ADITYA signature, tooltip, ripple, credits |
| `src/lib/veil-scene.ts` | Three.js scene, camera, pointer, section presets |
| `src/lib/veil-shaders.ts` | Custom veil and core shaders |
| `src/styles/site.css` | Section, responsive, reduced-motion, signature styling |
| `qa/functional-check.mjs` | Playwright functional QA suite |
