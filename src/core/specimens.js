// Specimen catalogue for LightLab. Exact invariants are curated mathematical
// facts for these low-crossing knots and links; numerical estimates are
// produced by topology.js from the sampled centerline.

import { torusKnot, figureEight, hopfLink, measureCurves } from './topology.js';
import { POINCARE_FACTS, binaryIcosahedralGroup, build600Cell } from './poincare.js';

const curveCache = new Map();
const measureCache = new Map();

export const SPECIMENS = [
  {
    id: 'trefoil',
    index: 1,
    kind: 'knot',
    mode: 'vortex',
    name: 'Trefoil',
    symbol: 'T(2,3)',
    short: '3₁',
    tag: 'The first knot. Three crossings, one component.',
    description:
      'A (2,3) torus knot. It closes the simplest nontrivial optical vortex link and is the standard test case for phase-singularity imaging.',
    build: () => ({ components: torusKnot(2, 3, 720) }),
    palette: 0,
    camera: { distance: 4.7, elevation: 0.32 },
    tubeRadius: 0.068,
    invariants: {
      crossing: '3',
      components: '1',
      genus: '1',
      determinant: '3',
      braid: 'σ₁³',
      alexander: 't² − t + 1',
      unknotting: '1',
      geometry: 'Seifert fibered',
    },
    protocol: [
      'Orbit until the three crossings read clearly in the glow.',
      'Turn on φ (phase) and drag the slice through z = 0. The zero points are the knot–plane cuts.',
      'Measure now. By the Fáry–Milnor theorem, a nontrivial knot has total curvature of at least 4π, or 720°.',
    ],
  },
  {
    id: 'cinquefoil',
    index: 2,
    kind: 'knot',
    mode: 'vortex',
    name: 'Cinquefoil',
    symbol: 'T(2,5)',
    short: '5₁',
    tag: 'Five crossings, five-fold twinkle, one component.',
    description:
      'The (2,5) torus knot. Its Milnor fibration has four Seifert pages and its Alexander polynomial has determinant five.',
    build: () => ({ components: torusKnot(2, 5, 780) }),
    palette: 1,
    camera: { distance: 4.8, elevation: 0.34 },
    tubeRadius: 0.062,
    invariants: {
      crossing: '5',
      components: '1',
      genus: '2',
      determinant: '5',
      braid: 'σ₁⁵',
      alexander: 't⁴ − t³ + t² − t + 1',
      unknotting: '2',
      geometry: 'Seifert fibered',
    },
    protocol: [
      'Compare the projected crossing count with the exact value 5.',
      'Enable OAM ℓ and watch the helical strands wind around the knot.',
      'Tune the W lift. A 4D lift can separate strands in the projection; it does not change the 3D knot type.',
    ],
  },
  {
    id: 't34',
    index: 3,
    kind: 'knot',
    mode: 'vortex',
    name: 'Fiber knot',
    symbol: 'T(3,4)',
    short: '8₁₉',
    tag: 'Eight crossings, genus three, dense torus braid.',
    description:
      'The (3,4) torus knot, also catalogued as 8₁₉. It is the richest torus specimen in the lab and a stress test for the field slice and flow layers.',
    build: () => ({ components: torusKnot(3, 4, 900) }),
    palette: 2,
    camera: { distance: 4.9, elevation: 0.38 },
    tubeRadius: 0.052,
    invariants: {
      crossing: '8',
      components: '1',
      genus: '3',
      determinant: '3',
      braid: '(σ₁σ₂)⁴',
      alexander: 't³ − t² + 1 − t⁻² + t⁻³',
      unknotting: '3',
      geometry: 'Seifert fibered',
    },
    protocol: [
      'Use the phase slice to count several pairs of vortex zeros at once.',
      'Lower the flow slider and compare GPU flow lines with the centerline.',
      'Switch spectrum λ on for the three-colour dispersion ghosts.',
    ],
  },
  {
    id: 'figure8',
    index: 4,
    kind: 'knot',
    mode: 'vortex',
    name: 'Figure-eight',
    symbol: '4₁',
    short: '4₁',
    tag: 'The simplest hyperbolic knot. Four crossings, amphichiral.',
    description:
      'A closed 3-braid with four crossings. Unlike the torus knots, its complement admits a complete hyperbolic metric of volume ≈ 2.029883.',
    build: () => ({ components: figureEight(780) }),
    palette: 3,
    camera: { distance: 4.7, elevation: 0.28 },
    tubeRadius: 0.064,
    invariants: {
      crossing: '4',
      components: '1',
      genus: '1',
      determinant: '5',
      braid: 'σ₁ σ₂⁻¹ σ₁ σ₂⁻¹',
      alexander: '−t + 3 − t⁻¹',
      unknotting: '1',
      geometry: 'Hyperbolic · vol ≈ 2.029883',
    },
    protocol: [
      'Rotate the camera and look for the alternating four-crossing diagram.',
      'Measure now and compare its writhe estimate with the trefoil.',
      'Enable topology τ to see the flowing caustic veil along the strand.',
    ],
  },
  {
    id: 'hopf',
    index: 5,
    kind: 'link',
    mode: 'vortex',
    name: 'Hopf link',
    symbol: 'L2a1',
    short: 'Hopf',
    tag: 'Two circles. One cannot leave without cutting the other.',
    description:
      'The Hopf link is the simplest nontrivial link. Each component passes through the disk bounded by the other, so the linking number is one.',
    build: () => ({ components: hopfLink(420) }),
    palette: 4,
    camera: { distance: 4.6, elevation: 0.22 },
    tubeRadius: 0.066,
    invariants: {
      crossing: '2',
      components: '2',
      genus: '0 (annulus)',
      determinant: '0 (link)',
      braid: 'σ₁²',
      alexander: 'multivariable',
      unknotting: '—',
      geometry: 'Hopf fibration fibre pair',
    },
    protocol: [
      'Measure now. The Gauss linking estimate should be close to ±1.',
      'Enable polarization S: each circle carries its own rotating ring train.',
      'Turn on φ and find four zeros where the slice cuts both components.',
    ],
  },
  {
    id: 'poincare',
    index: 6,
    kind: 'manifold',
    mode: 'poincare',
    name: 'Poincaré sphere',
    symbol: 'Σ(2,3,5)',
    short: 'Poincaré',
    tag: 'A three-manifold with the homology of S³ but a group of order 120.',
    description:
      'The quotient S³/I* by the binary icosahedral group. It is the first homology sphere that is not simply connected, and the historical counterexample that sharpened Poincaré’s conjecture.',
    palette: 2,
    camera: { distance: 5.6, elevation: 0.26 },
    tubeRadius: 0.06,
    invariants: {
      'π₁': 'I* · order 120',
      'H₁': '0 (trivial)',
      volume: 'π²/60 ≈ 0.16449',
      faces: '12 pentagons · 36° twist',
      cover: 'S³ · 120-cell tessellation',
      '600-cell': '120 V · 720 E · 600 cells',
      spin: 'spherical space form',
      geometry: 'round curvature +1',
    },
    protocol: [
      'Turn on W to lift the skeleton into the 600-cell with a live 4D rotation.',
      'Use T to pause the geodesic flow. Each bright point has 120 copies under I*.',
      'Toggle τ to isolate the dodecahedral fundamental-domain proxy and its seams.',
    ],
  },
];

