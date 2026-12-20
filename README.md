# LightLab

**A playable 3D laboratory for optical vortex knots and the Poincaré homology sphere.**

LightLab is a browser instrument for looking at knotted light, changing how it is embedded and sliced, measuring what can be measured, and saving a reproducible record. It renders six specimens with WebGL2: four knots, the Hopf link, and the Poincaré homology sphere built from the 120 unit icosians. Ten toggleable dimensions change real layers of the scene. A deterministic agent console and a `window.lightlab` API expose the same actions as the interface.

**Live site:** <https://boogercheeseonrye.github.io/LightLab/> · **Paper:** <https://boogercheeseonrye.github.io/LightLab/paper.html>

![LightLab trefoil with phase slice](./public/paper/fig-trefoil.jpg)

- **Paper source:** [paper.html](./paper.html) — concept paper with method, checks, potential, evaluation plan, and limits.
- **LaTeX source:** [public/paper/LightLab.tex](./public/paper/LightLab.tex).
- **Docs:** [Architecture](./docs/ARCHITECTURE.md) · [Experiments](./docs/EXPERIMENTS.md) · [Agent & API](./docs/AGENT.md) · [Build plan](./PLAN.md).
- **Agent index:** [llms.txt](./llms.txt).

## Quick start

Needs Node 20.19+ (developed on Node 24) and a browser with WebGL2.

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # 33 headless checks for math core + agent parser
npm run build    # static build in dist/
npm run preview  # serve the production build on :4173
```

`npm run check` is an alias of `npm test`.

## What is in the lab

### Six specimens

| Specimen | Symbol | Kind | Notes |
| --- | --- | --- | --- |
| Trefoil | T(2,3) | knot | Torus knot (2,3); 3 projected crossings. |
| Cinquefoil | T(2,5) | knot | Torus knot (2,5); 5 projected crossings. |
| Fiber knot | T(3,4) / 8₁₉ | knot | Torus knot (3,4); 8 projected crossings. |
| Figure-eight | 4₁ | knot | Amphichiral knot; writhe estimate near zero. |
| Hopf link | L2a1 | link | Two linked components; Gauss linking estimate 1.001. |
| Poincaré homology sphere | S³/I* | manifold | 120 icosians, 600-cell skeleton, 120-image geodesic flow. |

Every specimen has exact curated metadata, a protocol, and a live measurement (**Measure now**). The measurement recomputes crossings, writhe or linking, curvature, length, or the manifold facts.

### Ten toggleable dimensions

| Switch | Name | What it does | Applies to Poincaré? |
| --- | --- | --- | --- |
| X / Y / Z | Axes | Project onto the plane perpendicular to the selected axis. Turning one off flattens the scene. | Yes |
| W | Fourth spatial coordinate | Lifts the curve into a fourth coordinate with a phase-running sine and rotates X into W, then projects back. In Poincaré mode it drives 4D rotation of the 600-cell and geodesics. | Yes |
| T | Time | Runs or freezes the flow clock. | Yes |
| φ | Phase | Shows the complex phase-slice plane and its vortex zero markers. | No (vortex specimens only) |
| S | Polarization | Shows instanced rings rotating around the tangent frames. | No |
| λ | Spectrum | Shows three chromatic dispersion ghosts and spectrum-coloured particles. | No |
| ℓ | Orbital angular momentum | Shows three helical strands winding around the curve with index ℓ (1–6). | No |
| τ | Topology | Shows the flowing caustic veil for knots; shows the 600-cell skeleton, dodecahedral proxy, and geodesic flow for Poincaré. | Yes |

The Poincaré specimen rejects φ, S, λ, and ℓ with a clear message from both the UI and the agent. Opening a specimen resets its dimensions to the defaults for that mode: 7 / 10 active for vortex specimens and 5 / 6 applicable switches for Poincaré (X, Y, Z, T, τ; W off by default).

### Controls and parameters

- **Flow** (0–2×): time scale for all motion. Does not change geometry.
- **Turbulence** (0–1): curl in particles and veil for vortex specimens; geodesic wobble for Poincaré. Never edits the centerline or invariants.
- **W lift** (0–0.9): amplitude of the fourth-coordinate lift. Rejected for Poincaré, where W drives 4D rotation instead.
- **Phase slice z** (−1.3–1.3): height of the phase plane through the reference curve.
- **OAM index ℓ** (1–6, integer): winding of the orbital strands. Hidden for Poincaré.
- **Bloom** (0–1.8): HDR glow strength.
- **Auto-orbit**, six palettes (Ion aurora, Solar bloom, Abyssal jade, Rose quartz, Ember glass, Monochrome ice), quality (Auto, Ultra, High, Balanced, Battery), and an FPS target (60, 90, 120, 144, 240, or a custom 24–360 integer).

Keyboard: `Space` play/freeze, `1`–`6` specimens, `O` orbit, `M` measure, `A` or `Ctrl/⌘ K` agent, `?` guide, `Esc` close modals, `R` reset when no input is focused.

### Shaders and motion

- Baked equirectangular aurora sky (the expensive noise is rendered once per palette) plus a parallax star field.
- Core tube with phase-coloured iridescent banding, Fresnel rim lift, and directional sparkle.
- Additive halo, three chromatic dispersion ghosts, GPU flow particles reading positions/tangents from curve textures.
- Instanced polarization hoops, CPU-computed helical OAM strands, caustic veil ribbon.
- Phase-slice plane with iso-phase fringes and exact vortex markers; zero count and charge readout.
- Poincaré plasma orb and aura, glass dodecahedron proxy, exact 600-cell lines/points, and 120-image geodesic cloud.
- HDR pipeline: `RenderPass → UnrealBloomPass → grade ShaderPass → SMAAPass → OutputPass` (ACES tone mapping, sRGB).
- Damped orbit controls, subject camera glides, smooth auto-orbit, pause freezes the flow clock while rendering continues.

## Performance and quality

LightLab targets **120+ fps on capable hardware**. That is a design target, not a promise for every machine. The interface shows live fps, frame time, tier, device-pixel ratio, draw calls, and triangles. Quality adapts automatically:

| Tier | DPR cap | Particles | Slice grid | Bloom / SMAA | Tube radial segments |
| --- | --- | --- | --- | --- | --- |
| Ultra | 2.0 | 1.20× | 192² | on / on | 16 |
| High | 1.5 | 0.95× | 160² | on / on | 14 |
| Balanced | 1.15 | 0.66× | 128² | on / off | 12 |
| Battery | 0.85 | 0.38× | 96² | off / off | 8 |

- Auto starts at High on desktop and Balanced on narrow screens.
- The Auto target is `min(requested FPS, measured display Hz)`, so a 60 Hz display is not asked for 120 fps.
- Two late 0.5 s windows step the tier down. A long run of early windows steps it back up.
- If Battery is still late, Auto lowers internal resolution in steps down to 50% of the tier's DPR cap and logs each change.
- The background is baked to a texture per palette; tube/ghost/halo geometry scales with the tier.

**Measured in the cloud preview used for development (software-like WebGL):** Auto stepped from High to Battery and then lowered internal resolution, settling around 28 fps at the lightest profile. Higher tiers were verified visually, not for frame rate. **Not checked:** 120 fps on real discrete or integrated GPUs, Firefox, Safari, or mobile devices. See [Evaluation plan](./paper.html#evaluation) for the planned hardware matrix.

## Agent in one minute

Open the console with the **Agent** button or press `A`. Commands are deterministic; no model or network is used. Chain commands with `;`.

```text
open poincare; on w; set quality high; measure; snapshot
open trefoil; on phase; on w; set lift 0.7; set palette 2; scan; status
set slice 0.42; set bloom 0.8; set target 144; orbit off; pause
```

Or drive it from a script:

```js
window.lightlab.open('hopf');
window.lightlab.dimension('polarization', true);
window.lightlab.param('flow', 0.6);
const res = window.lightlab.command('set quality high; pause; measure; status');
console.log(res.lines.join('\n'));
const run = window.lightlab.snapshot(); // also downloads lightlab-hopf-<time>.json
console.log(run.data.format); // "lightlab/run@1"
```

`window.lightlab` exposes `version`, `state`, `catalogue`, `command`, `open`, `dimension`, `param`, `palette`, `play`, `pause`, `reset`, `measure`, `scan`, `snapshot`, `help`, `diagnostics()`, `isReady()`, `recenter()`, `cancelScan()`, and `closeModals()`. Full reference: [docs/AGENT.md](./docs/AGENT.md).

**Save run** writes `lightlab-<specimen>-<timestamp>.json` with format `lightlab/run@1`: specimen metadata, full state, active dimensions, fresh measurement, current slice info, render diagnostics, and the log. It is a state record, not a capture of pixels or random particle phases.

## Experiments

The lab supports five protocols out of the box. Details, expected checks, and classroom prompts are in [docs/EXPERIMENTS.md](./docs/EXPERIMENTS.md).

1. **Slice calibration and vortex census** — run **Slice scan** and check that charge sum equals zero count on every cut, with zero zeros outside the knot. On the trefoil, the scan samples 21 cuts from z = −1.05 to +1.05; in a representative run 7 cuts contained zeros, max 6 at z = −0.32.
2. **Invariant census across projections and lift** — toggle X/Y/Z and W, measure again. Static invariants stay put while the picture changes.
3. **Poincaré geodesic and group orbits** — W on drives 4D rotation; τ toggles the skeleton and flow; every geodesic point is an image g·q(t) under one of the 120 icosians.
4. **Perception and honesty test** — ask viewers to classify features as computed or expressive with and without the guide.
5. **Framing study for experimental data** — define how measured vortex skeletons or phase maps would be imported and compared with the canonical pinned field (roadmap).

## What is computed vs what is illustrative

**Computed / curated**

- Sampled centerlines of T(2,3), T(2,5), T(3,4), 4₁, and the Hopf link; cached parallel-transport frames.
- Curated exact invariants and protocols; numerical projected crossings, writhe, linking, curvature, length.
- Real curve–plane intersections and a complex phase field pinned at those zeros, with vortex charges.
- The exact 120 unit icosians, the 600-cell graph (720 edges, degree 12), 4D rotation, stereographic projection, and 26 × 120 = 3120 geodesic images.
- Adaptive quality, display-rate probe, live diagnostics, run archives.

**Expressive / schematic**

- Aurora sky, star field, bloom, grain, chromatic grade, core iridescence.
- Dispersion ghosts and caustic veil.
- Polarization hoops and OAM strands: placed on computed frames, but schematic overlays, not a solved Stokes or OAM spectrum.
- Poincaré plasma orb, aura, and glass dodecahedron. The dodecahedron is a flat proxy for the spherical fundamental domain, not the solved spherical cell decomposition.

**Deliberate limits**

- Not a Maxwell or Helmholtz solver. No beam propagation, polarization evolution, material response, or physical units.
- The phase slice and scan use the reference embedding. X/Y/Z/W deform the rendered tube and overlays but do not rebuild the slice field.
- Numerical values are finite-sampling estimates and are labelled as such. Invariants and 600-cell facts are tested in `tests/run.mjs`.
- `paper.html` is a concept paper shipped with the software. It is not peer reviewed.
- The LaTeX source is included; no PDF is bundled.

## Project structure

```text
index.html                 app shell (canvas, HUD, console, modals)
paper.html                 arXiv-style concept paper
src/main.js                wiring: state, actions, scan, hooks, window.lightlab
src/styles.css             app styling (dark glass HUD, responsive)
src/paper.css, paper.js    paper styling and reading progress/TOC
src/core/
  topology.js              curves, frames, length, curvature, Gauss writhe/linking, crossings, lift4D
  specimens.js             catalogue, invariants, protocols, measure/aliases
  poincare.js              120 icosians, 600-cell, 4D rotation, stereographic projection, geodesics
  field-slice.js           curve–plane intersections, pinned complex field, vortex charges
  lab-state.js             palettes, dimensions, params, quality profiles, store, helpers
  agent.js                 deterministic command parser, formatter, window API factory
