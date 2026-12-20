# LightLab build plan

LightLab is a browser laboratory for knotted light and the Poincaré homology sphere. This plan has 14 steps. Each step names the work, the reason, and the check.

1. **Study the reference lab.** Read the SecMesh "Atomic Printer Sim" README, UI shell, and experiment code. Reuse its useful patterns: chamber/run controls, event log, JSON export, a dark glass HUD, and a physics file that can be tested without a browser. Do not copy the atomic physics or its vendored engine.
2. **Ground the science.** Collect current optical-knot papers (spatiotemporal knots, intensity caustics, turbulence stability, mode sorting, and on-demand sculpting) and standard references for the Poincaré homology sphere. Separate what the lab computes from what it draws as an illustration, and record this in the docs and preprint.
3. **Define the system contract.** Write one state model for subjects, ten toggleable dimensions, parameters, measurement results, performance settings, and the lab log. Define a command layer so a person and an agent use the same actions.
4. **Build the mathematical core.** Implement closed curves for T(2,3), T(2,5), T(3,4), the figure-eight knot, and the Hopf link. Add exact static invariants, numerical length, total curvature, writhe, projected crossings, and linking number. Implement the binary icosahedral group (120 unit quaternions), the 600-cell edge graph, S³ geodesics, and the dodecahedral quotient facts.
5. **Create the light-knot renderer.** Build tubes, a phase-coloured iridescent surface, additive halos, spectral ghosts, GPU flow particles, polarization rings, orbital strands, a flowing caustic veil, and a phase-slice plane. Pin the slice vortices to the real curve–plane intersections with a complex polynomial field.
6. **Create the Poincaré renderer.** Draw an icosahedral plasma orb, the dodecahedral fundamental-domain proxy, the 600-cell skeleton with 4D rotation, and 120-image geodesic flow on S³. Add clear labels so the orb art and exact group objects are not confused.
7. **Design the atmosphere and motion.** Add a domain-warped aurora background, a deep star field, HDR bloom, a subtle colour grade, smooth camera moves, orbit damping, and slow auto-orbit. Keep the main subject readable above the effects.
8. **Build ten-dimensional controls.** Make X, Y, Z, W, T, phase, polarization, spectrum, OAM, and topology real toggles. X/Y/Z project the scene. W adds a 4D lift and rotation. T controls time. The field dimensions each change a visible layer or shader term.
9. **Build the lab interface.** Create a specimen rail, a right-hand experiment console, a transport dock, an FPS/performance pill, a command bar, a guide overlay, and responsive layouts for desktop and phone. Use short labels, live readouts, and a visible lab log.
10. **Add experiments and reproducibility.** Add guided trials, live measurement, an automatic slice scan, deterministic seeded state, JSON snapshot export, and a copyable agent command for each run. Every saved file includes the subject, dimensions, parameters, measurements, and software version.
11. **Add the agent surface.** Expose `window.lightlab` with subject, dimension, parameter, measure, snapshot, and command methods. Implement a deterministic command parser for the in-app console and document it in `docs/AGENT.md` and `llms.txt`.
12. **Tune performance.** Use precomputed curves, GPU vertex animation, capped device-pixel ratio, optional multisampling, adaptive quality, and a target FPS setting. Measure real frame time in the browser and report the limit honestly: 120+ fps needs capable hardware and is a target, not a guarantee.
13. **Write the documentation and preprint.** Write a detailed README, architecture notes, experiment protocols, agent API reference, and an arXiv-style concept paper in HTML and LaTeX. The paper explains the goal, method, potential uses, limits, and a falsifiable evaluation plan.
14. **Verify and package.** Run the production build, unit checks for the math and agent parser, and browser checks for loading, WebGL errors, interactions, and responsive screenshots. Commit the result on a new branch, add a GitHub Pages workflow, and report what could not be checked.

## Deliberate limits

- The lab is a visual and numerical instrument, not a Maxwell-equation solver. The knot centerlines, group objects, intersections, and listed invariants are computed. Volumetric glow, caustic veils, and the plasma orb are labelled expressive illustrations.
- A 120 fps target is enforced by adaptive quality and measured live. It cannot be promised for every GPU, browser, or display.
- The 600-cell and binary icosahedral group are exact. The dodecahedron is a flat visual proxy for the spherical fundamental domain.
