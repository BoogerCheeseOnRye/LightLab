# LightLab architecture

This note explains how LightLab is put together, where state lives, how the frame budget works, and which boundaries are intentional. For task recipes see [EXPERIMENTS.md](./EXPERIMENTS.md); for the command/API reference see [AGENT.md](./AGENT.md).

## 1. Runtime and build

- **Stack:** Vite 8, Three.js r187, WebGL2, plain ES modules. No React, no backend, no telemetry.
- **Fonts:** Space Grotesk Variable, JetBrains Mono Variable, Newsreader Variable, Instrument Serif (self-hosted via `@fontsource`).
- **Entries:** `index.html` (app) and `paper.html` (concept paper). Both are built by Vite with `base: './'`.
- **Public assets:** `public/favicon.svg`, `public/paper/fig-*.jpg`, `public/paper/LightLab.tex`.
- **Node usage:** tests import `src/core/*` directly. Nothing in `src/core` touches the DOM or Three.js except the window API factory in `agent.js`, which only closes over injected actions.

## 2. Module map and data flow

```text
       user clicks / keys               agent console / window.lightlab
               │                                      │
               ▼                                      ▼
          src/ui/app.js  ──────►  actions (src/main.js)  ◄──── src/core/agent.js (parser)
                                        │
                                        ▼
                               store (src/core/lab-state.js)
                                        │  subscribe(state, changedKeys, meta)
                              ┌─────────┴──────────┐
                              ▼                    ▼
                    src/ui/app.js render     src/scene/LabScene.js
                    (HUD, panels, log)        (renderer, layers, quality)
```

### Store

`createStore(initialState)` is a tiny synchronous store. `set(patch, meta)` shallow-merges the patch, computes the changed top-level keys, and calls each listener with `(nextState, changedSet, meta)`. Listener iteration is safe against unsubscribe during a callback, and listener exceptions are caught and logged. There is no middleware.

State shape (from `createInitialState()`):

```js
{
  subject: 'trefoil',
  playing: true,
  dimensions: { x, y, z, w, t, phase, polarization, spectrum, oam, topology },
  params: { flow, turbulence, lift, sliceZ, oam, bloom, autoOrbit, palette },
  quality: 'auto',            // auto | ultra | high | balanced | battery
  targetFps: 120,
  scan: null,                 // { active, index, total, z, progress } during a scan
  measurement: { ... },       // result of measureSpecimen(subject)
  log: [ { at, kind, text } ] // capped at 40 entries
}
```

`params.palette` is a **zero-based** index into `PALETTES`. The UI swatches, state, and URL parameter resolution all use zero-based indices internally. Only user-facing palette names/commands use 1-based numbers (`set palette 2` = Solar bloom = index 1).

### Actions

All mutations go through the `actions` object in `src/main.js`: `open`, `setDimension`, `setParam`, `setPalette`, `setQuality`, `setTargetFps`, `setOrbit`, `play`, `pause`, `reset`, `measure`, `scan`, `snapshot`, `openGuide`, `openPaper`. UI, agent, and API call these same methods. Actions validate input and return `{ ok }` or `{ error }`; errors from agent/API paths are propagated to the caller.

Logging is done after the state change returns (not inside store listeners), to avoid nested store updates. The one exception is automatic quality changes, which use `queueMicrotask` in the `onQualityChange` hook before pushing a log line.

### Subject switching

`actions.open(id)` resolves aliases, cancels an active scan silently, sets `subject`, resets dimensions to the defaults for the target mode (vortex: 7 / 10 active; Poincaré: X, Y, Z, T, and topology on; W off; φ, S, λ, and ℓ off), zeroes `sliceZ`, applies the specimen's default palette, updates measurement and scan, and logs. If the same specimen is selected again it recenters the camera and logs that instead. `LabScene.handleStoreChange` reacts to `subject` by loading the new specimen and starting a camera glide.

## 3. Scene and rendering pipeline

`LabScene` owns:

- `THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' })`
- ACES Filmic tone mapping at exposure 1.06 and sRGB output colour space.
- A 36° perspective camera with damped `OrbitControls` (no panning; distance 2.3–11.5).
- `EffectComposer` with `RenderPass → UnrealBloomPass → Grade ShaderPass → SMAAPass → OutputPass`.
- `vortexRoot` and `poincareRoot` groups; only one subject layer exists at a time.