src/scene/
  LabScene.js              renderer, composer, auto quality, camera, subject switching
  shaders.js               shared GLSL chunks, shared uniforms, grade shader
  background.js            baked aurora sky + star field
  knot-layer.js            vortex tubes, ghosts, particles, rings, OAM, veil, phase slide
  poincare-layer.js        plasma orb, dodecahedron proxy, 600-cell, geodesic points
src/ui/app.js              DOM rendering, input, modals, agent console, boot
tests/run.mjs              headless checks (Node assert)
public/paper/              figure JPEGs + LightLab.tex
docs/                      architecture, experiments, agent/API reference
public/favicon.svg
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on `0.0.0.0:3000`. |
| `npm run build` | Production build into `dist/` (app + paper multipage). |
| `npm run preview` | Serve `dist/` on `0.0.0.0:4173`. |
| `npm test` / `npm run check` | Headless math-core and agent checks. |

The Vite base is `./`, so `dist/` works under a subpath such as GitHub Pages project pages. `paper.html` links to `./paper/LightLab.tex`, which Vite copies from `public/`.

## Deploying to GitHub Pages

The site is live at <https://boogercheeseonrye.github.io/LightLab/>. The workflow at [.github/workflows/pages.yml](./.github/workflows/pages.yml) deploys it on every push to `main` (or by manual dispatch). GitHub Pages uses **GitHub Actions** as its source. The workflow runs `npm ci`, `npm test`, `npm run build`, and deploys `dist/`. The site is fully static; no server or secrets are needed.

## Verification status

- `npm test`: 33 checks pass (math core: icosians, 600-cell, geodesics, specimen measurements, slice zeros/charges; state helpers; agent parser with a stub store).
- `npm run build`: passes; emits app and paper entries.
- Browser checks during development: boot completes, no WebGL/console errors in the tested flows, specimen switching, dimension toggles, agent console commands, slice scan, and the run-file download event were exercised; the paper page was loaded and inspected.
- **Not checked:** 120+ fps on real GPU hardware, Firefox/Safari, physical phones, screen readers, and the LaTeX compile (no TeX installation was available; source is provided).

## License

Code: [MIT](./LICENSE). Paper and figures: CC BY 4.0. References point to the published literature; check a current database before citing 2026 items.
