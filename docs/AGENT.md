# Agent and API reference

LightLab has a deterministic automation surface. There is no language model, no network request, and no hidden second state. The in-app agent console, `window.lightlab`, and the headless tests all use the same parser and actions.

- **In-app:** press `A` (or `Ctrl/⌘ K`), or click **Agent**. Type a command and press Enter. Multiple commands can be chained with `;`.
- **From a script:** open DevTools and call `window.lightlab.command('...')`, or the typed methods below.
- **From a test:** import `createAgent` from `src/core/agent.js` and pass a state getter and an actions object. See `tests/run.mjs` for the stub-store harness.

Every command returns `{ ok, lines, data }`. Successful commands may return data (measurements, status, snapshots); failed commands return `ok: false` and a specific message. Commands issued via `window.lightlab` are tagged as `api` in the lab log; commands from the console are tagged as `agent`. Human clicks are tagged as `ui`.

## Command grammar

Whitespace is flexible, command keywords are case-insensitive, and a command string is split on `;` or newlines. A leading/trailing space is ignored. Empty input is a no-op (`ok: true`).

### Open a specimen

```text
open <specimen>
```

Aliases for the verb: `show`, `switch`, `load`, `subject`, `specimen`, `go`. With no argument, prints the current specimen. A bare specimen name (for example `trefoil` or `poincare`) also opens it, as long as it is not confused with a verb.

| Id | Other accepted names |
| --- | --- |
| `trefoil` | trefoil, T(2,3), `3_1`, `31` |
| `cinquefoil` | cinquefoil, T(2,5), `5_1`, `51` |
| `t34` | t34, T(3,4), fiber, 8_19, 819 |
| `figure8` | figure8, figure-eight, figure eight, 4_1, 41 |
| `hopf` | hopf, hopf link, Hopf link, L2a1 |
| `poincare` | poincare, poincaré, S³/I*, homology sphere, dodecahedral |

(Diacritics are removed and spaces, underscores, and hyphens are ignored when resolving names.)

Opening a specimen resets `sliceZ` to 0, selects the specimen's default palette, recomputes its measurement, and recentres the camera if it is already open.

### Dimensions

```text
on <dimension>
off <dimension>
toggle <dimension>
```

Verbs: `on`, `enable`, `show` (true); `off`, `disable`, `hide` (false); `toggle`. You can also write `set <dimension> on|off`.

| Id | Symbol | Aliases | Poincaré |
| --- | --- | --- | --- |
| `x` | X | x | yes |
| `y` | Y | y | yes |
| `z` | Z | z | yes |
| `w` | W | w, 4d, fourth | yes |
| `t` | T | t, time | yes |
| `phase` | φ | phase, phi, φ | no |
| `polarization` | S | polarization, pol, stokes, s | no |
| `spectrum` | λ | spectrum, spectral, wavelength, lambda, λ | no |
| `oam` | ℓ | oam, orbital, angular, l, ℓ | no |
| `topology` | τ | topology, topo, tau, τ, veil | yes |

For Poincaré, `on phase`, `on polarization`, `on spectrum`, and `on oam` fail with a message explaining that they apply to vortex specimens only. `play` automatically turns T on if it is off.

### Set values

```text
set <key> <value>
```

The `set` key is matched case-insensitively.

| Key | Accepted values | Notes |
| --- | --- | --- |
| `flow` (aliases `speed`, `timescale`) | 0–2, step 0.01 | Time scale. Clamped. |
| `turbulence` (alias `turb`) | 0–1 | Particle/veil curl for vortex specimens; geodesic wobble for Poincaré. Never edits a centerline or invariant. |
| `lift` (aliases `wlift`, `amplitude`) | 0–0.9 | W lift amplitude for vortex specimens. Rejected on Poincaré (W drives 4D rotation there instead). |
| `slice` (aliases `slicez`, `plane`, `zplane`) | −1.3–1.3 | Phase slice height. Rejected on Poincaré. |
| `oam` (aliases `ell`, `l`) | 1–6 integer | OAM winding index. Rejected on Poincaré. |
| `bloom` (alias `glow`) | 0–1.8 | HDR glow strength. Applies to both modes. |
| `palette` (aliases `colors`, `colour`, `color`, `colours`, `pallete`) | 1–6 or id/name prefix (`ion`, `solar`, `abyss`, `rose`, `ember`, `ice`) | Palette numbers are 1-based in commands. |
| `quality` (alias `perf`) | `auto`, `ultra`, `high`, `balanced`, `battery` | Switching to Auto resets its tier to the screen default. |
| `target` (aliases `fps`, `targetfps`) | 24–360 integer | Suggested: 60, 90, 120, 144, 240. Rounds. |
| `orbit` (aliases `autorotate`, `rotate`) | on/off/true/false/1/0/yes/no/enable/disable/play/pause | Auto-orbit. |
| `playing` (aliases `play`, `time`) | same booleans | `play on` runs time; `play off` pauses. |
| any dimension id | same booleans | Equivalent to `set <dim> on|off`. |