export const SPECIMEN_BY_ID = Object.fromEntries(SPECIMENS.map((s) => [s.id, s]));

export function getSpecimen(id) {
  return SPECIMEN_BY_ID[id] || SPECIMEN_BY_ID.trefoil;
}

/** Build (and cache) the sampled centerline components for a specimen. */
export function getSpecimenCurves(id) {
  const spec = getSpecimen(id);
  if (spec.kind === 'manifold') return null;
  if (!curveCache.has(id)) curveCache.set(id, spec.build().components);
  return curveCache.get(id);
}

/** Cached numerical measurements. */
export function measureSpecimen(id) {
  const spec = getSpecimen(id);
  if (measureCache.has(id)) return measureCache.get(id);
  let result;
  if (spec.kind === 'manifold') {
    result = {
      kind: 'manifold',
      ...POINCARE_FACTS,
      groupOrder: binaryIcosahedralGroup().length,
      skeleton: {
        vertices: build600Cell().vertices.length,
        edges: build600Cell().edges.length,
      },
    };
  } else {
    const measurement = measureCurves(getSpecimenCurves(id));
    result = { kind: measurement.kind, ...measurement, specimen: id };
  }
  measureCache.set(id, result);
  return result;
}

/** Resolve a loose name or id (used by the agent layer). */
export function resolveSpecimen(token) {
  if (!token) return null;
  const t = String(token)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s_-]/g, '');
  const aliases = {
    trefoil: 'trefoil',
    t23: 'trefoil',
    't(2,3)': 'trefoil',
    '3_1': 'trefoil',
    '31': 'trefoil',
    cinquefoil: 'cinquefoil',
    t25: 'cinquefoil',
    't(2,5)': 'cinquefoil',
    '5_1': 'cinquefoil',
    fiber: 't34',
    fiberknot: 't34',
    t34: 't34',
    't(3,4)': 't34',
    '8_19': 't34',
    figure8: 'figure8',
    figureeight: 'figure8',
    '4_1': 'figure8',
    hopf: 'hopf',
    hopflink: 'hopf',
    poincare: 'poincare',
    poincaresphere: 'poincare',
    homology: 'poincare',
    sphere: 'poincare',
    manifold: 'poincare',
  };
  if (aliases[t]) return aliases[t];
  const flattened = t.replace(/[()]/g, '');
  if (aliases[flattened]) return aliases[flattened];
  return SPECIMEN_BY_ID[token] ? token : null;
}

export function specimenSummary(id) {
  const s = getSpecimen(id);
  if (s.kind === 'manifold') {
    return 'Poincaré homology sphere S³/I*: π₁ = I* (order 120), H₁ = 0, 600-cell universal-cover tiling.';
  }
  const inv = s.invariants;
  return `${s.name} ${s.symbol}: crossing ${inv.crossing}, ${inv.components} component(s), genus ${inv.genus}, determinant ${inv.determinant}.`;
}

export function loadCurveData(id) {
  return getSpecimenCurves(id);
}