### Post-processing

- `UnrealBloomPass`: strength `0.32 × params.bloom`, radius 0.46 (0.58 in Poincaré mode), threshold 0.86.
- `GradeShader` (in `shaders.js`): radial chromatic offset, luma-preserving saturation 1.04, vignette 0.4, animated fine grain 0.016. Operates before SMAA and OutputPass.
- `SMAAPass`: enabled by the quality profile (High/Ultra only).
- `OutputPass`: applies the renderer's tone mapping and sRGB conversion.

### Shared uniforms

`makeSharedUniforms(palette)` creates `uTime` (flow clock, NOT wall time), `uFlow`, `uPixelRatio`, palette colours `uC1..uC4`, background colours `uBg0..uBg2`. Materials share these objects by reference, so one uniform update reaches every layer. `applySharedPalette` updates colours in place and triggers background rebake, star recolour, and layer palette updates.

### Aurora background and stars

`createBackground(renderer, shared)` bakes an equirectangular 1024×512 texture once per palette. The bake shader uses periodic domain warping and three-octave value-noise FBM over the sphere direction. The runtime sphere samples the baked map with a slow rotation and a subtle horizon breathe, costing one texture read per pixel. `createStarfield` builds 840 additive points with palette-derived colours stored in a closure so palette changes do not regenerate random positions.

Background colour values are stored linearly (they are dark by construction), and the baked target has no colour-space conversion. This is intentional: the output pass handles display conversion at the end.

## 4. Vortex layer (`knot-layer.js`)

Built when a vortex specimen opens. `curves` come from `getSpecimenCurves(id)` (cached sampled closed curves). The layer contains:

- **Core tube:** `TubeGeometry` with phase-coloured shader (iridescent bands, micro ripples, Fresnel rim, specular). `renderOrder 1`.
- **Halo:** additive back-face tube at 2.7× radius, rim-weighted. `renderOrder 0`.
- **Dispersion ghosts:** three additive meshes sharing one lower-resolution ghost tube geometry per component, tinted rose/green/blue and offset in the vertex shader. Visibility follows the spectrum dimension and tier `ghostCount`.
- **GPU flow particles:** `Points` (up to 2800 per component) whose vertex shader samples position and tangent `DataTexture`s (Float RGBA, nearest filtered) along the curve, then adds helical lane offsets, turbulence curl, W lift, and axis scaling. No per-frame CPU particle update. `renderOrder 4`.
- **Phase slice:** a 3.8×3.8 transparent plane using normal blending. Texture is RGBA8 packed as R = phase (0..1), G = sqrt(amplitude), B = amplitude. Shader draws dark glass, iso-phase fringes, a rim line, and exact vortex markers from a uniform array of up to 16 zero positions; unused slots are filled with `(10, 10)`. `renderOrder 2`.
- **Caustic veil:** ribbon around each component built from curve frames with periodic 1-octave noise and vein bands; additive, low alpha. Visibility follows topology. `renderOrder 1`.
- **Polarization rings:** `InstancedMesh` of a 5×28 torus (46 instances per component), matrices recomputed on the CPU from frames with a spin and pulse. Visibility follows polarization. `renderOrder 5`.
- **OAM helixes:** three `Line` objects per component, 300 segments each, recomputed on CPU from frames with winding ℓ and time. Visibility follows OAM. `renderOrder 5`.

### Geometry scaling

`applyGeometry(profile)` builds tube geometry per quality tier the first time a tier is seen and disposes the previous tier's geometries. Segment counts:

- Core: `max(72, round(baseTubular × tubeScale))` segments, `coreRadial` radial segments. `baseTubular` is 780 for single knots and 470 for the Hopf link components.
- Halo: `max(56, round(baseTubular × haloScale))`, `haloRadial`.
- Ghost: `max(48, round(baseTubular × ghostScale))`, `ghostRadial`, one geometry shared by the three ghost meshes per component.

Changing quality triggers a geometry rebuild. The CPU cost is small (tens of ms) and happens on manual/auto tier changes, not per frame. If the tier is unchanged, `applyGeometry` returns immediately.

### W lift and axis projection

The same transformation is implemented in GLSL (KNOT_VERTEX, VEIL_VERTEX, PARTICLE_VERTEX) and in CPU (`deform()` for rings and OAM lines):

