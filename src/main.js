import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/newsreader';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import './styles.css';

import {
  createStore,
  createInitialState,
  PALETTES,
  DIMENSIONS,
  DIMENSION_BY_ID,
  PARAMS,
  QUALITY_OPTIONS,
  DEFAULT_DIMENSIONS,
  DEFAULT_PARAMS,
  LAB_VERSION,
  LAB_DATE,
  clampParam,
  resolvePaletteIndex,
  activeDimensionCount,
} from './core/lab-state.js';
import { SPECIMENS, getSpecimen, measureSpecimen, resolveSpecimen, getSpecimenCurves } from './core/specimens.js';
import { createAgent, createWindowApi, formatMeasurement } from './core/agent.js';
import { LabScene } from './scene/LabScene.js';
import { initUI } from './ui/app.js';

const POINCARE_DIMS = new Set(['x', 'y', 'z', 'w', 't', 'topology']);
const POINCARE_PARAMS = new Set(['flow', 'turbulence', 'bloom']);

// ---------- deep-link friendly initial state ----------

const qp = new URLSearchParams(window.location.search);
const initialState = createInitialState();
const qSubject = resolveSpecimen(qp.get('subject') || '');
if (qSubject) {
  const spec = getSpecimen(qSubject);
  initialState.subject = qSubject;
  initialState.measurement = measureSpecimen(qSubject);
  initialState.params.palette = spec.palette;
  initialState.log = [{ at: Date.now(), kind: 'info', text: `LightLab ready. ${spec.name} ${spec.symbol} loaded from link.` }];
}
const qPalette = resolvePaletteIndex(qp.get('palette') || '');
if (qPalette !== null) initialState.params.palette = qPalette;
const qQuality = (qp.get('quality') || '').toLowerCase();
if (QUALITY_OPTIONS.includes(qQuality)) initialState.quality = qQuality;
const qTarget = Number(qp.get('target'));
if (Number.isFinite(qTarget) && qTarget >= 24 && qTarget <= 360) initialState.targetFps = Math.round(qTarget);
if (['1', 'true', 'on'].includes((qp.get('w') || '').toLowerCase())) {
  initialState.dimensions = { ...initialState.dimensions, w: true };
}
if (qp.get('play') === '0') initialState.playing = false;
if (getSpecimen(initialState.subject).kind === 'manifold') {
  initialState.dimensions = {
    ...DEFAULT_DIMENSIONS,
    w: initialState.dimensions.w,
    phase: false,
    polarization: false,
    spectrum: false,
    oam: false,
  };
}

const store = createStore(initialState);
const sceneRef = { current: null };
let ui = null;
let lastFieldInfo = null;

// ---------- logging ----------

function pushLog(text, kind = 'info') {
  const state = store.get();
  const entry = { at: Date.now(), kind, text };
  store.set({ log: [...state.log, entry].slice(-40) });
}

function sourceKind(source) {
  return source === 'agent' || source === 'api' ? 'agent' : 'info';
}

// ---------- slice scan ----------

const scanCtx = {
  active: false,
  timer: 0,
  step: 0,
  total: 21,
  samples: [],
  steps: 20,
  startZ: 0,
};

function cancelScan({ silent = true } = {}) {
  if (!scanCtx.active) {
    if (store.get().scan) store.set({ scan: null });
    return;
  }
  clearTimeout(scanCtx.timer);
  scanCtx.active = false;
  scanCtx.timer = 0;
  scanCtx.samples = [];
  const cur = store.get();
  if (cur.scan || cur.params.sliceZ !== scanCtx.startZ) {
    store.set({ scan: null, params: { ...cur.params, sliceZ: scanCtx.startZ } });
  }
  if (!silent) pushLog('Slice scan cancelled.', 'warn');
}

function finishScan() {
  if (!scanCtx.active) return;
  scanCtx.active = false;
  const samples = scanCtx.samples.slice();
  const totalRecorded = samples.length;
  const hit = samples.filter((s) => s.zeroCount > 0);
  let max = hit[0] || null;
  for (const s of hit) if (s.zeroCount > max.zeroCount) max = s;
  let msg;
  if (!totalRecorded) {
    msg = 'Slice scan ended without field samples. Try again after the specimen finishes loading.';
  } else if (!hit.length) {
    msg = `Slice scan complete: ${totalRecorded} cuts sampled, no vortex zeros between z = −1.05 and +1.05.`;
  } else {
    msg = `Slice scan complete: ${hit.length} of ${totalRecorded} cuts contained phase zeros; max ${max.zeroCount} at z = ${max.z >= 0 ? '+' : ''}${max.z.toFixed(2)}.`;
  }
  const cur = store.get();
  store.set({ scan: null, params: { ...cur.params, sliceZ: scanCtx.startZ } });
  pushLog(msg, hit.length ? 'good' : 'warn');
  ui?.showToast(msg, 3600);
}

