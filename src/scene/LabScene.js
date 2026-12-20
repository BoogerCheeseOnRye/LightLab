// LabScene owns the WebGL renderer, camera, post-processing, adaptive quality,
// and switching between vortex and Poincaré layers.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { makeSharedUniforms, applySharedPalette, GradeShader } from './shaders.js';
import { createBackground, createStarfield } from './background.js';
import { KnotLayer } from './knot-layer.js';
import { PoincareLayer } from './poincare-layer.js';
import { getSpecimen, getSpecimenCurves } from '../core/specimens.js';
import { PALETTES, QUALITY_PROFILES, resolvePaletteIndex } from '../core/lab-state.js';

const AUTO_TIERS = ['battery', 'balanced', 'high', 'ultra'];
const TIER_LABEL = { battery: 'Battery', balanced: 'Balanced', high: 'High', ultra: 'Ultra' };

/** State stores a zero-based palette index; clamp anything unexpected to 0. */
function paletteIndexValue(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 0 && n < PALETTES.length ? n : 0;
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

/**
 * Estimate the display refresh rate with a short, render-free rAF probe.
 * Auto quality uses min(user target, display Hz) so a 60 Hz screen is not
 * punished for not reaching 120 fps.
 */
async function measureDisplayHz() {
  if (document.hidden || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return 60;
  const samples = [];
  let last = performance.now();
  const deadline = last + 900;
  for (let i = 0; i < 16; i += 1) {
    const now = await Promise.race([nextFrame(), new Promise((r) => setTimeout(() => r(null), 250))]);
    if (now === null) break;
    const dt = now - last;
    last = now;
    if (i > 1 && dt > 1) samples.push(dt);
    if (now > deadline) break;
  }
  if (!samples.length) return 60;
  samples.sort((a, b) => a - b);
  const median = samples[Math.floor(samples.length / 2)];
  let hz = 1000 / Math.max(1, median);
  const common = [60, 75, 90, 120, 144, 165, 180, 240, 360];
  let best = null;
  for (const c of common) {
    const d = Math.abs(hz - c);
    if (d <= Math.max(2.5, c * 0.05) && (!best || d < best.d)) best = { c, d };
  }
  if (best) hz = best.c;
  return Math.min(360, Math.max(30, Math.round(hz)));
}

export class LabScene {
  constructor(canvas, store, callbacks = {}) {
    this.canvas = canvas;
    this.store = store;
    this.callbacks = callbacks;
    this.flowTime = 0;
    this.ready = false;
    this.currentSubject = null;
    this.mode = 'vortex';
    this.currentLayer = null;
    this.knotLayer = null;
    this.poincareLayer = null;
    this.paletteIndex = 0;
    this.dpr = 1;
    this.displayHz = 60;
    this.autoTier = window.innerWidth < 840 ? 'balanced' : 'high';
    this.autoMaxTier = window.innerWidth < 840 ? 'high' : 'ultra';
    this.autoResScale = 1;
    this.minAutoResScale = 0.5;
    this.effectiveKey = 'high';
    this.effectiveProfile = QUALITY_PROFILES.high;
    this.qualityMode = 'auto';
    this.fps = 0;
    this.frameMs = 16.7;
    this.renderInfo = { calls: 0, triangles: 0, points: 0, lines: 0 };
    this.perfAcc = { frames: 0, time: 0 };
    this.badWindows = 0;
    this.goodWindows = 0;
    this.tween = null;
    this.interacting = false;
    this.sliceDirty = false;
    this.lastFieldBuild = 0;
    this.pendingSliceZ = null;
    this.raf = 0;
    this.lastNow = 0;
    this.fieldInfo = null;

    this.setupRenderer();
    this.setupScene();
    this.setupComposer();
    this.bindEvents();
    this.unsubscribe = store.subscribe((state, changed, meta) => this.handleStoreChange(state, changed, meta));
  }

  setupRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x02030a, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.info.autoReset = false;
  }

  setupScene() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 140);
    this.camera.position.set(2.3, 1.55, 3.4);

    const state = this.store.get();
    this.paletteIndex = paletteIndexValue(state.params.palette);
    this.palette = PALETTES[this.paletteIndex];
    this.shared = makeSharedUniforms(this.palette);
    applySharedPalette(this.shared, this.palette);

    this.background = createBackground(this.renderer, this.shared);
    this.scene.add(this.background);
    this.stars = createStarfield(this.shared, this.palette, 840);
    this.scene.add(this.stars);

    this.vortexRoot = new THREE.Group();
    this.poincareRoot = new THREE.Group();
    this.poincareRoot.visible = false;
    this.scene.add(this.vortexRoot, this.poincareRoot);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.58;
    this.controls.zoomSpeed = 0.72;
    this.controls.minDistance = 2.3;
    this.controls.maxDistance = 11.5;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.36;
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  setupComposer() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.46, 0.55, 0.76);
    this.gradePass = new ShaderPass(GradeShader);
    this.gradePass.uniforms.uAberration.value = 0.0045;
    this.gradePass.uniforms.uVignette.value = 0.4;
    this.gradePass.uniforms.uGrain.value = 0.016;
    this.smaaPass = new SMAAPass();
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.gradePass);
    this.composer.addPass(this.smaaPass);
    this.composer.addPass(this.outputPass);
    this.composer.setSize(w, h);
  }

  bindEvents() {
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    this.controls.addEventListener('start', () => {
      this.interacting = true;
      if (this.tween) {
        this.tween = null;
        this.controls.enabled = true;
      }
    });
    this.controls.addEventListener('end', () => {
      this.interacting = false;
    });
    this.onVisibility = () => {
      this.perfAcc.frames = 0;
      this.perfAcc.time = 0;
      this.badWindows = 0;
      this.goodWindows = 0;
    };
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  async start() {
    this.displayHz = await measureDisplayHz();
    this.qualityMode = this.store.get().quality;
    this.applyQuality({ reason: 'init', silent: true });
    this.flowTime = 0;
    this.loadSubject(this.store.get(), { immediate: true, resetTime: false });
    this.lastNow = performance.now();
    this.ready = true;
    this.raf = requestAnimationFrame((now) => this.frame(now));
    this.callbacks.onReady?.();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
  }

  qualityInfo(extra = {}) {
    const state = this.store.get();
    const effectiveTarget = state.quality === 'auto' ? Math.min(state.targetFps, this.displayHz) : state.targetFps;
    return {
      mode: state.quality,
      effective: this.effectiveKey,
      label: TIER_LABEL[this.effectiveKey] || this.effectiveKey,
      dpr: this.dpr,
      displayHz: this.displayHz,
      targetFps: state.targetFps,
      effectiveTarget,
      autoTier: this.autoTier,
      resScale: state.quality === 'auto' ? this.autoResScale : 1,
      fps: this.fps,
      frameMs: this.frameMs,
      reason: '',
      ...extra,
    };
  }

  applyQuality({ reason = '', silent = false, extra = {} } = {}) {
    const state = this.store.get();
    const mode = state.quality;
    this.qualityMode = mode;
    let key = mode === 'auto' ? this.autoTier : mode;
    if (!QUALITY_PROFILES[key]) key = 'high';
    const prev = this.effectiveKey;
    this.effectiveKey = key;
    this.effectiveProfile = QUALITY_PROFILES[key];
    const baseDpr = Math.min(window.devicePixelRatio || 1, this.effectiveProfile.dprCap);
    // Last-resort auto tier: render below native resolution on very slow GPUs.
    const dpr = Math.max(0.3, baseDpr * (mode === 'auto' ? this.autoResScale : 1));
    this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.shared.uPixelRatio.value = dpr;
    this.composer.setPixelRatio(dpr);
    this.smaaPass.enabled = this.effectiveProfile.smaa;
    this.bloomPass.enabled = this.effectiveProfile.bloom;
    this.resize();
    this.currentLayer?.setQuality(this.effectiveProfile);
    if (this.ready && this.mode === 'vortex' && this.knotLayer) {
      this.refreshSliceField(state.params.sliceZ, state);
    }
    if (!silent) {
      this.callbacks.onQualityChange?.(this.qualityInfo({ reason, previous: prev, changed: prev !== key, ...extra }));
    }
  }

  currentPalette(state = this.store.get()) {
    const idx = paletteIndexValue(state.params.palette);
    return { idx, palette: PALETTES[idx] };
  }

  applyPalette(idx) {
    this.paletteIndex = idx;
    this.palette = PALETTES[idx];
    applySharedPalette(this.shared, this.palette);
    this.background?.userData.rebake?.();
    this.stars?.userData.setPalette?.(this.palette);
    this.knotLayer?.setPalette(this.palette);
    this.poincareLayer?.setPalette(this.palette);
  }

  loadSubject(state, { immediate = false, resetTime = true } = {}) {
    const spec = getSpecimen(state.subject);
    const { idx, palette } = this.currentPalette(state);
    this.applyPalette(idx);
    if (resetTime) this.flowTime = 0;
    this.lastSliceZ = null;

    if (this.knotLayer) {
      this.vortexRoot.remove(this.knotLayer.group);
      this.knotLayer.dispose();
      this.knotLayer = null;
    }
    this.vortexRoot.visible = false;
    this.poincareRoot.visible = false;
    this.currentSubject = spec.id;
    this.mode = spec.mode;

    if (spec.mode === 'vortex') {
      const curves = getSpecimenCurves(spec.id);
      this.knotLayer = new KnotLayer(spec, curves, this.shared, {
        onFieldInfo: (info) => this.handleFieldInfo(info),
        profile: this.effectiveProfile,
      });
      this.knotLayer.setPalette(palette);
      this.knotLayer.setQuality(this.effectiveProfile);
      this.knotLayer.tick(this.flowTime, 0.016, state);
      this.vortexRoot.add(this.knotLayer.group);
      this.vortexRoot.visible = true;
      this.currentLayer = this.knotLayer;
      this.refreshSliceField(state.params.sliceZ, state);
    } else {
      if (!this.poincareLayer) {
        this.poincareLayer = new PoincareLayer(this.shared);
        this.poincareLayer.setPalette(palette);
        this.poincareRoot.add(this.poincareLayer.group);
      }
      this.poincareLayer.setQuality(this.effectiveProfile);
      this.poincareRoot.visible = true;
      this.currentLayer = this.poincareLayer;
      this.fieldInfo = null;
      this.callbacks.onFieldInfo?.({ mode: 'manifold', zeroCount: 0, chargeSum: 0, sliceZ: 0, fieldSize: 0 });
    }

    this.currentLayer?.tick(this.flowTime, 0.016, state);
    this.flyCamera(spec, immediate);
  }

  flyCamera(spec, immediate = false) {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const fit = aspect < 0.85 ? 1.22 : 1.12;
    const dist = Math.min(10.8, spec.camera.distance * fit);
    const el = spec.camera.elevation;
    const az = 0.62;
    const toPos = new THREE.Vector3(
      Math.sin(az) * Math.cos(el) * dist,
      Math.sin(el) * dist,
      Math.cos(az) * Math.cos(el) * dist,
    );
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (immediate || reduced) {
      this.camera.position.copy(toPos);
      this.controls.target.set(0, 0, 0);
      this.tween = null;
      this.controls.enabled = true;
      this.controls.update();
      return;
    }
    this.tween = {
      fromPos: this.camera.position.clone(),
      toPos,
      fromTarget: this.controls.target.clone(),
      toTarget: new THREE.Vector3(0, 0, 0),
      t: 0,
      dur: 1.05,
    };
    this.controls.enabled = false;
  }

  recenter() {
    const state = this.store.get();
    this.flyCamera(getSpecimen(state.subject), false);
  }

  updateTween(dt) {
    if (!this.tween) return;
    const tw = this.tween;
    tw.t = Math.min(1, tw.t + dt / tw.dur);
    const k = tw.t;
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    this.camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
    this.controls.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
    this.camera.lookAt(this.controls.target);
    if (k >= 1) {
      this.tween = null;
      this.controls.enabled = true;
      this.controls.update();
    }
  }

  handleFieldInfo(info) {
    this.fieldInfo = info;
    this.callbacks.onFieldInfo?.(info);
  }

  refreshSliceField(sliceZ, state = this.store.get()) {
    if (!this.knotLayer || this.mode !== 'vortex') return;
    this.lastSliceZ = sliceZ;
    this.pendingSliceZ = null;
    this.sliceDirty = false;
    this.lastFieldBuild = performance.now();
    this.knotLayer.updateField(sliceZ, this.effectiveProfile.fieldSize);
    void state;
  }

  handleStoreChange(state, changed, meta = {}) {
    if (!this.ready) return;
    if (changed.has('subject')) {
      this.loadSubject(state, { immediate: false, resetTime: true });
      return;
    }
    if (changed.has('params')) {
      const { idx } = this.currentPalette(state);
      if (idx !== this.paletteIndex) this.applyPalette(idx);
      if (this.knotLayer && state.params.sliceZ !== this.lastSliceZ) {
        // Throttle CPU field rebuilds while a slider is dragged or a scan runs.
        this.pendingSliceZ = state.params.sliceZ;
        this.sliceDirty = true;
      }
    }
    if (changed.has('quality')) {
      if (state.quality === 'auto') this.autoTier = window.innerWidth < 840 ? 'balanced' : 'high';
      this.autoResScale = 1;
      this.badWindows = 0;
      this.goodWindows = 0;
      this.applyQuality({ reason: 'manual', extra: { source: meta.source || 'ui' } });
    }
    if (changed.has('targetFps')) {
      this.badWindows = 0;
      this.goodWindows = 0;
      this.callbacks.onQualityChange?.(this.qualityInfo({ reason: 'target' }));
    }
  }

  resetClock() {
    this.flowTime = 0;
  }

  frame(now) {
    this.raf = requestAnimationFrame((t) => this.frame(t));
    const rawDt = (now - this.lastNow) / 1000;
    this.lastNow = now;
    const dt = Math.min(0.05, Math.max(0.0001, Number.isFinite(rawDt) ? rawDt : 0.016));
    const state = this.store.get();
    if (this.sliceDirty && this.knotLayer && this.mode === 'vortex' && now - this.lastFieldBuild > 55) {
      this.refreshSliceField(this.pendingSliceZ ?? state.params.sliceZ, state);
    }
    const active = state.playing && state.dimensions.t;
    if (active) this.flowTime += dt * state.params.flow;

    if (!this.tween) {
      this.controls.autoRotate = Boolean(state.params.autoOrbit) && !this.interacting;
      this.controls.autoRotateSpeed = this.mode === 'poincare' ? 0.3 : 0.38;
      this.controls.update();
    } else {
      this.updateTween(dt);
    }

    this.shared.uTime.value = this.flowTime;
    this.shared.uFlow.value = state.params.flow;
    this.shared.uPixelRatio.value = this.dpr;

    this.currentLayer?.tick(this.flowTime, dt, state);

    this.bloomPass.strength = 0.32 * state.params.bloom;
    this.bloomPass.radius = this.mode === 'poincare' ? 0.58 : 0.46;
    this.bloomPass.threshold = 0.86;
    this.gradePass.uniforms.uTime.value = now * 0.001;

    this.renderer.info.reset();
    this.composer.render(dt);
    this.renderInfo = {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      points: this.renderer.info.render.points,
      lines: this.renderer.info.render.lines,
    };

    this.samplePerformance(rawDt, now, state);
  }

  samplePerformance(rawDt, now, state) {
    if (!Number.isFinite(rawDt) || rawDt <= 0 || rawDt > 1.25) return;
    this.perfAcc.frames += 1;
    this.perfAcc.time += rawDt;
    if (this.perfAcc.time < 0.5) return;

    const rawFps = this.perfAcc.frames / this.perfAcc.time;
    this.fps = Math.round(rawFps * 10) / 10;
    this.frameMs = Math.round((this.perfAcc.time / this.perfAcc.frames) * 1000 * 100) / 100;
    this.perfAcc.frames = 0;
    this.perfAcc.time = 0;

    if (this.qualityMode === 'auto') {
      const effectiveTarget = Math.min(state.targetFps, this.displayHz);
      if (rawFps < effectiveTarget * 0.82) {
        this.badWindows += 1;
        this.goodWindows = 0;
      } else if (rawFps > effectiveTarget * 1.08) {
        this.goodWindows += 1;
        this.badWindows = 0;
      } else {
        this.badWindows = 0;
        this.goodWindows = 0;
      }

      const idx = AUTO_TIERS.indexOf(this.autoTier);
      const maxIdx = AUTO_TIERS.indexOf(this.autoMaxTier);
      if (this.badWindows >= 2) {
        if (idx > 0) {
          const next = AUTO_TIERS[idx - 1];
          this.autoTier = next;
          this.autoResScale = 1;
          this.badWindows = 0;
          this.goodWindows = 0;
          this.applyQuality({
            reason: 'auto-down',
            extra: { source: 'auto', fpsAtChange: this.fps, autoTier: next, resScale: 1 },
          });
        } else if (this.autoResScale > this.minAutoResScale + 0.01) {
          // Already on the lightest tier and still slow: lower the internal
          // render resolution in steps before giving up on the frame budget.
          this.autoResScale = Math.max(this.minAutoResScale, this.autoResScale * 0.8);
          this.badWindows = 0;
          this.goodWindows = 0;
          this.applyQuality({
            reason: 'auto-res',
            extra: { source: 'auto', fpsAtChange: this.fps, autoTier: this.autoTier, resScale: this.autoResScale },
          });
        } else {
          this.badWindows = 0;
        }
      } else if (this.goodWindows >= 12) {
        if (this.autoResScale < 0.999) {
          this.autoResScale = Math.min(1, this.autoResScale * 1.15);
          this.badWindows = 0;
          this.goodWindows = 0;
          this.applyQuality({
            reason: 'auto-up',
            extra: { source: 'auto', fpsAtChange: this.fps, autoTier: this.autoTier, resScale: this.autoResScale },
          });
        } else if (idx < maxIdx) {
          const next = AUTO_TIERS[idx + 1];
          this.autoTier = next;
          this.autoResScale = 1;
          this.badWindows = 0;
          this.goodWindows = 0;
          this.applyQuality({
            reason: 'auto-up',
            extra: { source: 'auto', fpsAtChange: this.fps, autoTier: next, resScale: 1 },
          });
        }
      }
    }

    this.callbacks.onPerformance?.(this.diagnostics());
  }

  diagnostics() {
    const gl = this.renderer.getContext();
    return {
      ...this.qualityInfo(),
      fps: this.fps,
      frameMs: this.frameMs,
      drawCalls: this.renderInfo.calls,
      triangles: this.renderInfo.triangles,
      points: this.renderInfo.points,
      lines: this.renderInfo.lines,
      mode: this.mode,
      subject: this.currentSubject,
      flowTime: this.flowTime,
      dpr: this.dpr,
      displayHz: this.displayHz,
      glVersion: gl ? gl.getParameter(gl.VERSION) : 'unknown',
      glRenderer: (() => {
        try {
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
        } catch {
          return 'unknown';
        }
      })(),
    };
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.unsubscribe?.();
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.knotLayer?.dispose();
    this.poincareLayer?.dispose();
    this.background?.userData.dispose?.();
    this.stars?.userData.dispose?.();
    this.composer?.dispose?.();
    this.renderer?.dispose?.();
  }
}