Clamping: parameters are clamped to their ranges by `clampParam`; for example `set flow 9` becomes 2, and `set oam 6.7` becomes 6 (integer step). If a value is unchanged, the action is a no-op.

### Playback and orbit

```text
play | run | resume | start
pause | stop | freeze
orbit [on|off]
```

`play` turns T on if needed and starts the clock. `pause` freezes the flow clock; rendering continues. `orbit` with no argument toggles.

### Measure, scan, export

```text
measure | check | analyse | analyze
scan | sweep
snapshot | save | export
```

- **measure** recomputes the measurement for the current specimen and returns it in `data`.
- **scan** starts a 21-cut phase-slice sweep (z = −1.05 to +1.05, 115 ms per step). It is rejected for Poincaré and when a scan is already running. Watch the slice readout or the log for the completion message. The plane returns to its starting height. The scan is asynchronous relative to the command return (`ok: true` means started, not finished). `window.lightlab.cancelScan()` stops it early and restores the starting height.
- **snapshot** builds and downloads a JSON archive and returns `{ filename, bytes, data }` (the in-page download is triggered; the data is also returned synchronously).

### Reset and status

```text
reset | reload
status | state
```

`reset` restores default dimensions and parameters for the current specimen, sets the default palette, starts playing, resets the flow clock, and recomputes the measurement.

`status` returns a short human summary: specimen, kind, active dimension count and names, quality, target, playing/frozen state, palette name, slice z, and flow. Its `data` contains subject, dimensions, quality, and targetFps.

### Help, guide, paper

```text
help | ?
guide | tour | docs | documentation
paper | preprint | arxiv
```

