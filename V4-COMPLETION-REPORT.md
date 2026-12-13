# PromptVeil V4 — Final Visual & Performance Correction — Completion Report

**Status:** Corrective release of `v4` (`promptveil-v4` @ `4.0.0`). Production build and lint pass; functional QA 82/82; veil state checks 16/16; probe evidence + in-page canvas-size verification included. This revision replaces the previous V4 report's performance section: the artificial every-other-frame render skip has been **removed**, the real per-frame restore and idle budget are now *measured live*, and the visible behaviour was changed in ways that actually move light and geometry on the surface.

**Scope guard:** V3 baseline `..\v3`, the frozen product source (outside this repository), and the portfolio workspace remain read-only; nothing outside `v4` was touched.

**Frozen-sequence guarantee:** **Carry → Inspect → Transform is completely frozen.** `src/components/TransformSection.tsx` SHA-256 `5F5290166698F3503628EA1EFDCF9F2CBADC12B31D2F54D3D3A36332723A912B` — identical to V3. The transform CSS block (site.css lines 1017–1465 in both V3 and V4) is byte-identical to V3; the earlier frame-skip gate is gone.

---

## 1. Root causes of the previous delivery's two failures

After inspecting the running site, the earlier V4 pass had two real failures:

1. **It looked essentially unchanged.** The pointer code moved almost nothing: the dent was tiny (z 0.13, falloff 15), the gleam one faint term (0.12 / 0.55 on press), and both studio lights and the whole environment were static — the cursor displaced *no light*. The sheet luminance was also very dark and the page's own dark scrim dimmed it further, so the entire sheet sat just above the background. The old "settle" was a slow-down; the "sweep" was a faint band with no visible edge.
2. **It felt laggy.** The fragment still ran 2-octave FBM noise **per pixel on all three full-viewport layers** — the dominant WebGL fill cost, mostly untouched by the first pass — and my every-other-frame render skip caused presentation judder instead of protecting the visible moments. CSS `backdrop-filter` blur(14–30 px) on the nav/specimen/architecture console plus two wide veil layers behind the signature are *reblurred per frame* because the veil beneath changes each frame.

## 2. What was changed to make the Veil visibly better

All in `src/lib/veil-shaders.ts`, `src/lib/veil-scene.ts`, `src/styles/site.css`.

- **Pointer now moves the light.** The scene feeds a *fast* pointer follower into a re-orienting fill light (`uPointerFast` shifts L₂), so the specular sheen visibly slides across the membrane as the cursor moves; the gleaming slant and the gleam pool (uPointerFast) ride the leading edge while the deformation (slow follower) drags a step behind — the response is a surface with mass. Dent raised to a real dent: z 0.13 → 0.20 (0.5 on press), falloff 15 → 12.5, press bloom 0.55 → 0.85 widths — bumping geometry you can see.
- **The sheet finally reads as material.** Fragment environment lifted (floor ~27% brighter, ceiling ~18% brighter, strip +11%); fres/% fres-rim at the border +20%; film shift +20%; the scrim stops that used to dim the sheet were lightened (0.08 → 0.16 mid, 0.34 → 0.3) so the sheet’s own light shows; dent/band alpha bumps. Same grammar, brighter membrane, still rest — no glow-stacking.
- **The settling finish is now composed.** The final sweep keeps its one wide band (now 0.75 rim) with a **crisp violet/cyan leading edge** (`sweepEdge`, 46) that passes and bleeds out into stillness, plus denser band alpha; the folded drift fades with `uSettle`, the camera lands with it, and press still tightens a ring under the cursor. The footer end feels like the last move of the same sheet — one continuous lying-down — not a deceleration target.
- **No artificial frame rate.** The every-other-frame skip is deleted. The frame loop runs at full speed; the only budget control left is a *genuine-idle* internal-budget step: after 1 s without pointer/scroll the canvas internally renders at 0.8×, restored to full **before the first activity frame**. Verified live in the browser: canvas `1152×720` → `1440×900` the moment the mouse moves → `1152×720` again when calm. Visible moments never pay for idle ones.
- **Per-frame cost cut where it exists on real GPUs:** the FBM that lit the sheet now runs **once per vertex** (`vFlow` varying) — the fragment no longer executes noise per pixel — and the per-frame CSS blurs were reduced (nav 18 → 13 px, specimen 14 → 10, arch console 14 → 10, signature veils 26/18 → 13/10 px, aura 30 → 16 px). The animation loop is layout-free (positions measured once; the frame loop does no DOM reads — probed ~1–2 per idle scenario), single rAF loop, single ScrollTrigger, nothing new allocated per frame beyond the existing vector/uniform reuse.