function startScan() {
  const spec = getSpecimen(store.get().subject);
  scanCtx.active = true;
  scanCtx.samples = [];
  scanCtx.step = 0;
  scanCtx.total = scanCtx.steps + 1;
  scanCtx.startZ = store.get().params.sliceZ;
  pushLog(`Slice scan started: z = −1.05 → +1.05 over ${scanCtx.total} cuts.`, 'info');

  const runStep = () => {
    if (!scanCtx.active) return;
    const i = scanCtx.step;
    const z = Number((-1.05 + 2.1 * (i / scanCtx.steps)).toFixed(3));
    const cur = store.get();
    store.set({
      params: { ...cur.params, sliceZ: z },
      scan: { active: true, index: i + 1, total: scanCtx.total, z, progress: (i + 1) / scanCtx.total },
    });
    scanCtx.step += 1;
    if (scanCtx.step < scanCtx.total) {
      scanCtx.timer = window.setTimeout(runStep, 115);
    } else {
      scanCtx.timer = window.setTimeout(finishScan, 190);
    }
  };
  runStep();
}

function handleFieldInfo(info) {
  lastFieldInfo = info && info.mode !== 'manifold' ? info : null;
  if (scanCtx.active && info && info.mode !== 'manifold' && Number.isFinite(info.sliceZ)) {
    const last = scanCtx.samples[scanCtx.samples.length - 1];
    if (!last || Math.abs(last.z - info.sliceZ) > 1e-6) {
      scanCtx.samples.push({ z: info.sliceZ, zeroCount: info.zeroCount, chargeSum: info.chargeSum });
    }
  }
  ui?.handleFieldInfo?.(info);
}

// ---------- actions: one surface for UI, agent, and window.lightlab ----------

