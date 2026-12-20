// Vortex specimens: glowing knotted centerlines, dispersion ghosts, GPU flow,
// polarization rings, OAM helices, an illustrative caustic veil, and a complex
// phase slice pinned to real curve–plane intersections.

import * as THREE from 'three';
import { PALETTE_GLSL, NOISE_GLSL } from './shaders.js';
import { TAU, computeFrames, subsample } from '../core/topology.js';
import { evaluateSliceField, vortexCharges } from '../core/field-slice.js';
import { QUALITY_PROFILES } from '../core/lab-state.js';

const MAX_PARTICLES = 2800;
const FIELD_EXTENT = 1.9;
const GHOSTS = [
  { offset: [-0.085, 0.025], tint: '#ff4a78' },
  { offset: [0.0, 0.085], tint: '#48ffb4' },
  { offset: [0.085, -0.025], tint: '#4c86ff' },
];
const RING_COUNT = 46;
const OAM_SEGMENTS = 300;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function curveTexture(points) {
  const n = points.length / 3;
  const data = new Float32Array(n * 4);
  for (let i = 0; i < n; i += 1) {
    data[i * 4] = points[i * 3];
    data[i * 4 + 1] = points[i * 3 + 1];
    data[i * 4 + 2] = points[i * 3 + 2];
    data[i * 4 + 3] = 1;
  }
  const tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function tangentTexture(points) {
  const n = points.length / 3;
  const data = new Float32Array(n * 4);
  for (let i = 0; i < n; i += 1) {
    const a = ((i - 1 + n) % n) * 3;
    const b = ((i + 1) % n) * 3;
    let tx = points[b] - points[a];
    let ty = points[b + 1] - points[a + 1];
    let tz = points[b + 2] - points[a + 2];
    const len = Math.hypot(tx, ty, tz) || 1;
    tx /= len;
    ty /= len;
    tz /= len;
    data[i * 4] = tx;
    data[i * 4 + 1] = ty;
    data[i * 4 + 2] = tz;
    data[i * 4 + 3] = 1;
  }
  const tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Pack a complex field into RGBA8: R=phase, G=sqrt(amplitude), B=amplitude. */
function packField(field) {
  const n = field.size * field.size;
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i += 1) {
    const re = field.data[i * 4];
    const im = field.data[i * 4 + 1];
    const amp = Math.min(1, Math.hypot(re, im));
    const ph = Math.atan2(im, re) / TAU + 0.5;
    out[i * 4] = Math.round(Math.min(1, Math.max(0, ph)) * 255);
    out[i * 4 + 1] = Math.round(Math.sqrt(amp) * 255);
    out[i * 4 + 2] = Math.round(amp * 255);
    out[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(out, field.size, field.size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

const KNOT_VERTEX = /* glsl */ `
  uniform float uWOn;
  uniform float uLift;
  uniform float uWAngle;
  uniform float uWPhase;
  uniform float uSx;
  uniform float uSy;
  uniform float uSz;
  uniform float uGhost;
  uniform vec2 uGhostOffset;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying vec3 vLocal;

  void main() {
    vUv = uv;
    vLocal = position;
    vec4 world = modelMatrix * vec4(position, 1.0);

    // A fourth coordinate W(s), lifted from arc position s = uv.x, then an
    // X–W rotation projected back to three dimensions.
    float w = uWOn * uLift * sin(6.2831853 * 2.0 * uv.x + uWPhase);
    float c = cos(uWAngle);
    float s = sin(uWAngle);
    float x4 = world.x * c - w * s;

    world.x = x4 + uGhostOffset.x;
    world.y += uGhostOffset.y;
    world.x *= uSx;
    world.y *= uSy;
    world.z *= uSz;

    vec3 nW = normalize(mat3(modelMatrix) * normal + vec3(1e-5));
    nW = normalize(vec3(nW.x * mix(1.0, c, uWOn), nW.y, nW.z));
    vNormalW = nW;
    vViewDir = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const KNOT_FRAGMENT = /* glsl */ `
  ${PALETTE_GLSL}
  uniform float uTime;
  uniform float uTurb;
  uniform float uSpectrum;
  uniform float uPhaseOn;
  uniform float uSeed;
  uniform float uGhost;
  uniform vec3 uTint;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying vec3 vLocal;

  void main() {
    vec3 N = normalize(vNormalW + vec3(1e-6));
    vec3 V = normalize(vViewDir + vec3(1e-6));
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fres = pow(1.0 - ndv, 2.2);
    float s = vUv.x;
    float ring = vUv.y;
    float t = uTime;

    float band = 0.5 + 0.5 * sin(
      6.2831853 * (s * 2.6 - t * 0.42 + uSeed * 0.37)
      + sin(6.2831853 * ring * 2.0 + t * 0.9) * 0.9
    );
    float micro = 0.5 + 0.5 * sin(
      s * 58.0 - t * 2.1
      + sin(6.2831853 * ring * 3.0 + t * 1.3 + s * 12.0) * 1.6
      + uSeed * 7.0
    );
    float turb = uTurb * (0.5 + 0.5 * sin(s * 21.0 - t * 1.4 + ring * 9.0 + uSeed));
    vec3 base = labPal(s * 2.0 + 0.055 * t + uSeed * 0.31 + ring * 0.28 + turb * 0.16);
    vec3 col = base * (0.10 + 0.36 * band + 0.12 * micro);
    col += base * pow(band, 4.0) * 0.55;
    col += vec3(1.0, 0.94, 0.86) * pow(ndv, 6.0) * 0.22;
    col += base * fres * 0.95;
    col += vec3(1.0) * pow(ndv, 14.0) * 0.11 * (0.3 + 0.7 * band);

    if (uSpectrum > 0.5) {
      float spec = 0.5 + 0.5 * sin(s * 31.0 - t * 2.4 + uSeed * 2.0);
      col = mix(col, base * (0.6 + 0.45 * spec), 0.24);
    }

    if (uGhost > 0.5) {
      float spark = pow(0.5 + 0.5 * sin(s * 8.0 + ring * 6.2831853 - t * 1.5 + uSeed), 2.0);
      vec3 g = uTint * (0.07 + 0.32 * band + spark * 0.2) * (0.3 + 0.65 * fres);
      gl_FragColor = vec4(g, 0.2 + 0.28 * fres);
      return;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const HALO_FRAGMENT = /* glsl */ `
  ${PALETTE_GLSL}
  uniform float uTime;
  uniform float uSeed;
  uniform float uPhaseOn;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec2 vUv;

  void main() {
    vec3 N = normalize(vNormalW + vec3(1e-6));
    vec3 V = normalize(vViewDir + vec3(1e-6));
    float rim = pow(1.0 - abs(dot(N, V)), 2.6);
    vec3 base = labPal(vUv.x * 2.0 + 0.03 * uTime + uSeed * 0.5 + vUv.y * 0.3);
    float pulse = 0.55 + 0.45 * sin(vUv.x * 25.1327 - uTime * 1.2 + uSeed * 4.0);
    float level = 0.55 + 0.45 * uPhaseOn;
    vec3 col = base * (0.22 + 0.85 * rim + 0.22 * pulse) * level;
    gl_FragColor = vec4(col * (0.22 + 0.6 * rim), rim * 0.24 * level);
  }
`;

const VEIL_VERTEX = /* glsl */ `
  uniform float uWOn;
  uniform float uLift;
  uniform float uWAngle;
  uniform float uWPhase;
  uniform float uSx;
  uniform float uSy;
  uniform float uSz;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    float w = uWOn * uLift * sin(6.2831853 * 2.0 * uv.x + uWPhase);
    float c = cos(uWAngle);
    float s = sin(uWAngle);
    world.x = world.x * c - w * s;
    world.x *= uSx;
    world.y *= uSy;
    world.z *= uSz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const VEIL_FRAGMENT = /* glsl */ `
  ${PALETTE_GLSL}
  ${NOISE_GLSL}
  uniform float uTime;
  uniform float uTurb;
  uniform float uSeed;
  varying vec2 vUv;

  void main() {
    float u = vUv.x;
    float side = vUv.y;
    float a = 6.2831853 * u;
    // Periodic warp: the noise is sampled on a circle so the ribbon closes
    // seamlessly at u = 0 and u = 1. One cheap octave keeps this layer fluid.
    float warp = noise3(vec3(cos(a) * 1.5, sin(a) * 1.5, side * 1.3 + uTime * 0.09 + uSeed));
    float n2 = noise3(vec3(cos(a) * 3.6 + 3.0, sin(a) * 3.6, side * 2.4 - uTime * 0.2 + uSeed));
    float veins = pow(
      0.5 + 0.5 * sin((side * 2.2 + warp * 2.4 + u * 10.0 - uTime * 0.55 + uTurb * 0.3 * warp) * 6.2831853),
      3.5
    );
    float edgeFade = smoothstep(0.0, 0.28, side) * smoothstep(1.0, 0.72, side);
    vec3 col = labPal(u * 2.0 + side * 0.35 + uSeed * 0.21 + uTime * 0.025);
    float caustic = clamp(veins * (0.4 + 0.65 * n2) + 0.15 * edgeFade, 0.0, 1.2);
    gl_FragColor = vec4(col * (0.10 + caustic * 0.8) * edgeFade, edgeFade * (0.035 + 0.17 * caustic));
  }
`;

const PARTICLE_VERTEX = /* glsl */ `
  uniform sampler2D uPosTex;
  uniform sampler2D uTanTex;
  uniform float uCount;
  uniform float uTime;
  uniform float uTurb;
  uniform float uOam;
  uniform float uOamOn;
  uniform float uWOn;
  uniform float uWPhase;
  uniform float uWAngle;
  uniform float uLift;
  uniform float uSx;
  uniform float uSy;
  uniform float uSz;
  uniform float uPixelRatio;
  uniform float uSize;
  attribute vec4 aSeed;
  varying float vHue;
  varying float vTwinkle;
  varying float vArc;

  vec3 samplePos(float u) {
    float x = fract(u) * uCount;
    float i = floor(x);
    float f = x - i;
    float u0 = (i + 0.5) / uCount;
    float u1 = (mod(i + 1.0, uCount) + 0.5) / uCount;
    return mix(
      texture2D(uPosTex, vec2(u0, 0.5)).xyz,
      texture2D(uPosTex, vec2(u1, 0.5)).xyz,
      f
    );
  }

  vec3 sampleTan(float u) {
    float x = fract(u) * uCount;
    float i = floor(x);
    float f = x - i;
    float u0 = (i + 0.5) / uCount;
    float u1 = (mod(i + 1.0, uCount) + 0.5) / uCount;
    return mix(
      texture2D(uTanTex, vec2(u0, 0.5)).xyz,
      texture2D(uTanTex, vec2(u1, 0.5)).xyz,
      f
    );
  }

  void main() {
    float s = fract(aSeed.x + uTime * aSeed.w);
    vec3 p = samplePos(s);
    vec3 t = normalize(sampleTan(s) + vec3(1e-6));
    vec3 ref = abs(t.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 n = normalize(cross(t, ref));
    vec3 b = normalize(cross(t, n));

    float lane = aSeed.y;
    float ang = aSeed.z + 6.2831853 * lane * 2.0 + uTime * (0.35 + 0.55 * lane);
    if (uOamOn > 0.5) ang += uOam * 6.2831853 * s + 6.2831853 * lane * uOam * 0.35;

    float r = 0.07 + lane * (0.42 + 0.10 * sin(s * 18.8496 + uTime * 0.8 + aSeed.z * 2.0));
    r += uTurb * 0.18 * sin(s * 30.0 - uTime * 1.6 + aSeed.z * 3.0) * (0.2 + lane);
    vec3 wp = p + (n * cos(ang) + b * sin(ang)) * r
      + t * (uTurb * 0.07 * sin(s * 23.0 + uTime * 1.1 + aSeed.z));

    float w = uWOn * uLift * sin(6.2831853 * 2.0 * s + uWPhase);
    float c = cos(uWAngle);
    float sn = sin(uWAngle);
    wp.x = wp.x * c - w * sn;
    wp.x *= uSx;
    wp.y *= uSy;
    wp.z *= uSz;

    vec4 mv = viewMatrix * modelMatrix * vec4(wp, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uSize * (0.42 + 0.85 * lane) * uPixelRatio / max(0.7, -mv.z), 1.0, 9.0 * uPixelRatio);
    vHue = s * 1.35 + aSeed.x * 0.35 + lane * 0.2 + uTime * 0.025;
    vTwinkle = 0.55 + 0.45 * sin(uTime * (2.0 + 3.5 * aSeed.w * 10.0) + aSeed.z * 19.0 + aSeed.x * 6.0);
    vArc = s;
  }
`;

const PARTICLE_FRAGMENT = /* glsl */ `
  ${PALETTE_GLSL}
  uniform float uSpectrum;
  uniform float uPhaseOn;
  varying float vHue;
  varying float vTwinkle;
  varying float vArc;

  void main() {
    vec2 pc = gl_PointCoord - 0.5;
    float d = length(pc);
    if (d > 0.5) discard;
    float core = pow(smoothstep(0.5, 0.0, d), 2.2);
    vec3 spectrum = 0.5 + 0.5 * cos(6.2831853 * (vArc * 2.2 + vec3(0.0, 0.33, 0.67)) + vec3(0.0, 0.1, 0.25));
    vec3 col = mix(labPal(vHue), spectrum, uSpectrum * 0.85);
    col = mix(col, labPal(vHue), 0.22 * uPhaseOn);
    gl_FragColor = vec4(col * (0.5 + 0.72 * core) * vTwinkle, core * 0.8);
  }
`;

const SLICE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SLICE_FRAGMENT = /* glsl */ `
  ${PALETTE_GLSL}
  uniform sampler2D uField;
  uniform float uTime;
  uniform float uFlow;
  uniform vec2 uZeros[16];
  varying vec2 vUv;

  void main() {
    vec4 tex = texture2D(uField, vUv);
    float ph = (tex.r - 0.5) * 6.2831853;
    float amp = tex.b;
    vec2 c = vUv * 2.0 - 1.0;
    float r = length(c);
    float mask = 1.0 - smoothstep(0.72, 1.0, r);
    float rim = exp(-pow((r - 0.9) / 0.014, 2.0));
    vec3 hue = labPal(ph / 6.2831853 + 0.035 * uTime + 0.26);

    // Dark glass base so the slide reads as a physical phase plate.
    vec3 col = mix(vec3(0.008, 0.012, 0.026), hue * 0.12, 0.55);
    float alpha = 0.3;

    // Iso-phase fringes: 2pi winding around each vortex becomes converging lines.
    float flow = ph * 3.0 + log(amp + 0.006) * 1.25 - uTime * 0.5;
    float fringe = pow(0.5 + 0.5 * sin(flow), 22.0);
    float fringe2 = pow(0.5 + 0.5 * sin(ph * 1.5 - uTime * 0.28 + 1.1), 30.0);
    col += hue * fringe * 0.5;
    col += hue * fringe2 * 0.28;
    alpha += fringe * 0.3 + fringe2 * 0.16;

    // Exact vortex markers: the real intersection points of the curve and plane.
    for (int i = 0; i < 16; i++) {
      vec2 d = vUv - uZeros[i];
      float r2 = dot(d, d);
      float rr = sqrt(r2);
      float glow = exp(-r2 * 2200.0);
      float ring = exp(-pow((rr - 0.042) / 0.0055, 2.0)) * 0.4;
      col += vec3(1.0, 0.96, 0.9) * (glow + ring) * 0.85;
      alpha += (glow * 0.55 + ring * 0.2);
    }

    // Fine slide border.
    col += hue * rim * 0.5;
    alpha += rim * 0.22;

    alpha = clamp(alpha, 0.0, 0.82) * mask;
    gl_FragColor = vec4(col, alpha);
  }
`;

export class KnotLayer {
  constructor(specimen, curves, shared, { onFieldInfo, profile } = {}) {
    this.specimen = specimen;
    this.curves = curves;
    this.shared = shared;
    this.onFieldInfo = onFieldInfo;
    this.profile = profile || QUALITY_PROFILES.high;
    this.geo = this.profile.geo;
    this.geoKey = '';
    this.geoDisposables = [];
    this.group = new THREE.Group();
    this.group.name = `vortex-${specimen.id}`;
    this.disposables = [];
    this.textures = [];
    this.fieldTexture = null;
    this.field = null;
    this.fieldSize = 160;
    this.lastSliceZ = null;
    this.qualityScale = 1;

    this.u = {
      wOn: { value: 0 },
      wPhase: { value: 0 },
      wAngle: { value: 0 },
      lift: { value: 0.5 },
      sx: { value: 1 },
      sy: { value: 1 },
      sz: { value: 1 },
      turb: { value: 0.2 },
      oam: { value: 3 },
      oamOn: { value: 0 },
      phaseOn: { value: 1 },
      spectrum: { value: 1 },
    };

    this.components = [];
    this.ghostMeshes = [];
    this.particleSystems = [];
    this.ringMeshes = [];
    this.oamLines = [];
    this.veilMeshes = [];
    this.frameData = [];

    this.buildCurves();
    this.buildSlice();
    this.buildVeils();
    this.buildRingsAndOam();
    this.applyGeometry(this.profile);
  }

  /** Build (or rebuild) tube geometry for a quality tier. */
  applyGeometry(profile) {
    const geo = profile?.geo || QUALITY_PROFILES.high.geo;
    const key = `${geo.tubeScale}|${geo.coreRadial}|${geo.ghostScale}|${geo.ghostRadial}|${geo.ghostCount}|${geo.haloScale}|${geo.haloRadial}`;
    if (this.geoKey === key) return;
    this.geoKey = key;
    this.geo = geo;
    for (const d of this.geoDisposables) d?.dispose?.();
    this.geoDisposables = [];
    const radius = this.specimen.tubeRadius;
    for (const comp of this.components) {
      const coreSegs = Math.max(72, Math.round(comp.baseTubular * geo.tubeScale));
      const halo = new THREE.TubeGeometry(
        comp.curve,
        Math.max(56, Math.round(comp.baseTubular * geo.haloScale)),
        radius * 2.7,
        geo.haloRadial,
        true,
      );
      const ghost = new THREE.TubeGeometry(
        comp.curve,
        Math.max(48, Math.round(comp.baseTubular * geo.ghostScale)),
        radius,
        geo.ghostRadial,
        true,
      );
      const core = new THREE.TubeGeometry(comp.curve, coreSegs, radius, geo.coreRadial, true);
      comp.core.geometry = core;
      comp.halo.geometry = halo;
      comp.ghostMeshes.forEach((mesh, gi) => {
        mesh.geometry = ghost;
        mesh.visible = gi < geo.ghostCount;
      });
      this.geoDisposables.push(core, halo, ghost);
    }
  }

  palUniforms() {
    return { uC1: this.shared.uC1, uC2: this.shared.uC2, uC3: this.shared.uC3, uC4: this.shared.uC4 };
  }

  motionUniforms() {
    return {
      uTime: this.shared.uTime,
      uFlow: this.shared.uFlow,
      uWOn: this.u.wOn,
      uLift: this.u.lift,
      uWAngle: this.u.wAngle,
      uWPhase: this.u.wPhase,
      uSx: this.u.sx,
      uSy: this.u.sy,
      uSz: this.u.sz,
      ...this.palUniforms(),
    };
  }

  buildCurves() {
    const spec = this.specimen;
    const isHopf = spec.id === 'hopf';
    this.curves.forEach((comp, ci) => {
      const n = comp.count ?? comp.points.length / 3;
      const pts = [];
      for (let i = 0; i < n; i += 1) pts.push(new THREE.Vector3(comp.points[i * 3], comp.points[i * 3 + 1], comp.points[i * 3 + 2]));
      const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
      const baseTubular = isHopf ? 470 : 780;
      const seed = ci * 1.731 + spec.index * 0.613;
      const frames = computeFrames(comp.points);
      this.frameData.push(frames);

      // Core tube. Geometry is built per quality tier in applyGeometry().
      const coreU = {
        ...this.motionUniforms(),
        uTurb: this.u.turb,
        uPhaseOn: this.u.phaseOn,
        uSpectrum: this.u.spectrum,
        uSeed: { value: seed },
        uGhost: { value: 0 },
        uGhostOffset: { value: new THREE.Vector2(0, 0) },
        uTint: { value: new THREE.Color('#ffffff') },
      };
      const coreMat = new THREE.ShaderMaterial({
        uniforms: coreU,
        vertexShader: KNOT_VERTEX,
        fragmentShader: KNOT_FRAGMENT,
      });
      const core = new THREE.Mesh(undefined, coreMat);
      core.renderOrder = 1;
      this.group.add(core);
      this.disposables.push(coreMat);
      const entry = { core, curve, baseTubular, seed, cinfo: comp, halo: null, ghostMeshes: [] };
      this.components.push(entry);

      // Outer additive halo
      const haloMat = new THREE.ShaderMaterial({
        uniforms: {
          ...this.motionUniforms(),
          uPhaseOn: this.u.phaseOn,
          uSeed: { value: seed + 0.41 },
          uGhost: { value: 0 },
          uGhostOffset: { value: new THREE.Vector2(0, 0) },
        },
        vertexShader: KNOT_VERTEX,
        fragmentShader: HALO_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
      });
      const halo = new THREE.Mesh(undefined, haloMat);
      halo.renderOrder = 0;
      this.group.add(halo);
      this.disposables.push(haloMat);
      entry.halo = halo;

      // Three chromatic dispersion ghosts
      GHOSTS.forEach((ghost, gi) => {
        const ghostMat = new THREE.ShaderMaterial({
          uniforms: {
            ...this.motionUniforms(),
            uTurb: this.u.turb,
            uPhaseOn: this.u.phaseOn,
            uSpectrum: this.u.spectrum,
            uSeed: { value: seed + gi * 0.17 },
            uGhost: { value: 1 },
            uGhostOffset: { value: new THREE.Vector2(ghost.offset[0], ghost.offset[1]) },
            uTint: { value: new THREE.Color(ghost.tint) },
          },
          vertexShader: KNOT_VERTEX,
          fragmentShader: KNOT_FRAGMENT,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const ghostMesh = new THREE.Mesh(undefined, ghostMat);
        ghostMesh.renderOrder = 3;
        ghostMesh.userData.ghostIndex = gi;
        this.group.add(ghostMesh);
        entry.ghostMeshes.push(ghostMesh);
        this.ghostMeshes.push(ghostMesh);
        this.disposables.push(ghostMat);
      });

      // GPU flow particles
      const posTex = curveTexture(comp.points);
      const tanTex = tangentTexture(comp.points);
      this.textures.push(posTex, tanTex);
      const rng = mulberry32(9187 + ci * 311 + spec.index * 97);
      const seeds = new Float32Array(MAX_PARTICLES * 4);
      for (let i = 0; i < MAX_PARTICLES; i += 1) {
        seeds[i * 4] = rng();
        seeds[i * 4 + 1] = 0.04 + 0.62 * Math.pow(rng(), 1.7);
        seeds[i * 4 + 2] = rng() * TAU;
        seeds[i * 4 + 3] = 0.032 + rng() * 0.092;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3));
      pGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
      const pMat = new THREE.ShaderMaterial({
        uniforms: {
          ...this.motionUniforms(),
          uPosTex: { value: posTex },
          uTanTex: { value: tanTex },
          uCount: { value: n },
          uTurb: this.u.turb,
          uOam: this.u.oam,
          uOamOn: this.u.oamOn,
          uPixelRatio: this.shared.uPixelRatio,
          uSize: { value: 27 },
          uPhaseOn: this.u.phaseOn,
          uSpectrum: this.u.spectrum,
        },
        vertexShader: PARTICLE_VERTEX,
        fragmentShader: PARTICLE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const points = new THREE.Points(pGeo, pMat);
      points.frustumCulled = false;
      points.renderOrder = 4;
      this.group.add(points);
      this.particleSystems.push({ points, geometry: pGeo, material: pMat });
      this.disposables.push(pGeo, pMat);
    });
  }

  buildSlice() {
    this.phaseGroup = new THREE.Group();
    this.phaseGroup.renderOrder = 2;
    const size = 3.8;
    const geo = new THREE.PlaneGeometry(size, size, 1, 1);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.palUniforms(),
        uTime: this.shared.uTime,
        uFlow: this.shared.uFlow,
        uField: { value: null },
        uZeros: { value: new Float32Array(32).fill(10) },
        uReady: { value: 0 },
      },
      vertexShader: SLICE_VERTEX,
      fragmentShader: SLICE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
    });
    const plane = new THREE.Mesh(geo, mat);
    plane.renderOrder = 2;
    plane.frustumCulled = false;
    this.phaseGroup.add(plane);
    this.sliceMaterial = mat;
    this.sliceGeometry = geo;

    const half = size / 2;
    const frameGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-half, -half, 0),
      new THREE.Vector3(half, -half, 0),
      new THREE.Vector3(half, half, 0),
      new THREE.Vector3(-half, half, 0),
      new THREE.Vector3(-half, -half, 0),
    ]);
    this.frameMat = new THREE.LineBasicMaterial({
      color: '#62f3ff',
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const frame = new THREE.Line(frameGeo, this.frameMat);
    this.phaseGroup.add(frame);
    this.group.add(this.phaseGroup);
    this.disposables.push(geo, mat, frameGeo, this.frameMat);
  }

  buildVeils() {
    this.veilGroup = new THREE.Group();
    this.curves.forEach((comp, ci) => {
      const n = comp.count ?? comp.points.length / 3;
      const m = Math.max(80, this.geo.veilSegments || 260);
      const positions = new Float32Array((m + 1) * 2 * 3);
      const uvs = new Float32Array((m + 1) * 2 * 2);
      const indices = [];
      const frames = this.frameData[ci];
      for (let i = 0; i <= m; i += 1) {
        const idx = i === m ? 0 : Math.floor((i / m) * n) % n;
        const px = comp.points[idx * 3];
        const py = comp.points[idx * 3 + 1];
        const pz = comp.points[idx * 3 + 2];
        const nx = frames.normals[idx * 3];
        const ny = frames.normals[idx * 3 + 1];
        const nz = frames.normals[idx * 3 + 2];
        const u = i / m;
        const width = 0.17 + 0.075 * Math.sin(TAU * u + 0.6 + ci) + 0.03 * Math.sin(TAU * 3 * u);
        const off = width;
        for (let side = 0; side < 2; side += 1) {
          const sgn = side === 0 ? 1 : -1;
          const vi = (i * 2 + side) * 3;
          positions[vi] = px + nx * off * sgn;
          positions[vi + 1] = py + ny * off * sgn;
          positions[vi + 2] = pz + nz * off * sgn;
          const ui = (i * 2 + side) * 2;
          uvs[ui] = u;
          uvs[ui + 1] = side;
        }
        if (i < m) {
          const a = i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          indices.push(a, b, c, b, d, c);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          ...this.motionUniforms(),
          uTurb: this.u.turb,
          uSeed: { value: 1.3 + ci * 0.77 + this.specimen.index * 0.21 },
        },
        vertexShader: VEIL_VERTEX,
        fragmentShader: VEIL_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 1;
      mesh.frustumCulled = false;
      this.veilGroup.add(mesh);
      this.veilMeshes.push(mesh);
      this.disposables.push(geo, mat);
    });
    this.group.add(this.veilGroup);
  }

  buildRingsAndOam() {
    const ringGeo = new THREE.TorusGeometry(1, 0.022, 5, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ff7ad9',
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ringGeo = ringGeo;
    this.ringMat = ringMat;
    this.disposables.push(ringGeo, ringMat);

    const oamMats = [0, 1, 2].map(
      () =>
        new THREE.LineBasicMaterial({
          color: '#62f3ff',
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
    );
    this.oamMats = oamMats;
    this.disposables.push(...oamMats);
    this.oamGroup = new THREE.Group();
    this.oamGroup.visible = false;

    this.curves.forEach((comp, ci) => {
      const n = comp.count ?? comp.points.length / 3;
      // Polarization rings are hoops around the tube, like circular Stokes markers.
      const mesh = new THREE.InstancedMesh(ringGeo, ringMat, RING_COUNT);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.group.add(mesh);
      const rings = [];
      for (let i = 0; i < RING_COUNT; i += 1) {
        const s = (i + 0.5) / RING_COUNT;
        const idx = Math.floor(s * n) % n;
        rings.push({
          s,
          idx,
          pos: new THREE.Vector3(comp.points[idx * 3], comp.points[idx * 3 + 1], comp.points[idx * 3 + 2]),
          tan: new THREE.Vector3(
            this.frameData[ci].tangents[idx * 3],
            this.frameData[ci].tangents[idx * 3 + 1],
            this.frameData[ci].tangents[idx * 3 + 2],
          ),
        });
      }
      this.ringMeshes.push({ mesh, rings, index: ci });

      // Three helical strands per component for the OAM dimension.
      for (let strand = 0; strand < 3; strand += 1) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((OAM_SEGMENTS + 1) * 3), 3));
        const line = new THREE.Line(geo, oamMats[strand]);
        line.frustumCulled = false;
        line.renderOrder = 5;
        this.oamGroup.add(line);
        this.oamLines.push({ line, geometry: geo, strand, index: ci, comp });
        this.disposables.push(geo);
      }
    });
    this.group.add(this.oamGroup);
  }

  updateField(sliceZ, size = this.fieldSize) {
    if (!this.curves?.length) return null;
    this.fieldSize = Math.max(64, Math.floor(size));
    this.lastSliceZ = sliceZ;
    const field = evaluateSliceField(this.curves, sliceZ, { size: this.fieldSize, extent: 1.9 });
    const charges = vortexCharges(field);
    const tex = packField(field);
    if (this.fieldTexture) this.fieldTexture.dispose();
    this.fieldTexture = tex;
    this.field = { ...field, charges, chargeSum: charges.reduce((sum, c) => sum + c.charge, 0) };
    if (this.sliceMaterial) {
      this.sliceMaterial.uniforms.uField.value = tex;
      const zeroUV = this.sliceMaterial.uniforms.uZeros.value;
      zeroUV.fill(10);
      const list = field.zeros || [];
      const count = Math.min(16, list.length);
      for (let k = 0; k < count; k += 1) {
        zeroUV[k * 2] = (list[k].x + field.extent) / (2 * field.extent);
        zeroUV[k * 2 + 1] = (list[k].y + field.extent) / (2 * field.extent);
      }
      this.sliceMaterial.uniforms.uReady.value = 1;
    }
    if (this.onFieldInfo) {
      this.onFieldInfo({
        zeroCount: this.field.zeroCount,
        chargeSum: this.field.chargeSum,
        sliceZ,
        fieldSize: this.fieldSize,
      });
    }
    return this.field;
  }

  setQuality(profile) {
    this.profile = profile || this.profile;
    this.qualityScale = this.profile.particleScale;
    const drawCount = Math.max(120, Math.min(MAX_PARTICLES, Math.round(MAX_PARTICLES * this.profile.particleScale)));
    for (const ps of this.particleSystems) {
      ps.geometry.setDrawRange(0, drawCount);
    }
    this.applyGeometry(this.profile);
  }

  setPalette(palette) {
    if (this.ringMat) this.ringMat.color.set(palette.colors[2]);
    if (this.frameMat) this.frameMat.color.set(palette.colors[0]);
    [0, 1, 2].forEach((i) => {
      if (this.oamMats?.[i]) this.oamMats[i].color.set(palette.colors[(i + 1) % palette.colors.length]);
    });
  }

  /** Apply the same lift + projection in CPU space (rings and OAM helixes). */
  deform(x, y, z, u) {
    const U = this.u;
    const w = U.wOn.value * U.lift.value * Math.sin(TAU * 2 * u + U.wPhase.value);
    const c = Math.cos(U.wAngle.value);
    const s = Math.sin(U.wAngle.value);
    return [
      (x * c - w * s) * U.sx.value,
      y * U.sy.value,
      z * U.sz.value,
    ];
  }

  updateRings(time) {
    const p = this.u;
    const zAxis = new THREE.Vector3(0, 0, 1);
    const q = new THREE.Quaternion();
    const qs = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const mat4 = new THREE.Matrix4();
    for (const entry of this.ringMeshes) {
      const { mesh, rings, index } = entry;
      for (let i = 0; i < rings.length; i += 1) {
        const r = rings[i];
        q.setFromUnitVectors(zAxis, r.tan);
        const spin = time * (0.9 + 0.25 * index) + i * 0.37;
        qs.setFromAxisAngle(zAxis, spin);
        q.multiply(qs);
        const d = this.deform(r.pos.x, r.pos.y, r.pos.z, r.s);
        pos.set(d[0], d[1], d[2]);
        const pulse = 1 + 0.12 * Math.sin(time * 1.7 + i * 0.8 + index);
        const radius = (0.145 + 0.035 * Math.sin(i * 0.9 + index * 1.3)) * pulse;
        scl.set(radius, radius, radius);
        mat4.compose(pos, q, scl);
        mesh.setMatrixAt(i, mat4);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  updateOam(time, state) {
    const oam = state.params.oam;
    for (const entry of this.oamLines) {
      const { geometry, strand, index, comp } = entry;
      const pts = comp.points;
      const n = comp.count ?? pts.length / 3;
      const frames = this.frameData[index];
      const arr = geometry.attributes.position.array;
      for (let j = 0; j <= OAM_SEGMENTS; j += 1) {
        const u = (j % OAM_SEGMENTS) / OAM_SEGMENTS;
        const idx = Math.min(n - 1, Math.floor(u * n));
        const bx = pts[idx * 3];
        const by = pts[idx * 3 + 1];
        const bz = pts[idx * 3 + 2];
        const nx = frames.normals[idx * 3];
        const ny = frames.normals[idx * 3 + 1];
        const nz = frames.normals[idx * 3 + 2];
        const bx2 = frames.binormals[idx * 3];
        const by2 = frames.binormals[idx * 3 + 1];
        const bz2 = frames.binormals[idx * 3 + 2];
        const ang = TAU * oam * u + time * 0.85 + strand * (TAU / 3) + index * 0.4;
        const radius = 0.235 + 0.035 * Math.sin(TAU * 3 * u + time * 0.7 + strand * 1.4);
        const x = bx + (nx * Math.cos(ang) + bx2 * Math.sin(ang)) * radius;
        const y = by + (ny * Math.cos(ang) + by2 * Math.sin(ang)) * radius;
        const z = bz + (nz * Math.cos(ang) + bz2 * Math.sin(ang)) * radius;
        const d = this.deform(x, y, z, u);
        arr[j * 3] = d[0];
        arr[j * 3 + 1] = d[1];
        arr[j * 3 + 2] = d[2];
      }
      geometry.attributes.position.needsUpdate = true;
    }
  }

  tick(time, dt, state) {
    const d = state.dimensions;
    const p = state.params;
    const U = this.u;
    U.wOn.value = d.w ? 1 : 0;
    U.lift.value = p.lift;
    U.wPhase.value = time * 0.62;
    U.wAngle.value = time * 0.34;
    U.sx.value = d.x ? 1 : 0.0001;
    U.sy.value = d.y ? 1 : 0.0001;
    U.sz.value = d.z ? 1 : 0.0001;
    U.turb.value = p.turbulence;
    U.oam.value = p.oam;
    U.oamOn.value = d.oam ? 1 : 0;
    U.phaseOn.value = d.phase ? 1 : 0;
    U.spectrum.value = d.spectrum ? 1 : 0;

    // Phase slice visibility and height.
    this.phaseGroup.visible = d.phase;
    this.phaseGroup.position.set(0, 0, d.z ? p.sliceZ : 0);

    // Ghosts and core mode.
    const ghostCount = this.geo.ghostCount ?? 3;
    for (const g of this.ghostMeshes) g.visible = d.spectrum && g.userData.ghostIndex < ghostCount;

    // Illustrative caustic veil.
    this.veilGroup.visible = d.topology;

    // Polarization hoops.
    for (const entry of this.ringMeshes) {
      entry.mesh.visible = d.polarization;
    }
    if (d.polarization) this.updateRings(time);

    // OAM helical strands.
    this.oamGroup.visible = d.oam;
    if (d.oam) this.updateOam(time, state);

    // Keep halo facing consistent with collapsed axes (no action needed).
  }

  dispose() {
    for (const tex of this.textures) tex.dispose();
    if (this.fieldTexture) this.fieldTexture.dispose();
    for (const d of this.geoDisposables) {
      if (d && typeof d.dispose === 'function') d.dispose();
    }
    for (const d of this.disposables) {
      if (d && typeof d.dispose === 'function') d.dispose();
    }
    this.group.clear();
  }
}

export { FIELD_EXTENT, subsample };