```text
w = wOn * lift * sin(4π s + wPhase)
x' = (x cos θ − w sin θ) * sx
y' = y * sy
z' = z * sz
```

`s` is the curve parameter 0..1 along a component (UV.x for tubes/veil, arc seed for particles). θ (`wAngle`) and phase advance with flow time. Axis switches set scale to 1 or a tiny 0.0001 to collapse the subject into a plane. Note: collapsing an axis by scaling can produce degenerate normals; a tiny epsilon is added in shaders. This is a visual projection, not a lower-dimensional physics model.

### Field updates and throttling

`LabScene.refreshSliceField(z, state)` calls `knotLayer.updateField(z, fieldSize)` and stores `lastFieldBuild`. On a `params` change that alters `sliceZ`, `handleStoreChange` sets `pendingSliceZ` and `sliceDirty`; the frame loop rebuilds when at least 55 ms have passed since the last build. This avoids rebuilding the field on every pointer-move event and during scan steps faster than the throttle. `updateField` reports `{ zeroCount, chargeSum, sliceZ, fieldSize }` through `onFieldInfo`.

The slice field is computed from the **reference curves**, not from the W-lifted/projected rendering. This is a known boundary.

## 5. Poincaré layer (`poincare-layer.js`)

`PoincareLayer` is created lazily on first use and reuses the same shared uniforms.

- **Orb:** sphere radius 1.02, 96×64 segments. Fragment shader uses six 5-fold icosahedral axes to form an interference pattern, with ridges, veins, Fresnel rim, and a small W-dependent term. Expressive.
- **Aura:** radius 1.3 additive back-face shell. Expressive.
- **Dodecahedron proxy:** `DodecahedronGeometry(1.5, 0)` with additive faces and `EdgesGeometry` lines. Flat proxy, expressive/schematic.
- **600-cell skeleton:** 120 points transformed each tick by a 4D rotation and projected with `skeletonPositions`. 720 edges are written into a dynamic `LineSegments` buffer whenever the angle changes by ≥ 1e-5 rad (or W changes). Line opacity and point alpha depend on W. Exact graph object.
- **Geodesic images:** 3120 additive points with attributes for seed quaternion, tangent, group element, and seeds. The vertex shader evolves each point by the quaternion exponential, multiplies by its group element, applies a 4D rotation (XW then YZ) and stereographic projection with a denominator floor of 0.26. `setQuality` adjusts draw range. Computed points from exact group elements and seeds.

X/Y/Z switches scale `world`. W drives rotation angles and opacities. τ toggles `structure` (dodecahedron, skeleton, geodesics). T and flow drive the shared clock; turbulence adds geodesic wobble; bloom and flow are the other accepted parameters. Phase, polarization, spectrum, and OAM are blocked at the state-action level for this specimen; the layer does not respond to them.

## 6. Performance and adaptive quality

### Display probe

`measureDisplayHz()` runs a render-free rAF probe for up to ~0.9 s before the scene starts, takes the median interval, snaps to common rates (60, 75, 90, 120, 144, 165, 180, 240, 360) within 5% or 2.5 Hz, and clamps to 30–360. Reduced-motion or hidden documents report 60.

### Auto algorithm

- `autoTier` starts at `balanced` for windows narrower than 840 px, otherwise `high`; `autoMaxTier` is `high` on narrow screens and `ultra` otherwise.
- 0.5 s performance windows accumulate frame count and raw rAF interval. Windows with rawDt > 0.6 s are ignored (tab switch or breakpoint).
- `effectiveTarget = min(targetFps, displayHz)` in Auto; manual modes use `targetFps` directly.
- Bad window: raw fps < 0.82 × effectiveTarget. Good window: raw fps > 1.08 × effectiveTarget. Otherwise counters reset.
- 2 consecutive bad windows: if tier index > 0, step down one tier and reset resolution scale; else if `autoResScale > 0.5`, multiply it by 0.8 (floor 0.5) and rebuild quality.
- 12 consecutive good windows: if `autoResScale < 0.999`, multiply by 1.15 capped at 1; else if tier index < autoMax, step up one tier.
- Manual quality or switching into Auto resets tier, resolution scale, and counters; an Auto-down in quality is logged via callback. The HUD shows `Auto · Tier` and includes the resolution percentage in tooltips/perf note when below 100%.