const actions = {
  open(id, source = 'ui') {
    const resolved = resolveSpecimen(id);
    if (!resolved) return { error: `Unknown specimen "${id}".` };
    cancelScan({ silent: true });
    const state = store.get();
    const spec = getSpecimen(resolved);
    if (state.subject === resolved) {
      sceneRef.current?.recenter();
      pushLog(`Recentered ${spec.name} ${spec.symbol}.`, sourceKind(source));
      return { ok: true };
    }
    const params = { ...state.params, sliceZ: 0, palette: spec.palette, autoOrbit: state.params.autoOrbit };
    const dimensions =
      spec.kind === 'manifold'
        ? { ...DEFAULT_DIMENSIONS, phase: false, polarization: false, spectrum: false, oam: false }
        : { ...DEFAULT_DIMENSIONS };
    store.set(
      {
        subject: resolved,
        dimensions,
        params,
        measurement: measureSpecimen(resolved),
        scan: null,
      },
      { source },
    );
    pushLog(`Opened ${spec.name} ${spec.symbol}${source === 'agent' || source === 'api' ? ' (agent)' : ''}.`, source === 'agent' || source === 'api' ? 'agent' : 'info');
    return { ok: true };
  },

  setDimension(id, value, source = 'ui') {
    const state = store.get();
    const spec = getSpecimen(state.subject);
    const dim = DIMENSION_BY_ID[id];
    if (!dim) return { error: `Unknown dimension "${id}".` };
    if (spec.kind === 'manifold' && !POINCARE_DIMS.has(id)) {
      return { error: `${dim.name} applies to vortex specimens only. Open trefoil, cinquefoil, t34, figure8, or hopf to use it.` };
    }
    const next = Boolean(value);
    if (Boolean(state.dimensions[id]) === next) return { ok: true };
    store.set({ dimensions: { ...state.dimensions, [id]: next } }, { source });
    pushLog(`${dim.name} ${next ? 'on' : 'off'}.`, sourceKind(source));
    return { ok: true, value: next };
  },

  setParam(key, value, source = 'ui') {
    const state = store.get();
    const spec = getSpecimen(state.subject);
    const def = PARAMS[key];
    if (!def) return { error: `Unknown parameter "${key}".` };
    if (spec.kind === 'manifold' && !POINCARE_PARAMS.has(key)) {
      return { error: `${def.label} applies to vortex specimens only.` };
    }
    const num = Number(value);
    if (!Number.isFinite(num)) return { error: `${def.label} needs a numeric value.` };
    const next = clampParam(key, num);
    if (state.params[key] === next) return { ok: true, value: next };
    store.set({ params: { ...state.params, [key]: next } }, { source });
    if (source !== 'ui' && source !== 'scan') {
      const shown = key === 'flow' ? `${next.toFixed(2)}×` : key === 'sliceZ' ? `${next >= 0 ? '+' : ''}${next.toFixed(2)}` : `${next}`;
      pushLog(`${def.label} → ${shown}.`, sourceKind(source));
    }
    return { ok: true, value: next };
  },

  setPalette(idx, source = 'ui') {
    const resolved = typeof idx === 'number' && Number.isFinite(idx) ? Math.round(idx) : resolvePaletteIndex(idx);
    if (resolved === null || resolved < 0 || resolved >= PALETTES.length) return { error: 'Unknown palette.' };
    const state = store.get();
    if (state.params.palette === resolved) return { ok: true };
    store.set({ params: { ...state.params, palette: resolved } }, { source });
    pushLog(`Palette → ${PALETTES[resolved].name}.`, sourceKind(source));
    return { ok: true, palette: resolved };
  },

  setQuality(q, source = 'ui') {
    if (!QUALITY_OPTIONS.includes(q)) return { error: `Quality must be one of: ${QUALITY_OPTIONS.join(', ')}.` };
    const state = store.get();
    if (state.quality === q) return { ok: true };
    store.set({ quality: q }, { source });
    const labels = { auto: 'Auto · adaptive', ultra: 'Ultra', high: 'High', balanced: 'Balanced', battery: 'Battery' };
    pushLog(`Quality → ${labels[q] || q}.`, sourceKind(source));
    return { ok: true, quality: q };
  },

  setTargetFps(n, source = 'ui') {
    const state = store.get();
    const num = Math.round(Number(n));
    if (!Number.isFinite(num) || num < 24 || num > 360) return { error: 'Target FPS must be a number from 24 to 360.' };
    if (state.targetFps === num) return { ok: true };
    store.set({ targetFps: num }, { source });
    pushLog(`FPS target → ${num}.`, sourceKind(source));
    return { ok: true, targetFps: num };
  },

  setOrbit(value, source = 'ui') {
    const state = store.get();
    const next = Boolean(value);
    if (Boolean(state.params.autoOrbit) === next) return { ok: true };
    store.set({ params: { ...state.params, autoOrbit: next } }, { source });
    pushLog(`Auto-orbit ${next ? 'on' : 'off'}.`, sourceKind(source));
    return { ok: true, value: next };
  },

  play(source = 'ui') {
    const state = store.get();
    const needsT = !state.dimensions.t;
    if (state.playing && !needsT) return { ok: true };
    store.set({ playing: true, dimensions: needsT ? { ...state.dimensions, t: true } : state.dimensions }, { source });
    pushLog(needsT ? 'Time started (T on).' : 'Time running.', sourceKind(source));
    return { ok: true };
  },

  pause(source = 'ui') {
    const state = store.get();
    if (!state.playing) return { ok: true };
    store.set({ playing: false }, { source });
    pushLog('Time paused.', sourceKind(source));
    return { ok: true };
  },

  reset(source = 'ui') {
    cancelScan({ silent: true });
    const state = store.get();
    const spec = getSpecimen(state.subject);
    const params = { ...DEFAULT_PARAMS, palette: spec.palette };
    store.set(
      {
        dimensions: { ...DEFAULT_DIMENSIONS },
        params,
        playing: true,
        scan: null,
        measurement: measureSpecimen(spec.id),
      },
      { source },
    );
    sceneRef.current?.resetClock?.();
    pushLog(`Reset ${spec.name} ${spec.symbol} to lab defaults.`, sourceKind(source));
    return { ok: true };
  },

  measure(source = 'ui') {
    const state = store.get();
    const spec = getSpecimen(state.subject);
    const m = measureSpecimen(spec.id);
    store.set({ measurement: m }, { source });
    pushLog(`Measured ${spec.name}: ${formatMeasurement(m)}`, 'good');
    ui?.pulseMeasure?.();
    return m;
  },

  scan(source = 'ui') {
    const state = store.get();
    const spec = getSpecimen(state.subject);
    if (spec.kind === 'manifold') {
      return { error: 'Slice scan applies to vortex specimens. Open trefoil, cinquefoil, t34, figure8, or hopf.' };
    }
    if (scanCtx.active) return { error: 'A slice scan is already running.' };
    startScan();
    void source;
    return { ok: true };
  },

  snapshot(source = 'ui') {
    const state = store.get();
    const spec = getSpecimen(state.subject);
    const diag = sceneRef.current?.diagnostics?.() || null;
    const payload = {
      format: 'lightlab/run@1',
      version: LAB_VERSION,
      date: LAB_DATE,
      createdAt: new Date().toISOString(),
      software: {
        name: 'LightLab',
        version: LAB_VERSION,
        generator: 'browser WebGL lab',
      },
      specimen: {
        id: spec.id,
        name: spec.name,
        symbol: spec.symbol,
        kind: spec.kind,
        mode: spec.mode,
        tag: spec.tag,
        invariants: spec.invariants,
        protocol: spec.protocol,
      },
      state: {
        subject: state.subject,
        playing: state.playing,
        dimensions: state.dimensions,
        params: state.params,
        quality: state.quality,
        targetFps: state.targetFps,
      },
      activeDimensions:
        spec.kind === 'manifold'
          ? ['x', 'y', 'z', 'w', 't', 'topology'].filter((key) => state.dimensions[key]).length
          : activeDimensionCount(state.dimensions),
      measurement: measureSpecimen(spec.id),
      slice: lastFieldInfo,
      render: diag
        ? {
            fps: diag.fps,
            frameMs: diag.frameMs,
            effectiveQuality: diag.effective,
            dpr: diag.dpr,
            displayHz: diag.displayHz,
            drawCalls: diag.drawCalls,
            triangles: diag.triangles,
            glRenderer: diag.glRenderer,
            glVersion: diag.glVersion,
          }
        : null,
      log: state.log,
    };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `lightlab-${spec.id}-${stamp}.json`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    pushLog(`Saved run → ${filename} (${blob.size} bytes).`, 'good');
    void source;
    return { ok: true, filename, bytes: blob.size, data: payload };
  },

  openGuide() {
    ui?.openModal('guideModal');
    return { ok: true };
  },

  openPaper() {
    window.location.assign('./paper.html');
    return { ok: true };
  },
};

