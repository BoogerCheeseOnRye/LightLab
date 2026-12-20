// DOM interface for LightLab. All state changes flow through the shared store;
// this module renders panels, handles pointer and keyboard input, and runs the
// agent console against the same deterministic command layer as the public API.

import {
  DIMENSIONS,
  DIMENSION_BY_ID,
  PALETTES,
  PARAMS,
  QUALITY_OPTIONS,
  FPS_TARGETS,
  DEFAULT_DIMENSIONS,
  DEFAULT_PARAMS,
} from '../core/lab-state.js';
import { SPECIMENS, getSpecimen, resolveSpecimen } from '../core/specimens.js';

const PAD2 = (n) => String(n).padStart(2, '0');
const signed = (n, digits = 2) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n).toFixed(digits)}`;
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const POINCARE_DIMS = new Set(['x', 'y', 'z', 'w', 't', 'topology']);
const PARAM_KEYS_VORTEX = ['flow', 'turbulence', 'lift', 'sliceZ', 'oam', 'bloom'];
const PARAM_KEYS_MANIFOLD = ['flow', 'turbulence', 'bloom'];

const INVARIANT_LABELS = {
  crossing: 'Crossing',
  components: 'Components',
  genus: 'Genus',
  determinant: 'Determinant',
  braid: 'Braid',
  alexander: 'Alexander Δ(t)',
  unknotting: 'Unknotting',
  geometry: 'Geometry',
  volume: 'Volume',
  faces: 'Faces',
  cover: 'Universal cover',
  '600-cell': '600-cell',
  spin: 'Structure',
};

const DIM_NAMES = {
  x: 'X axis',
  y: 'Y axis',
  z: 'Z axis',
  w: 'W 4D',
  t: 'Time',
  phase: 'Phase',
  polarization: 'Pol.',
  spectrum: 'Spectrum',
  oam: 'OAM',
  topology: 'Topo.',
};

const GLYPHS = {
  trefoil: `<svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="1.5"><ellipse cx="15" cy="15" rx="12" ry="4.6"/><ellipse cx="15" cy="15" rx="12" ry="4.6" transform="rotate(60 15 15)"/><ellipse cx="15" cy="15" rx="12" ry="4.6" transform="rotate(120 15 15)"/></svg>`,
  cinquefoil: `<svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="1.4"><ellipse cx="15" cy="15" rx="12" ry="3.8"/><ellipse cx="15" cy="15" rx="12" ry="3.8" transform="rotate(36 15 15)"/><ellipse cx="15" cy="15" rx="12" ry="3.8" transform="rotate(72 15 15)"/><ellipse cx="15" cy="15" rx="12" ry="3.8" transform="rotate(108 15 15)"/><ellipse cx="15" cy="15" rx="12" ry="3.8" transform="rotate(144 15 15)"/></svg>`,
  t34: `<svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M15 2.5 L18.1 11.9 L27.5 15 L18.1 18.1 L15 27.5 L11.9 18.1 L2.5 15 L11.9 11.9 Z"/><circle cx="15" cy="15" r="3.4"/><path d="M6 6 L24 24 M24 6 L6 24" opacity=".45"/></svg>`,
  figure8: `<svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M15 15 C10 4 2.5 6.5 4.5 12.8 C6.3 18.4 12.7 18 15 15 Z"/><path d="M15 15 C20 26 27.5 23.5 25.5 17.2 C23.7 11.6 17.3 12 15 15 Z"/><circle cx="15" cy="15" r="1.6" fill="currentColor" stroke="none"/></svg>`,
  hopf: `<svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="15" r="7.2"/><path d="M18 8.6 C25 10 28 15 26 19.5 C24.5 23 20.5 25 16.5 23.5"/><path d="M13 6.5 C8.5 4.5 4.5 7 4 11"/><circle cx="19.2" cy="15" r="1.5" fill="currentColor" stroke="none"/></svg>`,
  poincare: `<svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M15 2.8 L26.2 11 L22 25 L8 25 L3.8 11 Z"/><path d="M15 2.8 L8 25 M15 2.8 L22 25 M3.8 11 L26.2 11" opacity=".55"/><circle cx="15" cy="15" r="2.4" fill="currentColor" stroke="none"/></svg>`,
};