`effectiveKey` is the tier in use; `dpr = max(0.3, min(devicePixelRatio, dprCap) × (auto ? autoResScale : 1))`. The canvas is sized by CSS to the window; `renderer.setPixelRatio` and `composer.setPixelRatio` control internal resolution.

### Things that cost

- Fullscreen post-processing passes (bloom especially) scale with pixel count.
- Tube triangle count scales with tier geometry.
- The background is texture-sample-only at runtime; the bake happens once per palette (and once at boot).
- Slice field rebuilds are CPU work on the 96²–192² grid and are throttled.
- Poincaré skeleton updates are CPU work, but only when the angle changes; with W off the angle changes very slowly.

`renderer.info.autoReset = false`, and the loop resets info before rendering each frame to report draw calls, triangles, points, and lines accurately.

### Memory and disposal

- `KnotLayer.dispose()` disposes curve textures, field texture, tier geometries, and materials/geometries in `disposables`, then clears the group.
- `PoincareLayer.dispose()` disposes all tracked resources.
- `createBackground`/`createStarfield` expose `userData.dispose()`; background rebake disposes the previous render target.
- `LabScene.dispose()` cancels the rAF loop, unsubscribes the store, removes listeners, and disposes layers, background, stars, composer, and renderer.
- The page currently creates one LabScene for its lifetime; subject switches dispose the previous vortex layer (the Poincaré layer is reused if it was created).

## 7. Deep links and query parameters

On app load, `src/main.js` reads:

| Parameter | Values | Effect |
| --- | --- | --- |
| `subject` | specimen id/alias/symbol, case-insensitive, accents ignored | Opens that specimen with its default palette and fresh measurement. |
| `palette` | 1–6 or palette id/name prefix | Overrides palette. If `subject` was given, overrides the specimen default. |
| `quality` | `auto`, `ultra`, `high`, `balanced`, `battery` | Sets initial quality mode. |
| `target` | 24–360 integer | Sets initial FPS target. |
| `w` | `1`, `true`, `on` | Turns W on. |
| `play` | `0` | Starts paused. |

Example: `./index.html?subject=poincare&w=1&quality=high&palette=3&play=0`.

These links are shareable on static hosting. Some preview proxies bootstrap authentication with a redirect that strips query parameters; that is a property of the proxy, not of LightLab.

## 8. Build and hosting

- `vite.config.js` sets `base: './'` and multipage inputs `index.html` and `paper.html`.
- `public/` is copied to the root of `dist/`, so `paper.html` references `./paper/fig-*.jpg` and `./paper/LightLab.tex` successfully in dev and in the build.
- `script src="/src/main.js"` and `/src/paper.js` are rewritten by Vite into hashed relative assets in the build.
- Fonts are bundled as woff/woff2 assets.
- The included GitHub Actions workflow runs tests and build, then deploys `dist/` to Pages. No secrets are required.

## 9. Where to change what

| Task | Files |
| --- | --- |
| Add or change a specimen | `src/core/specimens.js`, `src/core/topology.js`, `src/scene/knot-layer.js` (special cases), tests |
| Add a dimension | `src/core/lab-state.js` (DIMENSIONS, DEFAULT_DIMENSIONS, aliases), `src/scene/*`, UI hint names, tests, docs |
| Add a parameter | `src/core/lab-state.js` (PARAMS, DEFAULT_PARAMS, aliases), shaders/tick code, UI automatically renders sliders, docs |
| Change shaders or layers | `src/scene/knot-layer.js`, `src/scene/poincare-layer.js`, `src/scene/shaders.js`, `src/scene/background.js` |
| Quality tiers and geometry scaling | `QUALITY_PROFILES` in `src/core/lab-state.js` (incl. `geo`), `LabScene.applyQuality`, `KnotLayer.applyGeometry` |
| Commands or API | `src/core/agent.js`, actions in `src/main.js`, docs/AGENT.md, tests |
| UI layout/styles | `index.html`, `src/ui/app.js`, `src/styles.css` |
| Paper | `paper.html`, `src/paper.css`, `src/paper.js`, `public/paper/LightLab.tex`, `public/paper/fig-*.jpg` |
| Docs | `README.md`, `docs/*`, `llms.txt`, `PLAN.md` |
