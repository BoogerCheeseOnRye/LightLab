# LightLab experiments

This guide contains five protocols that work in LightLab v1.0.0, plus notes on what to record and how to read the results. Each protocol lists a UI route and an equivalent agent script. The agent console accepts semicolon-separated commands; the same actions are available through `window.lightlab` (see [AGENT.md](./AGENT.md)).

## Recording a run

Press **Save run** (or run `snapshot`) to download `lightlab-<specimen>-<timestamp>.json`. The archive includes the specimen, full state, active dimension count, fresh measurement, current slice information (for vortex specimens), render diagnostics, and the log. See [AGENT.md](./AGENT.md#run-archive-format) for the schema.

For repeatable comparisons:

1. Note the LightLab version (`window.lightlab.version`) and browser.
2. Start from **Reset** or a deep link so the initial state is known.
3. Record which parts were driven by you and which by the agent; the log tags agent/API actions.
4. Remember that archives record state, not pixels or random particle phases. Frame rate and draw calls will differ between machines; compare numerical fields when comparing runs.

## E1. Slice calibration and vortex census

**Question.** Does the phase slice really carry the curve–plane intersections, and how does the number of zeros change as the plane moves through the knot?

**Route A (UI).**

1. Open **Trefoil** (or Cinquefoil, Fiber knot, Figure-eight, Hopf link).
2. Keep **φ** on. Hover the phase plane and note the bright markers. At `z = 0`, the trefoil readout shows `6 phase zeros · total charge +6`.
3. Drag **Phase slice z** through a full sweep. The readout updates the zero count and total charge. Watch the markers converge on the curve–plane crossings.
4. Press **Slice scan**. Watch the readout step through 21 cuts from z = −1.05 to +1.05. When the scan ends, the plane returns to its starting height and a toast reports how many cuts contained zeros and the maximum count. The log keeps the summary.

**Route B (agent).**

```text
open trefoil; on phase; set quality high; set slice 0; measure; scan; status
```

The scan runs in the live page; wait for the toast/log line before taking the next action. To cancel a scan programmatically, call `window.lightlab.cancelScan()` (this restores the starting slice height).

**What to record.** Specimen, quality tier (field grid size depends on it), starting z, the summary line, and the current slice readout. For a table of cuts, run `window.lightlab.param('slice', z)` step by step and read `window.lightlab.state` or the slice readout; the `slice` block in a saved run has the current cut's zero count and charge sum.

**Expected checks.**

- At `z = 0`, zero count = real curve–plane intersection count (verified by `npm test` for all five vortex specimens): trefoil 6, cinquefoil 10, fiber knot 8, figure-eight 8, Hopf link 4.
- Every zero has charge `+1`, so total charge = zero count.
- Outside the curve, at `z = 1.28`, the count is `0` for every specimen.
- During a scan, the zero count changes only when the plane passes a critical height of the reference curve.
- Representative trefoil scan with default sampling: 21 cuts, 7 cuts contained zeros, maximum 6 zeros at z ≈ −0.32.

**Pitfalls and notes.**

- Zero counts are larger than crossing numbers because a plane can cut the same knot several times.
- The field is rebuilt at the quality tier's grid size (96² Battery up to 192² Ultra). Coarser grids can shift the exact reading slightly near a critical height, but the zero/charge identity still holds for the grid used.
- The phase slice and scan use the **reference curves**. If X, Y, Z, or W are on, the rendered tube is deformed, but the slice field is not. Turn X, Y, Z, W off for the cleanest visual match between the tube and the plane.

## E2. Invariant census across projections and lift

**Question.** Which properties of a knot survive projection and 4D lift, and which are only presentation?

**Steps.** Open a vortex specimen. Press **Measure now** and note the values (projected crossings, writhe/linking, curvature, components). Then:

1. Turn **X** off; observe the scene flatten into YZ. Turn it back on and repeat for **Y** and **Z**.
2. Turn **W** on, drag **W lift** from 0 to 0.9. Watch the tube twist in and out of the display plane and the lift phase run along the curve.
3. Toggle **S** (polarization rings) and **ℓ** (OAM strands) and change **OAM index ℓ** from 1 to 6.
4. Press **Measure now** again. Compare the values.

**Agent script.**

```text
open t34; off x; off y; off z; on x; on y; on z; measure
on w; set lift 0.9; set flow 0.5; on polarization; on oam; set oam 5; measure
```

**Expected observations.**

- The measurement is computed from the reference sampled curve. The curated topological type and the numerical invariants do not change when the view is projected, lifted, recoloured, or animated. Only the presentation changes.
- X/Y/Z off is a scale projection, so the on-screen shape changes dramatically; normals are protected by an epsilon in the shaders, and lighting may look compressed when an axis is collapsed.
- W adds a fourth coordinate; the lift phase advances with the flow clock. Pausing freezes the lift phase and rotation.
- Polarization hoops are schematic hoops aligned to computed frames. OAM strands are schematic helixes with winding ℓ; changing ℓ does not alter the measurement.
- With W on, the rendered tube no longer coincides with the phase slice if φ is also on. Mention this in any comparison; it is a deliberate boundary of the current model.

**What to record.** Before/after measurements (identical is expected), screenshots or notes on visual differences, dimension states, lift value, palette. A saved run captures the state and measurement.

## E3. Poincaré geodesic and group orbits

**Question.** How do the 120 images of a geodesic flow on S³ look under 4D rotation and stereographic projection, and how does the exact 600-cell skeleton sit around the expressive orb?

**Steps.**

1. Open **Poincaré homology sphere** from the rail. Notice that φ, S, λ, and ℓ are disabled, while X, Y, Z, W, T, and τ remain available. The default palette is Abyssal jade.
2. Press **Measure now**. Read the manifold facts. The HUD shows `π₁ order 120`, `H₁ = 0`, volume `0.16449`, and the 600-cell counts.
3. Turn **W** on. The skeleton and geodesic cloud begin to rotate in 4D before projection; opacity rises; the orb picks up a small W-dependent term.
4. Adjust **Flow** between 0 and 2×. Pause and orbit with the mouse to inspect the three nested objects: the plasma orb, the translucent dodecahedron proxy, and the 600-cell wireframe with its geodesic points.
5. Turn **τ** off and on. τ hides or shows the skeleton, dodecahedron, and geodesic cloud, leaving only the expressive orb and aura. Turn **W** off to compare.

**Agent script.**

```text
open poincare; set quality high; on w; on topology; set flow 0.8; set palette 3; measure; status
```

**Expected observations.**

- The stored facts are exact: group order 120, H₁ = 0, volume π²/60, 600-cell 120 vertices / 720 edges / 600 cells, regular degree 12.
- The geodesic cloud contains `26 seeds × 120 images = 3120` points. Each point evolves by `q_i(t) = cos(ω_i t) q_i(0) + sin(ω_i t) v_i(0)`, then is left-multiplied by its group element before the 4D rotation and stereographic projection. The projected points fade with distance from the origin.
- The skeleton is the exact nearest-neighbour graph of the 120 icosians; edges are recomputed as the skeleton rotates.
- The dodecahedron is a **flat proxy** for the spherical fundamental domain. The orb and aura are expressive. Do not present either as a solved cell decomposition or a physical field.
- φ, S, λ, and ℓ commands should fail with a message explaining that they apply to vortex specimens only. This is expected behaviour and a useful test of the agent surface.

**What to record.** Measurements, W/τ states, flow, palette, tier. For screenshots, W on shows the group structure most clearly; W off gives a calmer view.

## E4. Perception and honesty test

**Question.** Can viewers tell which features are computed and which are expressive, with and without the guide?

**Design sketch.**

1. Prepare two short clips or live sessions with the HUD hidden (or ask participants to look only at the canvas). Show the trefoil with φ and λ on, then the Poincaré specimen with τ on.
2. Ask participants to classify each feature from a fixed list: centerline tube, phase slice and markers, dispersion ghosts, caustic veil, aurora, polarization hoops, 600-cell skeleton, plasma orb, dodecahedron, geodesic cloud. Options: *computed from the model*, *curated metadata*, *schematic overlay on computed data*, *expressive illustration*.
3. // Let participants open the **Guide** (which includes the computed/expressive split). Ask them to reclassify.
4. Compare accuracy before and after. Also ask two open questions: "Which visual feature helped you understand the phase slice?" and "What did you think the orb represented?"

**What to record.** Sample, prior topology knowledge, per-feature accuracy before/after, and free responses. Report the classification rubric verbatim. This protocol tests an honesty claim; it is not a test of visual taste.

**Expected outcome (hypothesis).** Without the guide, viewers tend to over-attribute physics to the orb and ghosts and to under-attribute the slice markers. After the guide, classification of the computed/expressive split should improve. A low post-guide score would reveal a misleading label or a weak guide, not a failure of participants.

## E5. Framing study for experimental data (roadmap interface)

**Question.** What would it take to place measured vortex lines or a measured phase map into LightLab beside a canonical specimen?

**Current state.** The lab can export state, measurements, slice summary, and diagnostics, but it cannot yet import measured data. This protocol defines the interface that import needs.

**Steps.**

1. Choose a reference specimen (for example, trefoil) and a target slice height. Save a run (`snapshot`) with φ on.
2. Write down the minimal measured data product you would have: for a vortex skeleton, a sampled set of 3D points and component labels; for a phase map, a complex grid on a plane with pixel spacing, origin, and a confidence mask.
3. Define the alignment: how many units per wavelength (or per beam waist), where the origin sits, which axis is the optical axis, and what units the slice z value uses. The current lab is dimensionless; an import needs an explicit scale.
4. Define the comparison: distance from measured zero positions to canonical intersections, matched in the plane of best-fit rigid motion; charge comparison; optional winding number comparison around each detected zero.
5. Decide what would be exported: a new archive field such as `measured` alongside the existing `slice`, plus a comparison summary. Keep the current `lightlab/run@1` fields unchanged so older archives remain readable.

**Expected outcome.** A small written interface spec and one synthetic test case. This is deliberately listed as future work; the lab's current honesty depends on not pretending that a measured overlay already exists.

## Classroom and demo prompts

- "Which switch changes the geometry, and which only changes how the flow is drawn?" (Flow and turbulence vs. dimensions.)
- "Turn φ off. Does the tube still have the same knot type? How do you know?" (Invariants, measurement.)
- "Why does the trefoil slice have six zeros when the crossing number is three?" (Plane cuts arcs; zeros are intersections, not crossings.)
- "Turn W on. Does the measurement change? Why should it not?" (The measurement uses the reference curve; the 4D lift is a presentation of the same knot.)
- "What is the 600-cell made of in this lab?" (120 vertices = icosians, 720 edges from the nearest-neighbour graph.)
- "Name one thing in the picture that is not a measurement." (Aurora, ghosts, veil, orb, dodecahedron; rings and strands are schematic.)

## Reproducibility checklist for a figure or report

- [ ] Specimen id and symbol
- [ ] Dimension states (all ten) and slice z
- [ ] Parameters: flow, turbulence, lift, oam, bloom; palette index/name
- [ ] Quality mode/tier, FPS target, measured fps and display rate (if relevant)
- [ ] LightLab version, browser, OS, GPU renderer string (from a saved run's `render` block)
- [ ] Camera view (not stored in the archive; describe or reproduce by using **Recenter** first)
- [ ] Whether the figure uses expressive features (usually yes if bloom, ghosts, veil, or orb are visible)