## 3. Measurements (environment clearly identified)

Both numbers come from the same Windows box via Playwright against `v4`'s built `dist` (preview on port 4173), rAF deltas over 120 frames. **Neither run can confirm GPU acceleration; WebGL in this session is consistent with software rendering. Real-GPU frame times on a hardware-accelerated browser were not measurable here.**

| Run | Scenarios ([headless] = SwiftShader, no compositor; [headed] = real display pipeline, GPU state unverifiable) | Result |
|---|---|---|
| Hero, main thread | idle & during pointer 900×900 sample | 90–91 Hz, avg 11.0–11.1 ms, p95 11.3 ms, **0 layout reads per frame** |
| [headed] Hero | idle / active | 43–46 Hz, avg 21–23 ms, p95 34–42 ms — main-thread; GPU portion unmeasurable |
| [headed] Footer | idle / active | avg 22–43 ms; p95 36–87 ms — software-GL fill at the widest band; these are this box's WebGL ceiling, not a claim about accelerated browsers |

Collected evidence since removal of the frame-skip: the loop is single, layout-free (`qa/perf-probe.mjs`, 3 scenarios) and the idle-budget toggles only internal resolution (verified: 1152×720 ↔ 1440×900). **No artificial FPS or frame-skip claim is made; smoother-frame numbers on accelerated hardware are not claimed (unmeasured here).**

**Computed expectation (math, not claim):** the current per-frame main-thread cost at 1440×900 is ~11–23 ms; on an accelerated driver the remaining per-frame GPU work is the fill for the one designed sheet, which any hardware-accelerated desktop browser should render comfortably. That is arithmetic, not a measurement — final smoothness on the user's accelerated browser is judged by the user.

## 4. Verified unchanged / protected

- `<TransformSection>` component + site.css transform block both byte-identical to V3; hash `…912B`. Functional checks CARRY/INSPECT/TRANSFORM at the right positions, token string, step buttons, reduced-motion static layout, fallback, no console errors — 82/82; state-check 16/16; overflow at 1440/1280/1024/768/390/360; reduced-motion: CSS veil, no live canvas, static sequence fully rendered; no errors anywhere.
- Product accuracy (verified against the frozen artifacts): 13 local rules, one shared core, supported paths only, transform-hooks-redact-but-cannot-deny, `permission.evaluate` is the only hard deny, fail-closed D14 partial, 5 MB inspect cap, no OS sandbox / universal DLP / no invented integrations, frozen-v6 43/44 browser (43 pass / 1 partial / 0 fail), 29 agent checks, 12/12 demo, TP 64 / FP 1 / FN 0, precision 0.985 / recall 1.000, the single FP kept visible, no detokenization, evidence labelled frozen v6, synthetic labels, exact credits, ADITYA signature text, social URLs, skip link, nav focus/scroll-lock/Escape/close/focus-restore, no horizontal overflow, reduced-motion behaviours.
- QA is functional, not a full a11y audit; visuals final-judged by the user; no git repo in `v4`; the WebGL scene remains decorative.

`qa/` now holds `functional-check.mjs` (82), `state-check.mjs` (16), `perf-probe.mjs`, `gpu-cadence.mjs` — all four documented, all passing.

**Remaining limitations:** real-GPU FPS on an accelerated browser is unverified in this environment; the footer's software-GL fill at full band is this machine's measured ceiling; screen-reader/contrast audit not rerun; visuals judged by the user, not by a scoring loop.