- `help` lists the commands; its `data` is the structured command table used by `window.lightlab.catalogue.commands`.
- `guide` opens the in-app quick guide modal.
- `paper` navigates to `paper.html` (or the current directory's paper page).

### Unknown input

Unknown verbs, dimensions, settings, specimens, or non-numeric parameter values return `ok: false` with a specific message. For example:

```text
> set phase maybe
Value for phase must be a number.
> open nope
Unknown specimen "nope". Try: trefoil, cinquefoil, t34, figure8, hopf, poincare.
> on poincare
Opened Poincaré homology sphere S³/I*.
> on phase
Phase applies to vortex specimens only. Open trefoil, cinquefoil, t34, figure8, or hopf to use it.
```

## `window.lightlab` API

`window.lightlab` is created after the store, actions, and agent exist. The scene starts asynchronously; use `window.lightlab.isReady()` or wait for the boot overlay to finish before relying on `diagnostics()`.

| Member | Returns | Notes |
| --- | --- | --- |
| `version` | `"1.0.0"` | Matches `LAB_VERSION`. |
| `state` (getter) | deep-cloned state | Safe to keep; does not expose live references. |
| `command(cmd)` | `{ ok, lines, data }` | Same parser as the agent console; source `api`. |
| `open(id)` | `{ ok, subject }` or `{ ok:false, error }` | Resolves aliases/symbols. |
| `dimension(id, on)` | `{ ok, dimension, on }` or `{ ok:false, error }` | Accepts dimension aliases. Rejects inapplicable controls. |
| `param(key, value)` | `{ ok, param, value }` or `{ ok:false, error }` | Accepts param aliases; clamps value. |
| `palette(value)` | `{ ok, palette }` or `{ ok:false, error }` | `value` follows the same 1-based/name rules as the command; returns the zero-based index. |
| `play()` / `pause()` | `{ ok, playing }` | Play turns T on when needed. |
| `reset()` | `{ ok }` | Resets the current specimen. |
| `measure()` | measurement object | Same object stored in `state.measurement`. |
| `scan()` | `{ ok }` or `{ ok:false, error }` | Starts the scan; rejected for Poincaré. |
| `snapshot()` | `{ ok, filename, bytes, data }` | Builds the archive and triggers download. |
| `help()` | `{ ok, lines, data }` | Same as `command('help')`. |
| `diagnostics()` | object or `null` | Live performance, render, and subject diagnostics. |
| `isReady()` | boolean | True after the renderer and initial subject have loaded. |
| `recenter()` | `{ ok: true }` | Glides the camera back to the specimen view. |
| `cancelScan()` | `{ ok: true }` | Stops an active scan and restores its starting slice height. |
| `closeModals()` | `{ ok: true }` | Closes the agent and guide modals. |
| `catalogue` | object | Read-only metadata: specimens, dimensions, palettes (with 1-based `index`), quality options, FPS targets, command help, parameter ranges. |

### Diagnostics shape

`diagnostics()` returns the live `qualityInfo()` plus render data. Fields include:

```js
{
  mode: 'auto' | 'ultra' | 'high' | 'balanced' | 'battery',
  effective: 'high',        // effective tier in use
  label: 'High',
  dpr: 1.5,                 // actual device-pixel ratio after tier cap and auto resolution
  displayHz: 60,            // measured display rate
  targetFps: 120,
  effectiveTarget: 60,      // min(targetFps, displayHz) in auto; targetFps in manual
  autoTier: 'high',
  resScale: 1,              // auto resolution multiplier (1 down to 0.5); 1 in manual
  fps: 58.4,
  frameMs: 17.12,
  drawCalls: 29,
  triangles: 33020,
  points: 3500,
  lines: 4,
  glVersion: 'WebGL 2.0 ...',
  glRenderer: 'ANGLE (...)',
  subject: 'trefoil',
  flowTime: 12.34
}
```

`fps` and `frameMs` are computed from rAF intervals over 0.5 s windows and updated through the performance callback; immediately after start they may be 0 until the first window completes. `flowTime` advances only when `playing && dimensions.t` (and is clamped to 0.05 s per frame).

## Examples

### Console session

```text
open trefoil; on phase; on w; set lift 0.7; set palette 2; set quality high; measure; status
open poincare; on w; on topology; set palette 3; set quality high; measure
scan
```

### Browser console / script

```js
// Set up a reproducible view and capture an archive.
const lab = window.lightlab;
lab.open('cinquefoil');
lab.command('on phase; on polarization; on w; set lift 0.6; set flow 0.5; set quality high');
lab.param('slice', 0.2);
lab.pause();
const m = lab.measure();
const run = lab.snapshot();
console.log(m.projectedCrossings, run.data.format);

// Read diagnostics after a few seconds.
setTimeout(() => console.log(lab.diagnostics()), 3000);

// Listen to state changes by polling or by reading lab.state:
setInterval(() => {
  const s = lab.state;
  document.title = `${s.subject} · ${Object.values(s.dimensions).filter(Boolean).length}/10`;
}, 1000);
```

### Async scan

```js
const lab = window.lightlab;
lab.open('trefoil');
lab.command('on phase; set quality high; set slice 0');
lab.scan();
// Poll until the scan object clears and the slice has returned to its start.
const t = setInterval(() => {
  const s = lab.state;
  if (s.scan === null) {
    clearInterval(t);
    console.log(s.log.at(-1).text); // "Slice scan complete: ..."
  }
}, 150);
```

The log entry text is the completion summary. In a representative trefoil run it reads: `Slice scan complete: 7 of 21 cuts contained phase zeros; max 6 at z = -0.32.` The exact counts depend on the slice range and reference curves; the 21 cuts and 115 ms step are fixed.

### Generate a gallery of runs

```js
const lab = window.lightlab;
const subjects = ['trefoil', 'cinquefoil', 't34', 'figure8', 'hopf', 'poincare'];
const out = [];
for (const id of subjects) {
  const open = lab.open(id);
  if (!open.ok) continue;
  lab.command('set quality balanced; pause');
  const run = lab.snapshot(); // keep run.data; disable downloads with a wrapper if needed
  out.push({ id, format: run.data.format, measurement: run.data.measurement });
}
console.log(out);
```

Note: `snapshot()` triggers a browser download each time. For a large gallery, build the payload with the same fields or call it at a reasonable rate; the browser may block rapid repeated downloads.

## Run archive format

Filename: `lightlab-<specimen>-<timestamp>.json`, with colons and dots in the ISO timestamp replaced by hyphens. Top-level fields of `lightlab/run@1`:

| Field | Content |
| --- | --- |
| `format` | Always `"lightlab/run@1"`. |
| `version`, `date` | Lab version (`"1.0.0"`) and release date (`"2026-12-20"`). |
| `createdAt` | ISO timestamp of the snapshot. |
| `software` | `{ name: "LightLab", version, generator: "browser WebGL lab" }`. |
| `specimen` | `{ id, name, symbol, kind, mode, tag, invariants, protocol }`. |
| `state` | `{ subject, playing, dimensions, params, quality, targetFps }`. |
| `activeDimensions` | Count of true dimension switches. |
| `measurement` | Fresh result of `measureSpecimen(subject)` at snapshot time. |
| `slice` | For vortex specimens: `{ zeroCount, chargeSum, sliceZ, fieldSize }` for the current plane. `null` for Poincaré or before a field exists. |
| `render` | `{ fps, frameMs, effectiveQuality, dpr, displayHz, drawCalls, triangles, glRenderer, glVersion }` or `null` if the scene is unavailable. |
| `log` | Last up-to-40 log entries `{ at, kind, text }`. |

### Measurement shapes

Vortex specimen (`kind: "knot"` or `"link"`):

```js
{
  kind, id, name, symbol, components,
  length,              // dimensionless sampled length
  curvatureDeg,        // total curvature in degrees
  writhe,              // Gauss double-sum estimate (knots)
  linking,             // array of estimates (links; length C(components, 2))
  projectionCrossings, // counted in the lab's reference projection
  bestProjections,     // optional projection diagnostics from topology module
  samples,             // sample count used
  invariants           // curated exact values/protocol metadata
}
```

Poincaré (`kind: "manifold"`):

```js
{
  kind: "manifold", id: "poincare", name, symbol, components: 1,
  groupOrder: 120, h1: 0, volume: Math.PI ** 2 / 60,
  twistDeg: 36, geodesicImages: 3120, geodesicSeeds: 26,
  skeleton: { vertices: 120, edges: 720, cells: 600, degree: 12, faces: 1200 },
  invariants
}
```

(Exact key presence: inspect `window.lightlab.measure()` or a saved run; extra keys may be added in later versions and `version` records the release.)

### Replay

The archive is designed for state replay, not pixel replay. To reproduce a run:

1. Restore `specimen.id`.
2. Apply `state.dimensions`, `state.params`, `state.quality`, `state.targetFps`, and `state.playing` (or issue the equivalent commands in order).
3. Measure again and compare `measurement`, `slice`, and the numerical state fields.
4. Treat `render`, `createdAt`, log timestamps, and display-dependent `quality`/`dpr`/`fps` fields as diagnostics that may legitimately differ between machines. If the archived quality was `auto`, the tier actually used is recorded in `render.effectiveQuality`; for deterministic visual comparisons prefer a manual tier such as `high`.

## Determinism notes

- The command parser is pure apart from calling actions and reading state. It never uses randomness or the network.
- Geometry curves and particle seeds use fixed seeds; camera auto-orbit and flow time depend on elapsed frames, so pause before capturing stills or comparisons.
- The Poincaré geodesic seeds use a fixed seed (`20261220`); group elements and the 600-cell are exact.
- Automatic quality is stateful by design (it depends on measured frame time). For a deterministic replay, set a manual quality tier and target.

## Extending the surface

- **New command:** add parsing in `runOne` (or a helper) in `src/core/agent.js`, call an existing or new action, add the command to `COMMAND_HELP`, update `tests/run.mjs` stub-harness expectations, and document it here and in `llms.txt`.
- **New API method:** add it to `createWindowApi` in `src/core/agent.js` (or as an extra in `src/main.js`), keep the return shape `{ ok, ... }` or `{ ok: false, error }`, and test it.
- **New archive field:** keep existing fields stable, update `format` only for breaking changes (for example `lightlab/run@2`), and document the field in this file and the paper appendix.