export function initUI({ store, actions, agent, sceneRef }) {
  const $ = (id) => document.getElementById(id);
  const els = {
    boot: $('boot'),
    bootBar: $('bootBar'),
    bootStatus: $('bootStatus'),
    topSubject: $('topSubject'),
    topSymbol: $('topSymbol'),
    fpsPill: $('fpsPill'),
    fpsValue: $('fpsValue'),
    qualityLabel: $('qualityLabel'),
    btnAgent: $('btnAgent'),
    btnGuide: $('btnGuide'),
    specimenList: $('specimenList'),
    invariantGrid: $('invariantGrid'),
    console: $('console'),
    consoleClose: $('consoleClose'),
    subjectIndex: $('subjectIndex'),
    subjectKind: $('subjectKind'),
    subjectName: $('subjectName'),
    subjectTagline: $('subjectTagline'),
    subjectDesc: $('subjectDesc'),
    dimCount: $('dimCount'),
    dimGrid: $('dimGrid'),
    dimHint: $('dimHint'),
    btnReset: $('btnReset'),
    paramList: $('paramList'),
    paramHint: $('paramHint'),
    modeOptions: $('modeOptions'),
    btnMeasure: $('btnMeasure'),
    btnScan: $('btnScan'),
    btnSnapshot: $('btnSnapshot'),
    btnRecenter: $('btnRecenter'),
    sliceReadout: $('sliceReadout'),
    measureGrid: $('measureGrid'),
    logList: $('logList'),
    btnPlay: $('btnPlay'),
    dockTime: $('dockTime'),
    btnOrbit: $('btnOrbit'),
    orbitLabel: $('orbitLabel'),
    hintbar: $('hintbar'),
    btnHintClose: $('btnHintClose'),
    mobileConsoleBtn: $('mobileConsoleBtn'),
    agentModal: $('agentModal'),
    agentLog: $('agentLog'),
    agentSuggest: $('agentSuggest'),
    agentForm: $('agentForm'),
    agentInput: $('agentInput'),
    guideModal: $('guideModal'),
    toast: $('toast'),
  };

  let paramSignature = '';
  let paletteKey = '';
  let toastTimer = 0;
  let modalReturnFocus = null;
  let lastFieldInfo = null;
  let agentHistory = [];
  let agentHistoryIndex = -1;
  let hintTimer = 0;

  const state = () => store.get();
  const activeSpecimen = () => getSpecimen(state().subject);

  // ---------- boot ----------

  function setBoot(progress, status) {
    if (els.bootBar) els.bootBar.style.width = `${Math.max(0, Math.min(100, progress))}%`;
    if (status && els.bootStatus) els.bootStatus.textContent = status;
  }

  function bootReady() {
    setBoot(100, 'Instrument ready');
    window.setTimeout(() => {
      els.boot.classList.add('is-done');
      document.documentElement.dataset.ready = 'true';
    }, 380);
    if (!sessionStorage.getItem('lightlab-tip-shown')) {
      sessionStorage.setItem('lightlab-tip-shown', '1');
      window.setTimeout(() => showToast('Tip: press A to open the agent console. Try “open poincare; on w”.', 3800), 900);
    }
    const qp = new URLSearchParams(window.location.search);
    if (qp.get('guide') === '1') openModal('guideModal');
    if (qp.get('agent') === '1') openModal('agentModal');
  }

  function bootError(error) {
    els.boot.classList.add('is-error');
    if (els.bootStatus) {
      els.bootStatus.textContent = 'WebGL could not start. Use a current browser with hardware acceleration enabled.';
    }
    document.documentElement.dataset.ready = 'error';
    console.error('LightLab boot error:', error);
  }

  // ---------- palette / helpers ----------

  function formatTime(ts) {
    const d = new Date(ts);
    return `${PAD2(d.getHours())}:${PAD2(d.getMinutes())}:${PAD2(d.getSeconds())}`;
  }

  function formatParam(key, value) {
    const def = PARAMS[key];
    const digits = def.step >= 1 ? 0 : 2;
    if (key === 'flow') return `${Number(value).toFixed(2)}×`;
    if (key === 'sliceZ') return signed(Number(value), 2);
    if (key === 'oam') return `${Math.round(value)}`;
    return Number(value).toFixed(digits);
  }

  function showToast(text, ms = 2300) {
    if (!els.toast) return;
    els.toast.textContent = text;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => els.toast.classList.remove('show'), ms);
  }

  function applyCssPalette(palette) {
    const key = palette.id;
    if (key === paletteKey) return;
    paletteKey = key;
    const root = document.documentElement.style;
    root.setProperty('--a1', palette.colors[0]);
    root.setProperty('--a2', palette.colors[1]);
    root.setProperty('--a3', palette.colors[2]);
    root.setProperty('--a4', palette.colors[3]);
  }

  // ---------- static DOM: specimens, dims, options, agent suggestions ----------

  function buildSpecimenList() {
    els.specimenList.innerHTML = SPECIMENS.map(
      (s) => `
      <button class="specimen-item" type="button" role="listitem" data-subject="${s.id}" aria-label="Open ${esc(s.name)} ${esc(s.symbol)}">
        <span class="spec-index">${PAD2(s.index)}</span>
        <span class="spec-glyph" aria-hidden="true">${GLYPHS[s.id] || ''}</span>
        <span class="spec-text"><strong>${esc(s.name)}</strong><small>${esc(s.symbol)} · ${esc(s.short)}</small></span>
      </button>`,
    ).join('');
  }

  function buildDimGrid() {
    els.dimGrid.innerHTML = DIMENSIONS.map(
      (d) => `
      <button class="dim-chip" type="button" data-dim="${d.id}" style="--dc:${d.color}" aria-pressed="false" title="${esc(d.hint)}">
        <span class="dim-glyph" aria-hidden="true">${esc(d.label)}</span>
        <span class="dim-name">${esc(DIM_NAMES[d.id] || d.name)}</span>
      </button>`,
    ).join('');
  }

  function buildOptions() {
    els.modeOptions.innerHTML = `
      <div class="option-row">
        <span class="option-label">Palette</span>
        <div class="swatches" id="swatches" role="group" aria-label="Palette"></div>
      </div>
      <div class="option-selects">
        <label class="option-field"><span>Quality</span>
          <select id="qualitySelect" aria-label="Quality">${QUALITY_OPTIONS.map((q) => `<option value="${q}">${q === 'auto' ? 'Auto · adaptive' : q[0].toUpperCase() + q.slice(1)}</option>`).join('')}</select>
        </label>
        <label class="option-field"><span>FPS target</span>
          <select id="targetSelect" aria-label="FPS target">${FPS_TARGETS.map((f) => `<option value="${f}">${f} fps</option>`).join('')}</select>
        </label>
      </div>
      <div class="toggle-row">
        <span class="option-label">Auto-orbit</span>
        <button id="orbitToggle" class="toggle" type="button" role="switch" aria-label="Auto-orbit" aria-checked="false"></button>
      </div>
      <p id="perfNote" class="hint perf-note">Auto quality aims at your target, capped to the display rate.</p>
    `;
    const swatches = $('swatches');
    swatches.innerHTML = PALETTES.map((p, i) => {
      const bg = `linear-gradient(135deg, ${p.colors[0]} 0%, ${p.colors[2]} 52%, ${p.colors[3]} 100%)`;
      return `<button class="swatch" type="button" data-palette="${i}" style="background:${bg}" title="${esc(p.name)}" aria-label="Palette ${esc(p.name)}"></button>`;
    }).join('');

    const qualitySelect = $('qualitySelect');
    const targetSelect = $('targetSelect');
    const orbitToggle = $('orbitToggle');
    qualitySelect.addEventListener('change', () => actions.setQuality(qualitySelect.value, 'ui'));
    targetSelect.addEventListener('change', () => actions.setTargetFps(Number(targetSelect.value), 'ui'));
    orbitToggle.addEventListener('click', () => actions.setOrbit(!state().params.autoOrbit, 'ui'));
    swatches.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-palette]');
      if (btn) actions.setPalette(Number(btn.dataset.palette), 'ui');
    });
  }

  function buildAgentSuggestions() {
    const suggestions = ['open poincare', 'on w', 'set slice 0.4', 'scan', 'measure', 'set palette 2', 'set quality high', 'status', 'help'];
    els.agentSuggest.innerHTML = suggestions.map((cmd) => `<button class="chip-btn" type="button" data-cmd="${esc(cmd)}">${esc(cmd)}</button>`).join('');
  }

  // ---------- renderers ----------

  function renderSpecimens(s) {
    for (const btn of els.specimenList.querySelectorAll('[data-subject]')) {
      const on = btn.dataset.subject === s.subject;
      btn.classList.toggle('active', on);
      if (on) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
    }
  }

  function renderSubject(s) {
    const spec = getSpecimen(s.subject);
    els.topSubject.textContent = spec.name;
    els.topSymbol.textContent = spec.symbol;
    els.subjectIndex.textContent = `${PAD2(spec.index)} / ${PAD2(SPECIMENS.length)}`;
    els.subjectKind.textContent = spec.kind === 'manifold' ? 'Three-manifold' : spec.kind === 'link' ? 'Vortex link' : 'Vortex knot';
    els.subjectName.textContent = spec.name;
    els.subjectTagline.textContent = spec.tag;
    els.subjectDesc.textContent = spec.description;

    els.invariantGrid.innerHTML = Object.entries(spec.invariants)
      .map(([k, v]) => {
        const label = INVARIANT_LABELS[k] || k;
        return `<div class="inv" title="${esc(label)}: ${esc(v)}"><span class="k">${esc(label)}</span><span class="v">${esc(v)}</span></div>`;
      })
      .join('');
    document.title = `${spec.name} · LightLab`;
  }

  function renderDimensions(s, changed) {
    const spec = activeSpecimen();
    const manifold = spec.kind === 'manifold';
    for (const btn of els.dimGrid.querySelectorAll('[data-dim]')) {
      const d = DIMENSION_BY_ID[btn.dataset.dim];
      const on = Boolean(s.dimensions[d.id]);
      const unavailable = manifold && !POINCARE_DIMS.has(d.id);
      btn.classList.toggle('on', on && !unavailable);
      btn.classList.toggle('unavailable', unavailable);
      btn.disabled = unavailable;
      btn.setAttribute('aria-pressed', String(on && !unavailable));
      if (unavailable) btn.title = `${d.name} applies to vortex specimens only.`;
      else btn.title = d.hint;
    }
    const active = DIMENSIONS.filter((d) => s.dimensions[d.id] && (!manifold || POINCARE_DIMS.has(d.id))).length;
    const total = manifold ? POINCARE_DIMS.size : DIMENSIONS.length;
    els.dimCount.textContent = `${active} / ${total} active`;
    if (changed.has('subject')) {
      els.dimHint.textContent = manifold
        ? 'Poincaré mode uses X, Y, Z, W, T and τ. φ, S, λ and ℓ apply to vortex specimens.'
        : 'Each switch changes the rendering. Hover or focus one for details.';
    }
  }

  function getParamKeys(spec) {
    return spec.kind === 'manifold' ? PARAM_KEYS_MANIFOLD : PARAM_KEYS_VORTEX;
  }

  function buildParams(keys) {
    els.paramList.innerHTML = keys
      .map((key) => {
        const def = PARAMS[key];
        return `
        <div class="param" data-param="${key}" title="${esc(def.hint)}">
          <div class="param-head">
            <label for="param-${key}">${esc(def.label)}</label>
            <output id="param-out-${key}" for="param-${key}">—</output>
          </div>
          <input id="param-${key}" type="range" min="${def.min}" max="${def.max}" step="${def.step}" aria-label="${esc(def.label)}" />
        </div>`;
      })
      .join('');
    paramSignature = keys.join(',');
  }

  function renderParams(s, changed) {
    const spec = getSpecimen(s.subject);
    const keys = getParamKeys(spec);
    if (keys.join(',') !== paramSignature) buildParams(keys);
    for (const key of keys) {
      const def = PARAMS[key];
      const input = $(`param-${key}`);
      const out = $(`param-out-${key}`);
      if (!input || !out) continue;
      const value = s.params[key];
      if (Number(input.value) !== Number(value)) input.value = value;
      const fill = Math.max(0, Math.min(100, ((value - def.min) / (def.max - def.min)) * 100));
      input.style.setProperty('--fill', `${fill}%`);
      out.textContent = formatParam(key, value);
    }
    if (changed.has('subject')) {
      els.paramHint.textContent = spec.kind === 'manifold'
        ? 'Flow, turbulence and bloom shape the manifold scene. Use W to lift the 600-cell.'
        : 'Flow sets the speed of all motion. It does not change geometry.';
    }
  }

  function ensureSelectValue(select, value) {
    const v = String(value);
    if (![...select.options].some((o) => o.value === v)) {
      const opt = document.createElement('option');
      opt.value = v;
      opt.textContent = `${v} fps`;
      select.appendChild(opt);
    }
    select.value = v;
  }

  function renderOptions(s) {
    const swatches = $('swatches');
    if (swatches) {
      for (const sw of swatches.querySelectorAll('[data-palette]')) {
        sw.classList.toggle('on', Number(sw.dataset.palette) === s.params.palette);
      }
    }
    const q = $('qualitySelect');
    if (q) q.value = s.quality;
    const t = $('targetSelect');
    if (t) ensureSelectValue(t, s.targetFps);
    const orbit = $('orbitToggle');
    if (orbit) {
      orbit.classList.toggle('on', Boolean(s.params.autoOrbit));
      orbit.setAttribute('aria-checked', String(Boolean(s.params.autoOrbit)));
    }
  }

  function measureTiles(s) {
    const spec = activeSpecimen();
    const m = s.measurement;
    if (spec.kind === 'manifold') {
      return [
        ['π₁', 'I*', 'order 120'],
        ['H₁', '0', 'trivial homology'],
        ['Volume', Number(m.volume).toFixed(5), 'π²/60·unit curvature'],
        ['600-cell', '120 V', '720 E · 600 cells'],
      ];
    }
    const link = m.kind === 'link';
    const tiles = [
      ['Projected crossings', String(m.projectionCrossings), 'min over 18 directions'],
    ];
    if (link) {
      const lk = m.linking?.[0] ?? 0;
      tiles.push(['Gauss linking', signed(lk, 2), 'double integral estimate']);
    } else {
      tiles.push(['Writhe (est.)', signed(m.writhe, 2), 'Gauss integral']);
    }
    tiles.push(['Total curvature', `${Number(m.curvatureDeg).toFixed(1)}°`, link ? 'Fáry–Milnor: each loop ≥ 360°' : 'Fáry–Milnor ≥ 720°']);
    tiles.push(['Length', Number(m.length).toFixed(2), 'sampled centerline units']);
    return tiles;
  }

  function renderMeasure(s) {
    const spec = activeSpecimen();
    const manifold = spec.kind === 'manifold';
    const scanning = Boolean(s.scan?.active);
    els.btnScan.disabled = manifold || scanning;
    els.btnScan.textContent = scanning ? `◼ Scanning ${s.scan.index}/${s.scan.total}` : '⇶ Slice scan';
    els.btnScan.title = manifold ? 'Slice scan applies to vortex specimens.' : schedulingScanTitle(scanning);
    els.measureGrid.innerHTML = measureTiles(s)
      .map(
        ([k, v, sub]) => `
        <div class="measure-tile">
          <span class="k">${esc(k)}</span>
          <span class="v">${esc(v)}</span>
          <span class="s">${esc(sub)}</span>
        </div>`,
      )
      .join('');
  }

  function schedulingScanTitle(active) {
    return active ? 'Scan in progress. Wait for it to finish.' : 'Sweep the phase slice through the knot and count phase zeros.';
  }

  function readoutMarkup(s) {
    const spec = activeSpecimen();
    if (spec.kind === 'manifold') {
      return 'Universal cover <b>S³</b> · 120 images per geodesic · 600-cell <b>120 V / 720 E</b>';
    }
    if (s.scan?.active) {
      const z = s.scan.z ?? s.params.sliceZ;
      const extra = lastFieldInfo && lastFieldInfo.mode !== 'manifold' ? ` · <b>${lastFieldInfo.zeroCount}</b> zero${lastFieldInfo.zeroCount === 1 ? '' : 's'}` : '';
      return `Slice scan <b>${s.scan.index}/${s.scan.total}</b> · z = <b>${signed(z, 2)}</b>${extra}`;
    }
    if (lastFieldInfo && lastFieldInfo.mode !== 'manifold') {
      return `Phase slice z = <b>${signed(lastFieldInfo.sliceZ, 2)}</b> · <b>${lastFieldInfo.zeroCount}</b> phase zero${lastFieldInfo.zeroCount === 1 ? '' : 's'} · total charge <b>${signed(lastFieldInfo.chargeSum, 0)}</b>`;
    }
    return 'Phase slice: sampling the complex field…';
  }

  function renderReadout(s) {
    els.sliceReadout.innerHTML = readoutMarkup(s);
    els.sliceReadout.classList.toggle('scanning', Boolean(s.scan?.active));
  }

  function renderLog(s) {
    const items = s.log.slice(-9).reverse();
    els.logList.innerHTML = items
      .map((e) => `<li class="log-item ${esc(e.kind || 'info')}"><span class="log-time">${esc(formatTime(e.at))}</span><span class="log-msg">${esc(e.text)}</span></li>`)
      .join('');
  }

  function renderTransport(s) {
    const frozen = !s.playing || !s.dimensions.t;
    els.btnPlay.textContent = frozen ? '▶' : '❚❚';
    els.btnPlay.title = frozen ? 'Run time (Space). If T is off, this also turns T on.' : 'Freeze time (Space)';
    els.btnPlay.setAttribute('aria-label', frozen ? 'Play' : 'Pause');
    els.btnOrbit.classList.toggle('on', Boolean(s.params.autoOrbit));
    els.orbitLabel.textContent = s.params.autoOrbit ? 'orbit on' : 'orbit off';
    els.dockTime.textContent = formatDockTime(lastPerf?.flowTime ?? 0);
    const tip = livePerf ? `${fpsText(livePerf.fps)}` : '';
    void tip;
  }

  function formatDockTime(t) {
    const safe = Math.max(0, Number.isFinite(t) ? t : 0);
    const mins = Math.floor(safe / 60);
    const secs = safe - mins * 60;
    return `t ${PAD2(mins)}:${secs.toFixed(1).padStart(4, '0')}`;
  }

  function fpsText(fps) {
    return `${Number.isFinite(fps) && fps > 0 ? Math.round(fps) : '—'} fps`;
  }

  function renderAll(s, changed) {
    const spec = getSpecimen(s.subject);
    applyCssPalette(PALETTES[s.params.palette] || PALETTES[0]);
    renderSpecimens(s);
    if (changed.has('subject') || changed.has('log') || !els.subjectName.dataset.ready) {
      els.subjectName.dataset.ready = '1';
      renderSubject(s);
    }
    renderDimensions(s, changed);
    renderParams(s, changed);
    renderOptions(s);
    renderMeasure(s);
    renderReadout(s);
    renderLog(s);
    renderTransport(s);
    void spec;
  }

  // ---------- live performance ----------

  let livePerf = null;
  let lastPerf = null;

  function handlePerformance(diag) {
    livePerf = diag;
    lastPerf = diag;
    const effectiveTarget = diag.effectiveTarget || diag.targetFps;
    const ratio = effectiveTarget > 0 ? diag.fps / effectiveTarget : 0;
    els.fpsValue.textContent = fpsText(diag.fps);
    const resNote = diag.mode === 'auto' && diag.resScale < 0.985 ? ` ${Math.round(diag.resScale * 100)}%` : '';
    const modeLabel = diag.mode === 'auto' ? `Auto · ${diag.label}${resNote}` : diag.label;
    els.qualityLabel.textContent = diag.mode === 'auto' ? `Auto · ${diag.label}` : diag.label;
    els.fpsPill.classList.toggle('good', ratio >= 0.88);
    els.fpsPill.classList.toggle('warn', ratio >= 0.62 && ratio < 0.88);
    els.fpsPill.classList.toggle('bad', ratio < 0.62);
    els.fpsPill.title = [
      `${fpsText(diag.fps)} · ${Number(diag.frameMs || 0).toFixed(1)} ms`,
      `${modeLabel} · DPR ${Number(diag.dpr).toFixed(2)}${diag.mode === 'auto' && diag.resScale < 0.985 ? ` · ${Math.round(diag.resScale * 100)}% internal resolution` : ''}`,
      `target ${diag.targetFps} fps${diag.mode === 'auto' ? ` · display ${diag.displayHz} Hz → budget ${effectiveTarget} fps` : ''}`,
      `${diag.drawCalls} draw calls · ${Math.round((diag.triangles || 0) / 1000)}k triangles`,
    ].join('  ·  ');
    els.dockTime.textContent = formatDockTime(diag.flowTime ?? 0);
    updatePerfNote(diag);
  }

  function updatePerfNote(info) {
    const note = $('perfNote');
    if (!note) return;
    if (info.mode === 'auto') {
      const res = info.resScale && info.resScale < 0.985 ? `, internal resolution ${Math.round(info.resScale * 100)}%` : '';
      note.textContent = `Auto aims for ${info.effectiveTarget} fps: display ${info.displayHz} Hz, request ${info.targetFps} fps. Current tier: ${info.label}${res}.`;
    } else {
      note.textContent = `Manual ${info.label} quality · rendering target ${info.targetFps} fps. Auto is off.`;
    }
  }

  function handleQualityChange(info) {
    const modeLabel = info.mode === 'auto' ? `Auto · ${info.label}` : info.label;
    els.qualityLabel.textContent = modeLabel;
    updatePerfNote(info);
    const q = $('qualitySelect');
    if (q && q.value !== state().quality) q.value = state().quality;
  }

  function pulseMeasure() {
    for (const tile of els.measureGrid.querySelectorAll('.measure-tile')) {
      tile.classList.remove('flash');
      // Restart the CSS animation.
      void tile.offsetWidth;
      tile.classList.add('flash');
    }
  }

  function handleFieldInfo(info) {
    lastFieldInfo = info;
    renderReadout(state());
  }

  // ---------- modals ----------

  function anyModalOpen() {
    return !els.agentModal.hidden || !els.guideModal.hidden;
  }

  function openModal(id) {
    const el = $(id);
    if (!el) return;
    if (id !== 'agentModal') els.agentModal.hidden = true;
    if (id !== 'guideModal') els.guideModal.hidden = true;
    if (!modalReturnFocus) modalReturnFocus = document.activeElement;
    el.hidden = false;
    els.console.classList.remove('open');
    updateMobileButton();
    if (id === 'agentModal') {
      window.setTimeout(() => els.agentInput.focus(), 30);
    } else {
      const closeBtn = el.querySelector('.modal-close');
      if (closeBtn) window.setTimeout(() => closeBtn.focus(), 30);
    }
  }

  function closeModal(id) {
    const el = $(id);
    if (!el || el.hidden) return;
    el.hidden = true;
    if (anyModalOpen()) return;
    if (modalReturnFocus && typeof modalReturnFocus.focus === 'function') {
      try {
        modalReturnFocus.focus();
      } catch {
        /* ignore */
      }
    }
    modalReturnFocus = null;
  }

  function closeAllModals() {
    els.agentModal.hidden = true;
    els.guideModal.hidden = true;
    modalReturnFocus = null;
  }

  // ---------- mobile console ----------

  function updateMobileButton() {
    const open = els.console.classList.contains('open');
    els.mobileConsoleBtn.textContent = open ? 'Close' : 'Controls';
    els.mobileConsoleBtn.setAttribute('aria-expanded', String(open));
  }

  function setConsoleOpen(open) {
    els.console.classList.toggle('open', open);
    updateMobileButton();
  }

  // ---------- agent console ----------

  function appendAgentLine(text, cls = 'out') {
    if (text === '') {
      const blank = document.createElement('div');
      blank.className = 'agent-line blank';
      els.agentLog.appendChild(blank);
    } else {
      const line = document.createElement('div');
      line.className = `agent-line ${cls}`;
      line.textContent = text;
      els.agentLog.appendChild(line);
    }
    els.agentLog.scrollTop = els.agentLog.scrollHeight;
  }

  function runAgentCommand(raw) {
    const cmd = raw.trim();
    if (!cmd) return;
    agentHistory.push(cmd);
    agentHistoryIndex = agentHistory.length;
    appendAgentLine(cmd, 'cmd');
    const result = agent.execute(cmd, { source: 'agent' });
    if (result.lines.length === 0) appendAgentLine('(no output)', 'dim');
    for (const line of result.lines) appendAgentLine(line, result.ok ? 'out' : 'err');
    appendAgentLine('', 'blank');
    els.agentLog.scrollTop = els.agentLog.scrollHeight;
  }

  function initAgentConsole() {
    buildAgentSuggestions();
    appendAgentLine('LightLab agent ready. 11 commands · window.lightlab exposed.', 'dim');
    appendAgentLine('Try “open poincare; on w; measure” or “help”.', 'dim');
    appendAgentLine('', 'blank');

    els.agentForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = els.agentInput.value;
      if (!value.trim()) return;
      runAgentCommand(value);
      els.agentInput.value = '';
    });
    els.agentSuggest.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-cmd]');
      if (!btn) return;
      runAgentCommand(btn.dataset.cmd);
      els.agentInput.focus();
    });
    els.agentInput.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (!agentHistory.length) return;
        agentHistoryIndex = Math.max(0, agentHistoryIndex - 1);
        els.agentInput.value = agentHistory[agentHistoryIndex] || '';
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        agentHistoryIndex = Math.min(agentHistory.length, agentHistoryIndex + 1);
        els.agentInput.value = agentHistory[agentHistoryIndex] || '';
      }
    });
  }

  // ---------- event wiring ----------

  function bindEvents() {
    els.specimenList.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-subject]');
      if (!btn) return;
      actions.open(btn.dataset.subject, 'ui');
    });

    els.dimGrid.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-dim]');
      if (!btn || btn.disabled) return;
      const d = DIMENSION_BY_ID[btn.dataset.dim];
      const current = Boolean(state().dimensions[d.id]);
      const res = actions.setDimension(d.id, !current, 'ui');
      if (res?.error) showToast(res.error);
      els.dimHint.textContent = d.hint;
    });
    const hintForDim = (event) => {
      const btn = event.target.closest?.('[data-dim]');
      if (!btn) return;
      const d = DIMENSION_BY_ID[btn.dataset.dim];
      if (d) els.dimHint.textContent = d.hint;
    };
    els.dimGrid.addEventListener('pointerover', hintForDim);
    els.dimGrid.addEventListener('focusin', hintForDim);

    els.paramList.addEventListener('input', (event) => {
      const input = event.target.closest('input[type="range"]');
      if (!input) return;
      const key = input.dataset.param || input.closest('.param')?.dataset.param;
      if (!key) return;
      actions.setParam(key, Number(input.value), 'ui');
    });
    const paramHintFor = (event) => {
      const row = event.target.closest?.('.param');
      if (!row) return;
      const def = PARAMS[row.dataset.param];
      if (def) els.paramHint.textContent = def.hint;
    };
    els.paramList.addEventListener('pointerover', paramHintFor);
    els.paramList.addEventListener('focusin', paramHintFor);

    els.btnReset.addEventListener('click', () => actions.reset('ui'));
    els.btnMeasure.addEventListener('click', () => {
      actions.measure('ui');
      showToast('Measurement updated. See the tiles and the lab log.', 1800);
    });
    els.btnScan.addEventListener('click', () => {
      const spec = activeSpecimen();
      if (spec.kind === 'manifold') {
        showToast('Slice scan applies to vortex specimens.');
        return;
      }
      const res = actions.scan('ui');
      if (res?.error) showToast(res.error);
    });
    els.btnSnapshot.addEventListener('click', () => {
      const res = actions.snapshot('ui');
      if (res?.ok) showToast(`Saved ${res.filename}`, 2600);
      else if (res?.error) showToast(res.error);
    });
    els.btnRecenter.addEventListener('click', () => {
      sceneRef.current?.recenter();
      showToast('Camera recentred.', 1400);
    });

    els.btnPlay.addEventListener('click', () => {
      const s = state();
      if (!s.playing || !s.dimensions.t) actions.play('ui');
      else actions.pause('ui');
    });
    els.btnOrbit.addEventListener('click', () => actions.setOrbit(!state().params.autoOrbit, 'ui'));

    els.btnHintClose.addEventListener('click', () => {
      els.hintbar.style.display = 'none';
    });

    els.btnAgent.addEventListener('click', () => openModal('agentModal'));
    els.btnGuide.addEventListener('click', () => openModal('guideModal'));
    for (const btn of document.querySelectorAll('[data-open-guide]')) {
      btn.addEventListener('click', () => openModal('guideModal'));
    }
    for (const closer of document.querySelectorAll('[data-close]')) {
      closer.addEventListener('click', () => closeModal(closer.closest('.modal')?.id));
    }

    els.mobileConsoleBtn.addEventListener('click', () => {
      setConsoleOpen(!els.console.classList.contains('open'));
    });
    els.consoleClose.addEventListener('click', () => setConsoleOpen(false));

    els.fpsPill.addEventListener('click', () => {
      if (window.innerWidth <= 1180) setConsoleOpen(true);
      window.setTimeout(() => {
        const opts = $('modeOptions');
        if (opts) opts.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, window.innerWidth <= 1180 ? 360 : 0);
    });

    document.addEventListener('keydown', (event) => {
      const key = event.key;
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      if (key === 'Escape') {
        if (anyModalOpen()) {
          closeModal(els.agentModal.hidden ? 'guideModal' : 'agentModal');
          return;
        }
        if (els.console.classList.contains('open')) setConsoleOpen(false);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && key.toLowerCase() === 'k') {
        event.preventDefault();
        openModal('agentModal');
        return;
      }
      if (typing) return;
      if (anyModalOpen()) return;

      if (key === ' ') {
        event.preventDefault();
        const s = state();
        if (!s.playing || !s.dimensions.t) actions.play('ui');
        else actions.pause('ui');
      } else if (key === 'a' || key === 'A') {
        event.preventDefault();
        openModal('agentModal');
      } else if (key === 'g' || key === 'G' || key === '?') {
        event.preventDefault();
        openModal('guideModal');
      } else if (key === 'o' || key === 'O') {
        event.preventDefault();
        actions.setOrbit(!state().params.autoOrbit, 'ui');
      } else if (key === 'm' || key === 'M') {
        event.preventDefault();
        actions.measure('ui');
        showToast('Measurement updated.', 1500);
      } else if (key === 'r' || key === 'R') {
        event.preventDefault();
        sceneRef.current?.recenter();
      } else if (/^[1-6]$/.test(key)) {
        const spec = SPECIMENS[Number(key) - 1];
        if (spec) actions.open(spec.id, 'ui');
      }
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 1180) {
        els.console.classList.remove('open');
        updateMobileButton();
      }
    });
  }

  // ---------- boot ----------

  buildSpecimenList();
  buildDimGrid();
  buildOptions();
  initAgentConsole();
  bindEvents();
  renderAll(store.get(), new Set(['quality', 'params', 'dimensions', 'subject']));

  const unsubscribe = store.subscribe((s, changed) => renderAll(s, changed));

  return {
    setBoot,
    bootReady,
    bootError,
    handlePerformance,
    handleQualityChange,
    handleFieldInfo,
    pulseMeasure,
    showToast,
    openModal,
    closeModal,
    dispose: unsubscribe,
  };
}
