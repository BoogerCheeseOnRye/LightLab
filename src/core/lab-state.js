// Shared lab state, palette, dimension definitions, and tiny event store.
// This module has no Three.js or DOM dependency, so the agent and tests can
// import it directly.

import { measureSpecimen } from './specimens.js';

export const LAB_VERSION = '1.0.0';
export const LAB_DATE = '2026-12-20';

export const PALETTES = [
  {
    id: 'ion',
    name: 'Ion aurora',
    colors: ['#62f3ff', '#7f8cff', '#ff7ad9', '#ffe6a6'],
    background: ['#020614', '#07142d', '#240b3d'],
  },
  {
    id: 'solar',
    name: 'Solar bloom',
    colors: ['#ffd166', '#ff8f5c', '#ff4f9a', '#fff0c7'],
    background: ['#0b0503', '#250b0a', '#3d0b2a'],
  },
  {
    id: 'abyss',
    name: 'Abyssal jade',
    colors: ['#4df5cf', '#2ca8ff', '#7f6bff', '#dcfff7'],
    background: ['#010a0d', '#051a25', '#10103a'],
  },
  {
    id: 'rose',
    name: 'Rose quartz',
    colors: ['#ffc1e3', '#ff7aa8', '#b58cff', '#fff0f7'],
    background: ['#0c0410', '#220a1f', '#160b32'],
  },
  {
    id: 'ember',
    name: 'Ember glass',
    colors: ['#ffbf5a', '#ff6a45', '#c05cff', '#ffe9c9'],
    background: ['#0d0604', '#2a0d0a', '#1b082e'],
  },
  {
    id: 'ice',
    name: 'Monochrome ice',
    colors: ['#f2fbff', '#b4d4ff', '#7f91ff', '#413b9a'],
    background: ['#03060f', '#0b1630', '#111238'],
  },
];

export const DIMENSIONS = [
  { id: 'x', label: 'X', name: 'X axis', group: 'Space', color: '#ff7b8a', hint: 'Project along X. Turn it off to flatten the scene into the YZ plane.' },
  { id: 'y', label: 'Y', name: 'Y axis', group: 'Space', color: '#8ef0a4', hint: 'Project along Y. Turn it off to flatten the scene into the XZ plane.' },
  { id: 'z', label: 'Z', name: 'Z axis', group: 'Space', color: '#76b7ff', hint: 'Project along Z. Turn it off to flatten the scene into the XY plane.' },
  { id: 'w', label: 'W', name: 'W · fourth spatial', group: 'Space', color: '#c39bff', hint: 'Adds a fourth spatial coordinate: a 4D lift of the curve and a 4D rotation. In Poincaré mode it lifts the 600-cell into 4D.' },
  { id: 't', label: 'T', name: 'T · time', group: 'Time', color: '#ffd36e', hint: 'Runs time. Turn it off to freeze every flow, rotation, and shader.' },
  { id: 'phase', label: 'φ', name: 'Phase', group: 'Field', color: '#72f3ff', hint: 'Shows the complex phase slice. Its zeros sit at the real curve–plane intersections.' },
  { id: 'polarization', label: 'S', name: 'Polarization', group: 'Field', color: '#ff8bd0', hint: 'Shows rotating polarization rings along each component, one ring per sampled local frame.' },
  { id: 'spectrum', label: 'λ', name: 'Spectrum', group: 'Field', color: '#ffb56b', hint: 'Shows three chromatic dispersion ghosts and spectrum-coloured flow.' },
  { id: 'oam', label: 'ℓ', name: 'Orbital angular momentum', group: 'Field', color: '#a2a0ff', hint: 'Adds helical strands that wind around the knot with orbital index ℓ.' },
  { id: 'topology', label: 'τ', name: 'Topology', group: 'Field', color: '#b7ffb1', hint: 'Shows the flowing caustic veil for knots and the skeleton / dodecahedral domain for the Poincaré sphere.' },
];

export const DIMENSION_BY_ID = Object.fromEntries(DIMENSIONS.map((d) => [d.id, d]));

export const DIMENSION_ALIASES = {
  x: 'x',
  y: 'y',
  z: 'z',
  w: 'w',
  '4d': 'w',
  fourth: 'w',
  t: 't',
  time: 't',
  phase: 'phase',
  phi: 'phase',
  φ: 'phase',
  polarization: 'polarization',
  pol: 'polarization',
  stokes: 'polarization',
  s: 'polarization',
  spectrum: 'spectrum',
  spectral: 'spectrum',
  wavelength: 'spectrum',
  lambda: 'spectrum',
  λ: 'spectrum',
  oam: 'oam',
  orbital: 'oam',
  angular: 'oam',
  l: 'oam',
  ℓ: 'oam',
  topology: 'topology',
  topo: 'topology',
  tau: 'topology',
  τ: 'topology',
  veil: 'topology',
};

export const PARAMS = {
  flow: { min: 0, max: 2, step: 0.01, label: 'Flow', unit: '×', hint: 'Time scale of every motion. Does not change geometry.' },
  turbulence: { min: 0, max: 1, step: 0.01, label: 'Turbulence', unit: '', hint: 'Curl in particles and veil only. It never edits the centerline or invariants.' },
  lift: { min: 0, max: 0.9, step: 0.01, label: 'W lift', unit: '', hint: 'Amplitude of the fourth-coordinate lift. Visible when W is active.' },
  sliceZ: { min: -1.3, max: 1.3, step: 0.01, label: 'Phase slice z', unit: '', hint: 'Height of the phase plane through the canonical centerline.' },
  oam: { min: 1, max: 6, step: 1, label: 'OAM index ℓ', unit: '', hint: 'Winding number of the orbital strands around the knot.' },
  bloom: { min: 0, max: 1.8, step: 0.01, label: 'Bloom', unit: '', hint: 'Strength of the HDR glow.' },
};

