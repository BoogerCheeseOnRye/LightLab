// Flowing aurora backdrop and parallax star dust.
// The expensive domain-warp noise is baked once per palette into an
// equirectangular texture, so the per-frame background costs one texture read.

import * as THREE from 'three';
import { NOISE_GLSL } from './shaders.js';

const BAKE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BAKE_FRAGMENT = /* glsl */ `
  ${NOISE_GLSL}
  uniform vec3 uC1;
  uniform vec3 uC2;
  uniform vec3 uC3;
  uniform vec3 uC4;
  uniform vec3 uBg0;
  uniform vec3 uBg1;
  uniform vec3 uBg2;
  varying vec2 vUv;

  vec3 labPal(float t) {
    t = fract(t);
    float s = t * 4.0;
    float i = floor(s);
    float f = smoothstep(0.0, 1.0, fract(s));
    if (i < 1.0) return mix(uC1, uC2, f);
    if (i < 2.0) return mix(uC2, uC3, f);
    if (i < 3.0) return mix(uC3, uC4, f);
    return mix(uC4, uC1, f);
  }

  void main() {
    float lon = (vUv.x - 0.5) * 6.2831853;
    float lat = (vUv.y - 0.5) * 3.14159265;
    vec3 d = normalize(vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon)));
    float t = 0.37;
    vec3 p = d * 2.3;

    // Domain warp: two feedback layers make the aurora curl like slow fluid.
    vec2 warp = vec2(
      fbm3(p + vec3(0.0, t, 4.2)),
      fbm3(p + vec3(5.2, -t * 0.7, 1.3))
    );
    float n = fbm3(p * 1.20 + vec3(warp.x, warp.y, warp.x - warp.y) * 1.6 + vec3(0.0, t * 0.9, 0.0));
    float n2 = noise3(p * 2.55 - vec3(warp.x, warp.y, 0.0) + vec3(3.1, -t, 0.0));
    float cloud = smoothstep(0.45, 0.82, n * 0.76 + n2 * 0.30);

    vec3 g1dir = normalize(vec3(-0.62, 0.18, -0.76));
    vec3 g2dir = normalize(vec3(0.72, -0.20, -0.66));
    float g1 = pow(max(0.0, 1.0 - length(d - g1dir) * 0.72), 3.2);
    float g2 = pow(max(0.0, 1.0 - length(d - g2dir) * 0.72), 3.2);

    vec3 base = mix(uBg0, uBg1, smoothstep(-0.75, 0.9, d.y) * 0.72 + 0.15);
    base = mix(base, uBg2, cloud * 0.78);
    vec3 hue = labPal(n * 0.9 + n2 * 0.38 + d.y * 0.14 + 0.05);

    vec3 col = base;
    col += hue * cloud * (0.075 + 0.14 * n2);
    col += uC1 * g1 * 0.17 + uC3 * g2 * 0.125;

    // Soft vertical banding like faint airglow.
    col += hue * 0.018 * pow(0.5 + 0.5 * sin(d.y * 11.0 + n * 4.0), 3.0);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const BG_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BG_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform vec3 uC1;
  uniform vec3 uC3;
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    // Slow rotation of the whole sky. The baked map is periodic in longitude.
    float a = uTime * 0.0065;
    float ca = cos(a);
    float sa = sin(a);
    vec3 r = vec3(d.x * ca - d.z * sa, d.y, d.x * sa + d.z * ca);
    float u = atan(r.z, r.x) / 6.2831853 + 0.5;
    float v = asin(clamp(r.y, -1.0, 1.0)) / 3.14159265 + 0.5;
    vec3 col = texture2D(uMap, vec2(u, v)).rgb;

    // Gentle breathing glow near the horizon keeps the sky alive.
    float breathe = 0.5 + 0.5 * sin(uTime * 0.19 + d.x * 1.4);
    col += (uC1 * 0.012 + uC3 * 0.008) * breathe * smoothstep(-0.55, 0.55, d.y);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const BAKE_SIZE = new THREE.Vector2(1024, 512);

function bakeBackground(renderer, shared) {
  const target = new THREE.WebGLRenderTarget(BAKE_SIZE.x, BAKE_SIZE.y, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
  });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uC1: shared.uC1,
      uC2: shared.uC2,
      uC3: shared.uC3,
      uC4: shared.uC4,
      uBg0: shared.uBg0,
      uBg1: shared.uBg1,
      uBg2: shared.uBg2,
    },
    vertexShader: BAKE_VERTEX,
    fragmentShader: BAKE_FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(geometry, material);
  quad.frustumCulled = false;
  scene.add(quad);

  const prevTarget = renderer.getRenderTarget();
  const prevAutoClear = renderer.autoClear;
  renderer.autoClear = true;
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  renderer.setRenderTarget(prevTarget);
  renderer.autoClear = prevAutoClear;

  geometry.dispose();
  material.dispose();
  return target;
}

export function createBackground(renderer, shared) {
  let target = bakeBackground(renderer, shared);
  const geometry = new THREE.SphereGeometry(42, 40, 24);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uTime: shared.uTime,
      uMap: { value: target.texture },
      uC1: shared.uC1,
      uC3: shared.uC3,
    },
    vertexShader: BG_VERTEX,
    fragmentShader: BG_FRAGMENT,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  mesh.userData.rebake = () => {
    const next = bakeBackground(renderer, shared);
    material.uniforms.uMap.value = next.texture;
    const old = target;
    target = next;
    old.dispose();
  };
  mesh.userData.dispose = () => {
    target.dispose();
    geometry.dispose();
    material.dispose();
  };
  return mesh;
}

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

export function createStarfield(shared, palette, count = 820) {
  const rng = mulberry32(424242);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 2);
  const colorIndex = new Uint8Array(count);
  const colorBright = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const u = rng() * 2 - 1;
    const th = rng() * Math.PI * 2;
    const r = 15 + rng() * 18;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    positions[i * 3] = r * s * Math.cos(th);
    positions[i * 3 + 1] = r * u;
    positions[i * 3 + 2] = r * s * Math.sin(th) - 4;
    colorIndex[i] = Math.floor(rng() * 5);
    colorBright[i] = 0.35 + rng() * 0.4;
    seeds[i * 2] = 0.55 + rng() * 1.7; // pixel size
    seeds[i * 2 + 1] = rng() * Math.PI * 2;
  }
  const applyColors = (pal) => {
    const cols = [new THREE.Color('#ffffff'), ...pal.colors.map((col) => new THREE.Color(col))];
    const attr = geometry.attributes.color;
    for (let i = 0; i < count; i += 1) {
      const col = cols[colorIndex[i] % cols.length];
      attr.array[i * 3] = col.r * colorBright[i];
      attr.array[i * 3 + 1] = col.g * colorBright[i];
      attr.array[i * 3 + 2] = col.b * colorBright[i];
    }
    attr.needsUpdate = true;
  };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 2));
  applyColors(palette);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    vertexColors: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: shared.uTime,
      uFlow: shared.uFlow,
      uPixelRatio: shared.uPixelRatio,
    },
    vertexShader: /* glsl */ `
      attribute vec2 aSeed;
      varying vec3 vColor;
      varying float vTwinkle;
      uniform float uTime;
      uniform float uFlow;
      uniform float uPixelRatio;
      void main() {
        vColor = color;
        vTwinkle = 0.6 + 0.4 * sin(uTime * (0.7 + aSeed.x * 0.6) * (0.35 + 0.65 * uFlow) + aSeed.y);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSeed.x * uPixelRatio, 1.0, 3.4 * uPixelRatio);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vColor * (0.6 + 0.6 * a) * vTwinkle, a * 0.85);
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = -50;
  points.userData.setPalette = (nextPalette) => applyColors(nextPalette);
  points.userData.dispose = () => {
    geometry.dispose();
    material.dispose();
  };
  return points;
}
