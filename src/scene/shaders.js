// Shared GLSL chunks, palette uniforms, and the final colour grade pass.

import * as THREE from 'three';

export const PALETTE_GLSL = /* glsl */ `
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform vec3 uC4;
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
`;

export const NOISE_GLSL = /* glsl */ `
float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}
float fbm3(vec3 p) {
  float a = 0.5;
  float sum = 0.0;
  for (int i = 0; i < 3; i++) {
    sum += a * noise3(p);
    p = p * 2.03 + vec3(11.7, 5.3, 8.1);
    a *= 0.5;
  }
  return sum / 0.875;
}
`;

/** Shared palette + timing uniforms. Materials reuse the same objects by reference. */
export function makeSharedUniforms(palette) {
  return {
    uTime: { value: 0 },
    uFlow: { value: 1 },
    uPixelRatio: { value: 1 },
    uC1: { value: new THREE.Color(palette.colors[0]) },
    uC2: { value: new THREE.Color(palette.colors[1]) },
    uC3: { value: new THREE.Color(palette.colors[2]) },
    uC4: { value: new THREE.Color(palette.colors[3]) },
    uBg0: { value: new THREE.Color(palette.background[0]) },
    uBg1: { value: new THREE.Color(palette.background[1]) },
    uBg2: { value: new THREE.Color(palette.background[2]) },
  };
}

export function applySharedPalette(shared, palette) {
  shared.uC1.value.set(palette.colors[0]);
  shared.uC2.value.set(palette.colors[1]);
  shared.uC3.value.set(palette.colors[2]);
  shared.uC4.value.set(palette.colors[3]);
  shared.uBg0.value.set(palette.background[0]);
  shared.uBg1.value.set(palette.background[1]);
  shared.uBg2.value.set(palette.background[2]);
}

/** Colour-grade pass: radial chromatic shift, vignette, fine grain. */
export const GradeShader = {
  name: 'LightLabGrade',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAberration: { value: 0.0055 },
    uVignette: { value: 0.42 },
    uGrain: { value: 0.018 },
    uSaturation: { value: 1.04 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAberration;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uSaturation;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * r2 * uAberration * 4.0;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + off).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - off).b;

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Soft corner falloff. Keep the centre untouched.
      float rad = length(c * vec2(1.0, 0.92));
      float vig = smoothstep(0.88, 0.22, rad);
      col *= mix(1.0, vig, uVignette);

      // Fine animated grain, scaled down in bright areas.
      float g = hash12(gl_FragCoord.xy + fract(uTime) * 917.0) - 0.5;
      col += g * uGrain * (1.0 - 0.6 * smoothstep(0.0, 1.0, luma));
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export function colorFromPalette(palette, index) {
  return new THREE.Color(palette.colors[index % palette.colors.length]);
}