export const PARAM_ALIASES = {
  flow: 'flow',
  speed: 'flow',
  timescale: 'flow',
  turbulence: 'turbulence',
  turb: 'turbulence',
  lift: 'lift',
  wlift: 'lift',
  amplitude: 'lift',
  slice: 'sliceZ',
  slicez: 'sliceZ',
  plane: 'sliceZ',
  zplane: 'sliceZ',
  oam: 'oam',
  ell: 'oam',
  l: 'oam',
  bloom: 'bloom',
  glow: 'bloom',
};

export const QUALITY_OPTIONS = ['auto', 'ultra', 'high', 'balanced', 'battery'];
export const FPS_TARGETS = [60, 90, 120, 144, 240];

export const QUALITY_PROFILES = {
  ultra: {
    dprCap: 2,
    particleScale: 1.2,
    fieldSize: 192,
    bloom: true,
    smaa: true,
    label: 'Ultra',
    geo: { tubeScale: 0.72, coreRadial: 16, ghostCount: 3, ghostScale: 0.42, ghostRadial: 8, haloScale: 0.42, haloRadial: 10, veilSegments: 320 },
  },
  high: {
    dprCap: 1.5,
    particleScale: 0.95,
    fieldSize: 160,
    bloom: true,
    smaa: true,
    label: 'High',
    geo: { tubeScale: 0.58, coreRadial: 14, ghostCount: 3, ghostScale: 0.36, ghostRadial: 8, haloScale: 0.36, haloRadial: 8, veilSegments: 260 },
  },
  balanced: {
    dprCap: 1.15,
    particleScale: 0.66,
    fieldSize: 128,
    bloom: true,
    smaa: false,
    label: 'Balanced',
    geo: { tubeScale: 0.44, coreRadial: 12, ghostCount: 2, ghostScale: 0.34, ghostRadial: 6, haloScale: 0.32, haloRadial: 8, veilSegments: 200 },
  },
  battery: {
    dprCap: 0.85,
    particleScale: 0.38,
    fieldSize: 96,
    bloom: false,
    smaa: false,
    label: 'Battery',
    geo: { tubeScale: 0.3, coreRadial: 8, ghostCount: 0, ghostScale: 0.3, ghostRadial: 6, haloScale: 0.28, haloRadial: 6, veilSegments: 140 },
  },
};

export const DEFAULT_DIMENSIONS = {
  x: true,
  y: true,
  z: true,
  w: false,
  t: true,
  phase: true,
  polarization: false,
  spectrum: true,
  oam: false,
  topology: true,
};

export const DEFAULT_PARAMS = {
  flow: 1,
  turbulence: 0.22,
  lift: 0.5,
  sliceZ: 0,
  oam: 3,
  bloom: 1.0,
  autoOrbit: true,
  palette: 0,
};

export function createInitialState(overrides = {}) {
  const subject = overrides.subject || 'trefoil';
  return {
    subject,
    playing: true,
    dimensions: { ...DEFAULT_DIMENSIONS, ...(overrides.dimensions || {}) },
    params: { ...DEFAULT_PARAMS, ...(overrides.params || {}) },
    quality: overrides.quality || 'auto',
    targetFps: overrides.targetFps || 120,
    scan: null,
    measurement: measureSpecimen(subject),
    log: overrides.log || [
      { at: Date.now(), kind: 'info', text: 'LightLab ready. Trefoil T(2,3) loaded.' },
    ],
    ...overrides,
  };
}

/**
 * Tiny synchronous store. Listeners receive (state, changed:Set<string>, meta).
 */
export function createStore(initial) {
  let state = initial;
  const listeners = new Set();
  return {
    get: () => state,
    set(patch, meta = {}) {
      const changed = new Set(Object.keys(patch));
      state = { ...state, ...patch };
      for (const fn of listeners) fn(state, changed, meta);
      return state;
    },
    update(fn, meta = {}) {
      const patch = fn(state);
      if (!patch) return state;
      return this.set(patch, meta);
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export function clampParam(key, value) {
  const p = PARAMS[key];
  if (!p) return value;
  const n = Number(value);
  if (!Number.isFinite(n)) return p.min;
  const stepped = Math.round(n / p.step) * p.step;
  if (key === 'oam') return Math.min(p.max, Math.max(p.min, Math.round(n)));
  return Math.min(p.max, Math.max(p.min, Number(stepped.toFixed(3))));
}

export function paletteById(id) {
  return PALETTES.find((p) => p.id === id) || PALETTES[0];
}

export function resolvePaletteIndex(token) {
  if (typeof token === 'number' && Number.isFinite(token)) {
    const n = Math.round(token);
    if (n >= 1 && n <= PALETTES.length) return n - 1;
    if (n === 0) return 0;
    return null;
  }
  const raw = String(token).trim().toLowerCase();
  const asNumber = Number(raw);
  if (Number.isFinite(asNumber) && raw !== '') return resolvePaletteIndex(asNumber);
  const found = PALETTES.findIndex((p) => p.id === raw || p.name.toLowerCase() === raw || p.id.startsWith(raw));
  return found >= 0 ? found : null;
}

export function activeDimensionCount(dimensions) {
  return DIMENSIONS.reduce((n, d) => n + (dimensions[d.id] ? 1 : 0), 0);
}
