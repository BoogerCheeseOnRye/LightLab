// Deterministic command layer for people and agents.
// The in-app console, the window.lightlab API, and the unit tests all call
// the same execute() function. No network or model is required.

import { SPECIMENS, resolveSpecimen } from './specimens.js';
import {
  DIMENSIONS,
  DIMENSION_ALIASES,
  PALETTES,
  PARAMS,
  PARAM_ALIASES,
  QUALITY_OPTIONS,
  FPS_TARGETS,
  LAB_VERSION,
  resolvePaletteIndex,
  activeDimensionCount,
} from './lab-state.js';

export const COMMAND_HELP = [
  { cmd: 'open <specimen>', note: 'Open trefoil, cinquefoil, t34, figure8, hopf, or poincare.' },
  { cmd: 'on|off|toggle <dimension>', note: 'Change a dimension: x y z w t phase polarization spectrum oam topology.' },
  { cmd: 'set <param> <value>', note: 'Set flow, turbulence, lift, slice, oam, bloom, palette, quality, or target.' },
  { cmd: 'play | pause', note: 'Run or freeze time.' },
  { cmd: 'reset', note: 'Reset the current specimen to default dimensions and parameters.' },
  { cmd: 'scan', note: 'Sweep the phase slice through the knot and log the vortex counts.' },
  { cmd: 'measure', note: 'Run the numerical measurements for the current specimen.' },
  { cmd: 'snapshot', note: 'Download the full run as JSON (settings, invariants, measurements, log).' },
  { cmd: 'orbit on|off', note: 'Start or stop slow camera orbit.' },
  { cmd: 'status', note: 'Summarize subject, active dimensions, quality, and playing state.' },
  { cmd: 'paper', note: 'Open the LightLab preprint page.' },
];

const DIM_VERBS = {
  on: true,
  enable: true,
  show: true,
  off: false,
  disable: false,
  hide: false,
  toggle: 'toggle',
};

function parseBoolean(word) {
  const w = String(word).toLowerCase();
  if (['on', 'true', '1', 'yes', 'enable', 'play'].includes(w)) return true;
  if (['off', 'false', '0', 'no', 'disable', 'pause'].includes(w)) return false;
  return null;
}

function dimensionFrom(token) {
  return DIMENSION_ALIASES[String(token).toLowerCase()] || null;
}

