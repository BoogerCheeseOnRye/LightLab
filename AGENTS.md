# Guide for coding agents

LightLab is a static Vite + Three.js app with a pure-JavaScript math core, a deterministic agent/API layer, and a concept paper. Read `README.md`, `docs/ARCHITECTURE.md`, and `docs/AGENT.md` before changing behaviour.

## Ground rules

1. **Keep the honesty split.** Computed/curated: centerlines, tabulated invariants, measured crossings/writhe/linking/curvature, real curve–plane intersections, pinned complex field and vortex charges, the 120 icosians, 600-cell graph, geodesic images, adaptive quality. Expressive/schematic: aurora, stars, bloom, grade, iridescence, dispersion ghosts, caustic veil, polarization rings and OAM strands (schematic overlays), plasma orb, aura, dodecahedron proxy. Do not describe an expressive layer as physics in UI, docs, or paper.
2. **Keep the Poincaré gating consistent.** Poincaré allows dimensions X, Y, Z, W, T, topology and parameters `flow`, `turbulence`, `bloom`. Phase, polarization, spectrum, OAM, `lift`, `sliceZ`, and `oam` are rejected there by UI and agent. Opening a specimen resets dimensions to mode defaults (vortex 7/10; Poincaré X/Y/Z/T/topology on, W off).
3. **Use the one action layer.** UI, agent commands, and `window.lightlab` must call the same `actions` in `src/main.js`. Do not add a hidden automation path. Commands and API calls must stay deterministic and network-free.
4. **No new backend or third-party service** unless the user explicitly asks. No telemetry, CDNs, or external fonts/models.
5. **State stores a zero-based palette index.** User-facing palette numbers are 1-based. `LabScene` reads `state.params.palette` directly as a zero-based index; do not pass it through `resolvePaletteIndex` (which is 1-based for command input).
6. **State changes and logging.** Log after `store.set` returns, not from inside a store listener, to avoid nested updates. Automatic quality hooks may defer logging with `queueMicrotask`.
7. **Slice truth.** The phase field is computed from the reference curves, not from the W-lifted/projected rendering. Keep it that way unless you also update the docs and paper boundary statements.
8. **Performance claims must be measured.** Target 120+ fps, but never claim it was reached without measurement on the stated hardware. Auto quality must remain capped to measured display rate and must log automatic changes.
9. **Preserve archive compatibility.** `lightlab/run@1` fields are documented in `docs/AGENT.md`. Add fields compatibly; bump format for breaking changes.

## Common commands

```bash
npm install
npm test                         # 33 checks; run after core/agent changes
npm run build                    # must pass for any UI/scene/paper change
npm run dev                      # dev server on 0.0.0.0:3000
npm run preview                  # serve dist/ on 0.0.0.0:4173
```

When using Vite's allowed-host setting in a preview environment, set `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` per process; do not add `allowedHosts: true` to `vite.config.js`.

## Where to make changes

- Math core: `src/core/topology.js`, `specimens.js`, `field-slice.js`, `poincare.js`; add assertions in `tests/run.mjs` when behaviour changes.
- State/controls/quality: `src/core/lab-state.js` (dimensions, params, profiles incl. `geo`, store), `src/scene/LabScene.js`, `src/scene/knot-layer.js` (`applyGeometry`, `tick`).
- Commands/API: `src/core/agent.js`, `src/main.js`; update `docs/AGENT.md`, `llms.txt`, README.
- Scene: `src/scene/*`; remember disposal for new GPU resources and `renderOrder`/transparency implications.
- UI: `index.html`, `src/ui/app.js`, `src/styles.css`; test at desktop width (≥1280), 1024×660 (panel), and narrow widths.
- Paper: `paper.html`, `src/paper.css`, `src/paper.js`, `public/paper/LightLab.tex`, `public/paper/fig-*.jpg`. Keep HTML and LaTeX content aligned; numbers in tables must match `npm test` outputs and browser checks.
- Docs: `README.md`, `docs/*.md`, `llms.txt`, `PLAN.md`.

## Verification checklist

- [ ] `npm test` passes (or update the expected count everywhere it is stated: README, AGENT.md, paper, llms.txt, tests output).
- [ ] `npm run build` passes.
- [ ] If scene/UI/paper changed: load the dev server in a browser, check console/WebGL errors, boot completion, and the changed interaction.
- [ ] Check screenshots visually before claiming appearance; report what was not viewed or not measured.
- [ ] Performance: distinguish target from measurement; note environment if testing in the cloud preview (software-like WebGL).
- [ ] No secrets or keys in files or logs; no `.secmesh-ref/` reference clone committed; no `window.__llScene` debug global left in `src/main.js`.

## Known state of checks

- Headless: 33 passing checks at v1.0.0.
- Browser-verified during development: boot, no console/WebGL errors in tested flows, specimen switching, dimension toggles, agent console commands, slice scan, run download event, paper page.
- Not verified: 120+ fps on real GPU hardware, Firefox/Safari, physical phones, screen readers, LaTeX compilation.