// ---------- agent + hooks + UI + scene ----------

const agent = createAgent({ getState: () => store.get(), actions });

const hooks = {
  onReady: () => {
    ui?.setBoot?.(100, 'Instrument ready');
    ui?.bootReady?.();
  },
  onFieldInfo: (info) => handleFieldInfo(info),
  onPerformance: (diag) => {
    window.__lightlabPerf = diag;
    ui?.handlePerformance?.(diag);
  },
  onQualityChange: (info) => {
    window.__lightlabPerfQuality = info;
    ui?.handleQualityChange?.(info);
    if (info.reason === 'auto-down') {
      const text = `Auto quality → ${info.label} (${Number(info.fpsAtChange || 0).toFixed(0)} fps in a ${info.effectiveTarget} fps window).`;
      queueMicrotask(() => pushLog(text, 'warn'));
    } else if (info.reason === 'auto-res') {
      const pct = Math.round((info.resScale || 1) * 100);
      const text = `Auto quality → ${info.label} at ${pct}% internal resolution (${Number(info.fpsAtChange || 0).toFixed(0)} fps in a ${info.effectiveTarget} fps window).`;
      queueMicrotask(() => pushLog(text, 'warn'));
    } else if (info.reason === 'auto-up') {
      queueMicrotask(() => pushLog(`Auto quality → ${info.label} (frame budget recovered).`, 'good'));
    }
  },
};

ui = initUI({ store, actions, agent, sceneRef });

const canvas = document.getElementById('lab-canvas');
let scene = null;
let sceneError = null;
try {
  scene = new LabScene(canvas, store, hooks);
  sceneRef.current = scene;
} catch (error) {
  sceneError = error;
  console.error('LightLab scene failed to start:', error);
}

const api = createWindowApi({ getState: () => store.get(), actions, agent });
api.diagnostics = () => sceneRef.current?.diagnostics?.() ?? null;
api.isReady = () => Boolean(sceneRef.current?.ready);
api.recenter = () => {
  sceneRef.current?.recenter();
  return { ok: true };
};
api.cancelScan = () => {
  cancelScan({ silent: false });
  return { ok: true };
};
api.closeModals = () => {
  ui?.closeModal?.('agentModal');
  ui?.closeModal?.('guideModal');
  return { ok: true };
};
window.lightlab = api;

if (scene) {
  ui.setBoot(28, 'Calibrating display and compiling shaders');
  scene
    .start()
    .then(() => {
      ui.setBoot(96, 'Warming the flow field');
    })
    .catch((error) => {
      ui.bootError(error);
    });
} else {
  ui.bootError(sceneError || new Error('WebGL renderer could not be created.'));
}

// Warm the cached geometry for the other specimens after the first idle moment
// so switching feels instant without delaying boot.
function warmCaches() {
  if (!sceneRef.current?.ready) {
    window.setTimeout(warmCaches, 600);
    return;
  }
  for (const spec of SPECIMENS) {
    if (spec.kind !== 'manifold') {
      try {
        getSpecimenCurves(spec.id);
        measureSpecimen(spec.id);
      } catch (error) {
        console.warn('LightLab warm-up:', error);
      }
    }
  }
}
window.setTimeout(warmCaches, 1400);