export function createAgent({ getState, actions }) {
  function runOne(input, source = 'agent') {
    const raw = input.trim();
    if (!raw) return { ok: true, lines: [], data: null };
    const lower = raw.toLowerCase();
    const parts = lower.split(/\s+/);
    const head = parts[0];
    const rest = raw.slice(head.length).trim();
    const state = getState();

    // Bare specimen names open them, e.g. "poincare".
    const bareSpecimen = resolveSpecimen(raw);
    if (bareSpecimen && parts.length <= 2 && !['open', 'set', 'on', 'off', 'toggle', 'play', 'pause'].includes(head)) {
      return openSpecimen(bareSpecimen, source);
    }

    if (['help', '?'].includes(head)) {
      return {
        ok: true,
        lines: ['Commands:', ...COMMAND_HELP.map((c) => `  ${c.cmd} — ${c.note}`)],
        data: COMMAND_HELP,
      };
    }

    if (['open', 'show', 'switch', 'load', 'subject', 'specimen', 'go'].includes(head)) {
      if (!rest) {
        return { ok: true, lines: [`Current specimen: ${state.subject} (${getState().measurement?.kind || 'unknown'}).`], data: state.subject };
      }
      const id = resolveSpecimen(rest);
      if (!id) return fail(`Unknown specimen "${rest}". Try: ${SPECIMENS.map((s) => s.id).join(', ')}.`);
      return openSpecimen(id, source);
    }

    if (head in DIM_VERBS || ['set'].includes(head)) {
      // "on phase", "off w", "toggle oam"
      if (head in DIM_VERBS && rest) {
        const dimId = dimensionFrom(rest);
        if (!dimId) return fail(`Unknown dimension "${rest}". Use: ${DIMENSIONS.map((d) => d.id).join(', ')}.`);
        return applyDimension(dimId, DIM_VERBS[head], source);
      }
      if (head === 'set') {
        const setParts = rest.split(/\s+/);
        if (setParts.length < 2) return fail('Usage: set <param> <value>. Example: set slice 0.4');
        const keyRaw = setParts[0].toLowerCase();
        const valueRaw = setParts.slice(1).join(' ');
        // "set phase off" is a dimension assignment.
        const dimId = dimensionFrom(keyRaw === 'time' ? 't' : keyRaw);
        const maybeBool = parseBoolean(valueRaw);
        if (dimId && maybeBool !== null) return applyDimension(dimId, maybeBool, source);
        // Palette, quality, target, and orbit are special.
        if (['palette', 'pallete', 'colours', 'colors', 'colour', 'color'].includes(keyRaw)) {
          const idx = resolvePaletteIndex(valueRaw);
          if (idx === null) return fail(`Unknown palette "${valueRaw}". Try 1–${PALETTES.length} or: ${PALETTES.map((p) => p.id).join(', ')}.`);
          actions.setPalette(idx, source);
          return ok(`Palette set to ${PALETTES[idx].name} (${idx + 1}/${PALETTES.length}).`);
        }
        if (['quality', 'perf'].includes(keyRaw)) {
          const q = valueRaw.toLowerCase();
          if (!QUALITY_OPTIONS.includes(q)) return fail(`Quality must be one of: ${QUALITY_OPTIONS.join(', ')}.`);
          actions.setQuality(q, source);
          return ok(`Quality set to ${q}.`);
        }
        if (['target', 'fps', 'targetfps'].includes(keyRaw)) {
          const n = Number(valueRaw);
          if (!Number.isFinite(n) || n < 24 || n > 360) return fail('Target FPS must be a number from 24 to 360 (suggested: 60, 90, 120, 144, 240).');
          actions.setTargetFps(Math.round(n), source);
          return ok(`FPS target set to ${Math.round(n)}. Auto quality will adapt to it.`);
        }
        if (['orbit', 'autorotate', 'rotate'].includes(keyRaw)) {
          const b = parseBoolean(valueRaw);
          if (b === null) return fail('Usage: orbit on|off');
          actions.setOrbit(b, source);
          return ok(`Auto-orbit ${b ? 'on' : 'off'}.`);
        }
        if (['playing', 'play', 'time'].includes(keyRaw)) {
          const b = parseBoolean(valueRaw);
          if (b === null) return fail('Usage: play on|off');
          actions[b ? 'play' : 'pause'](source);
          return ok(b ? 'Playing.' : 'Paused.');
        }
        const paramKey = PARAM_ALIASES[keyRaw];
        if (!paramKey) {
          return fail(`Unknown setting "${keyRaw}". Dimensions: ${DIMENSIONS.map((d) => d.id).join(', ')}. Params: flow, turbulence, lift, slice, oam, bloom.`);
        }
        const n = Number(valueRaw);
        if (!Number.isFinite(n)) return fail(`Value for ${paramKey} must be a number.`);
        const res = actions.setParam(paramKey, n, source);
        if (res && res.error) return fail(res.error);
        return ok(`${PARAMS[paramKey].label} set to ${getState().params[paramKey]}.`);
      }
      return fail(`Usage: on|off|toggle <dimension>. Example: on w.`);
    }

    if (['play', 'run', 'resume', 'start'].includes(head)) {
      actions.play(source);
      return ok('Time running.');
    }
    if (['pause', 'stop', 'freeze'].includes(head)) {
      actions.pause(source);
      return ok('Time paused.');
    }
    if (['reset', 'reload'].includes(head)) {
      actions.reset(source);
      return ok('Specimen reset to lab defaults.');
    }
    if (['measure', 'check', 'analyse', 'analyze'].includes(head)) {
      const m = actions.measure(source);
      return { ok: true, lines: [`Measurement complete: ${formatMeasurement(m)}`], data: m };
    }
    if (['scan', 'sweep'].includes(head)) {
      const res = actions.scan(source);
      if (res?.error) return fail(res.error);
      return ok('Phase-slice scan started. Watch the slice readout.');
    }
    if (['snapshot', 'save', 'export'].includes(head)) {
      const snap = actions.snapshot(source);
      return { ok: true, lines: [`Snapshot downloaded: ${snap.filename} (${snap.bytes} bytes).`], data: snap };
    }
    if (['orbit', 'autorotate', 'rotate'].includes(head)) {
      const b = parseBoolean(rest) ?? !getState().params.autoOrbit;
      actions.setOrbit(b, source);
      return ok(`Auto-orbit ${b ? 'on' : 'off'}.`);
    }
    if (['status', 'state'].includes(head)) {
      const s = getState();
      const isManifold = s.measurement?.kind === 'manifold';
      const applicable = isManifold
        ? ['x', 'y', 'z', 'w', 't', 'topology'].filter((k) => s.dimensions[k])
        : DIMENSIONS.filter((d) => s.dimensions[d.id]).map((d) => d.id);
      const total = isManifold ? 6 : DIMENSIONS.length;
      return {
        ok: true,
        lines: [
          `Specimen: ${s.subject} · ${s.measurement?.kind || 'unknown'}`,
          `Dimensions: ${applicable.length}/${total} active (${applicable.join(', ')})`,
          `Quality: ${s.quality} · target ${s.targetFps} fps · ${s.playing && s.dimensions.t ? 'playing' : 'frozen'}`,
          `Palette: ${PALETTES[s.params.palette]?.name} · slice z ${s.params.sliceZ} · flow ${s.params.flow}×`,
        ],
        data: { subject: s.subject, dimensions: s.dimensions, activeDimensions: applicable.length, quality: s.quality, targetFps: s.targetFps },
      };
    }
    if (['paper', 'preprint', 'arxiv'].includes(head)) {
      actions.openPaper(source);
      return ok('Opening the LightLab preprint.');
    }
    if (['guide', 'tour', 'docs', 'documentation'].includes(head)) {
      actions.openGuide(source);
      return ok('Opening the lab guide.');
    }
    return fail(`I do not know "${head}". Try "help" or "open poincare".`);
  }

  function openSpecimen(id, source) {
    actions.open(id, source);
    const spec = SPECIMENS.find((s) => s.id === id);
    return {
      ok: true,
      lines: [`Opened ${spec.name} ${spec.symbol}${source === 'agent' ? '' : ' (via agent)'}.`],
      data: { subject: id },
    };
  }

  function applyDimension(dimId, value, source) {
    const next = value === 'toggle' ? !getState().dimensions[dimId] : Boolean(value);
    const res = actions.setDimension(dimId, next, source);
    if (res?.error) return fail(res.error);
    const d = DIMENSIONS.find((x) => x.id === dimId);
    return ok(`${d ? d.name : dimId} ${next ? 'on' : 'off'}.`);
  }

  function ok(message) {
    return { ok: true, lines: [message], data: null };
  }

  function fail(message) {
    return { ok: false, lines: [message], data: null };
  }

  function execute(input, { source = 'agent' } = {}) {
    const text = String(input ?? '').trim();
    if (!text) return { ok: true, lines: [], data: null };
    const segments = text
      .split(/[;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const allLines = [];
    let okAll = true;
    let data = null;
    for (const seg of segments) {
      const res = runOne(seg, source);
      allLines.push(...res.lines);
      if (!res.ok) okAll = false;
      if (res.data !== null) data = res.data;
    }
    return { ok: okAll, lines: allLines, data };
  }

  return { execute, runOne, help: COMMAND_HELP };
}

export function formatMeasurement(m) {
  if (!m) return 'no measurement yet.';
  if (m.kind === 'manifold') {
    return `π₁ order ${m.groupOrder}, H₁ = ${m.h1}, volume ${Number(m.volume).toFixed(5)}, 600-cell ${m.skeleton.vertices} vertices / ${m.skeleton.edges} edges.`;
  }
  const base = `${m.projectionCrossings} projected crossings, ${m.components} component(s), length ${m.length}, curvature ${m.curvatureDeg}°`;
  if (m.kind === 'link' && m.linking?.length) return `${base}, Gauss linking ${m.linking.join(', ')}.`;
  return `${base}, writhe ≈ ${m.writhe}.`;
}

/** Public window.lightlab facade for scripts, consoles, and agents. */
export function createWindowApi({ getState, actions, agent }) {
  return {
    version: LAB_VERSION,
    get state() {
      return JSON.parse(JSON.stringify(getState()));
    },
    command(cmd) {
      return agent.execute(cmd, { source: 'api' });
    },
    open(id) {
      const resolved = resolveSpecimen(id);
      if (!resolved) return { ok: false, error: `unknown specimen ${id}` };
      actions.open(resolved, 'api');
      return { ok: true, subject: resolved };
    },
    dimension(id, on) {
      const dim = dimensionFrom(id);
      if (!dim) return { ok: false, error: `unknown dimension ${id}` };
      const res = actions.setDimension(dim, Boolean(on), 'api');
      if (res?.error) return { ok: false, error: res.error };
      return { ok: true, dimension: dim, on: Boolean(on) };
    },
    param(key, value) {
      const paramKey = PARAM_ALIASES[String(key).toLowerCase()] || (PARAMS[key] ? key : null);
      if (!paramKey) return { ok: false, error: `unknown parameter ${key}` };
      const res = actions.setParam(paramKey, Number(value), 'api');
      return res?.error ? { ok: false, error: res.error } : { ok: true, param: paramKey, value: getState().params[paramKey] };
    },
    palette(value) {
      const idx = resolvePaletteIndex(value);
      if (idx === null) return { ok: false, error: 'unknown palette' };
      actions.setPalette(idx, 'api');
      return { ok: true, palette: idx };
    },
    play() {
      actions.play('api');
      return { ok: true, playing: getState().playing };
    },
    pause() {
      actions.pause('api');
      return { ok: true, playing: getState().playing };
    },
    reset() {
      actions.reset('api');
      return { ok: true };
    },
    measure() {
      return actions.measure('api');
    },
    scan() {
      const res = actions.scan('api');
      return res?.error ? { ok: false, error: res.error } : { ok: true };
    },
    snapshot() {
      return actions.snapshot('api');
    },
    help() {
      return agent.execute('help', { source: 'api' });
    },
    catalogue: {
      version: LAB_VERSION,
      specimens: SPECIMENS.map((s) => ({ id: s.id, name: s.name, symbol: s.symbol, kind: s.kind, tag: s.tag })),
      dimensions: DIMENSIONS.map((d) => ({ id: d.id, label: d.label, name: d.name, group: d.group, hint: d.hint })),
      palettes: PALETTES.map((p, i) => ({ index: i + 1, id: p.id, name: p.name })),
      quality: QUALITY_OPTIONS,
      fpsTargets: FPS_TARGETS,
      commands: COMMAND_HELP,
      params: Object.fromEntries(Object.entries(PARAMS).map(([k, v]) => [k, { min: v.min, max: v.max, step: v.step, label: v.label }])),
    },
  };
}
