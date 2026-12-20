// Poincaré homology sphere track: an expressive plasma orb, a flat dodecahedral
// fundamental-domain proxy, the exact 600-cell skeleton, and 120-image geodesic
// flow on S³. The orb is explicitly artistic; the group objects are computed.

import * as THREE from 'three';
import { PALETTE_GLSL } from './shaders.js';
import {
  binaryIcosahedralGroup,
  build600Cell,
  skeletonPositions,
  buildGeodesicImages,
} from '../core/poincare.js';

const SKELETON_SCALE = 0.72;

function orbVertex() {
  return /* glsl */ `
    varying vec3 vN;
    varying vec3 vV;
    varying vec3 vP;
    void main() {
      vP = position;
      vec4 world = modelMatrix * vec4(position, 1.0);
      vN = normalize(mat3(modelMatrix) * normal + vec3(1e-6));
      vV = normalize(cameraPosition - world.xyz);
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `;
}

const ORB_FRAGMENT = /* glsl */ `
  ${PALETTE_GLSL}
  uniform float uTime;
  uniform float uWOn;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;

  void main() {
    vec3 N = normalize(vN + vec3(1e-6));
    vec3 V = normalize(vV + vec3(1e-6));
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fres = pow(1.0 - ndv, 2.4);
    float t = uTime * 0.28;

    // Six 5-fold axes of the icosahedron, normalised numerically. Their
    // interference produces an icosahedrally symmetric plasma pattern.
    float b = 0.0;
    b += sin(dot(N, vec3(0.0, 0.5257, 0.8507)) * 8.5 + t);
    b += sin(dot(N, vec3(0.0, -0.5257, 0.8507)) * 8.5 - t * 0.8 + 1.1);
    b += sin(dot(N, vec3(0.5257, 0.8507, 0.0)) * 8.5 + t * 1.1 + 2.0);
    b += sin(dot(N, vec3(-0.5257, 0.8507, 0.0)) * 8.5 - t * 0.9 + 3.0);
    b += sin(dot(N, vec3(0.8507, 0.0, 0.5257)) * 8.5 + t * 1.2 + 4.0);
    b += sin(dot(N, vec3(0.8507, 0.0, -0.5257)) * 8.5 - t + 5.0);
    b /= 6.0;

    float fine = 0.5 + 0.5 * sin(dot(N, vec3(0.0, 0.5257, 0.8507)) * 22.0 - t * 2.0 + b * 4.0);
    float ridge = smoothstep(-0.16, 0.74, b + 0.25 * fine + 0.12 * uWOn);
    float veins = pow(0.5 + 0.5 * sin(vP.y * 17.0 + b * 6.2831853 + t * 1.5 + vP.x * 4.0), 6.0);
    vec3 base = labPal(0.06 + b * 0.26 + vP.y * 0.10 + t * 0.025);

    vec3 col = mix(vec3(0.008, 0.011, 0.034), base * 0.82, ridge * 0.86);
    col += base * veins * (0.18 + 0.32 * fine);
    col += base * fres * 1.15;
    col += vec3(1.0, 0.93, 0.84) * pow(fres, 5.0) * 0.32;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const AURA_FRAGMENT = /* glsl */ `
  ${PALETTE_GLSL}
  uniform float uTime;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  void main() {
    vec3 N = normalize(vN + vec3(1e-6));
    vec3 V = normalize(vV + vec3(1e-6));
    float rim = pow(1.0 - abs(dot(N, V)), 3.2);
    vec3 base = labPal(vP.y * 0.3 + uTime * 0.02 + 0.2);
    gl_FragColor = vec4(base * rim * 0.8, rim * 0.22);
  }
`;

const DODECA_FRAGMENT = /* glsl */ `
  ${PALETTE_GLSL}
  uniform float uTime;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  void main() {
    vec3 N = normalize(vN + vec3(1e-6));
    vec3 V = normalize(vV + vec3(1e-6));
    float fres = pow(1.0 - abs(dot(N, V)), 2.6);
    vec3 base = labPal(vP.y * 0.18 + vP.x * 0.09 + uTime * 0.02 + 0.15);
    gl_FragColor = vec4(base * (0.16 + fres * 0.65), 0.035 + fres * 0.12);
  }
`;

const SKELETON_POINT_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSize;
  varying float vHue;
  void main() {
    vHue = position.y * 0.28 + position.x * 0.12 + 0.08;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float tw = 0.72 + 0.28 * sin(uTime * 2.0 + position.x * 7.0 + position.y * 11.0);
    gl_PointSize = clamp(uSize * uPixelRatio * tw / max(1.0, -mv.z), 1.0, 10.0 * uPixelRatio);
  }
`;

const SKELETON_POINT_FRAGMENT = /* glsl */ `
  ${PALETTE_GLSL}
  uniform float uAlpha;
  varying float vHue;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = pow(smoothstep(0.5, 0.0, d), 2.0);
    vec3 col = labPal(vHue + 0.08) * (0.65 + 0.75 * a);
    gl_FragColor = vec4(col, a * uAlpha);
  }
`;

const GEODESIC_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uWOn;
  uniform float uWAngle;
  uniform float uTurb;
  uniform float uPixelRatio;
  uniform float uSize;
  attribute vec4 aQ0;
  attribute vec4 aV0;
  attribute vec4 aGroup;
  attribute vec2 aSeed;
  varying float vHue;
  varying float vFade;
  varying float vTwinkle;

  vec4 qmul(vec4 a, vec4 b) {
    return vec4(
      a.x * b.x - a.y * b.y - a.z * b.z - a.w * b.w,
      a.x * b.y + a.y * b.x + a.z * b.w - a.w * b.z,
      a.x * b.z - a.y * b.w + a.z * b.x + a.w * b.y,
      a.x * b.w + a.y * b.z - a.z * b.y + a.w * b.x
    );
  }

  void main() {
    float speed = aSeed.x * (0.35 + 0.65 * uWOn);
    float ph = uTime * speed * 0.42 + aSeed.y;
    float wob = 1.0 + uTurb * 0.3 * sin(uTime * 1.7 + aSeed.y * 3.0);
    vec4 q = cos(ph * wob) * aQ0 + sin(ph * wob) * aV0;
    vec4 qg = qmul(aGroup, q);

    // 4D rotation: XW then YZ. qg is (w, x, y, z).
    float ang = uWAngle * (0.32 + 0.68 * uWOn) + aSeed.y * 0.2;
    float c = cos(ang);
    float s = sin(ang);
    float x1 = qg.y * c - qg.x * s;
    float w1 = qg.y * s + qg.x * c;
    float c2 = cos(ang * 0.6);
    float s2 = sin(ang * 0.6);
    float y1 = qg.z * c2 - qg.w * s2;
    float z1 = qg.z * s2 + qg.w * c2;

    float denom = max(0.26, 1.0 - w1);
    vec3 p = vec3(x1, y1, z1) * 0.72 / denom;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    vFade = smoothstep(3.15, 1.55, length(p));
    gl_PointSize = clamp(
      uSize * uPixelRatio * (0.55 + 0.55 * aSeed.x) * (0.65 + 0.35 * uWOn) / max(1.15, -mv.z),
      1.0,
      11.0 * uPixelRatio
    );
    vHue = fract(aSeed.y * 0.173 + qg.x * 0.35 + 0.1);
    vTwinkle = 0.6 + 0.4 * sin(uTime * 2.2 + aSeed.y * 9.0 + qg.y * 5.0);
  }
`;

const GEODESIC_FRAGMENT = /* glsl */ `
  ${PALETTE_GLSL}
  uniform float uAlpha;
  varying float vHue;
  varying float vFade;
  varying float vTwinkle;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float core = pow(smoothstep(0.5, 0.0, d), 2.0);
    vec3 col = labPal(vHue) * (0.6 + 0.8 * core) * vTwinkle;
    gl_FragColor = vec4(col, core * vFade * uAlpha);
  }
`;

export class PoincareLayer {
  constructor(shared) {
    this.shared = shared;
    this.group = new THREE.Group();
    this.group.name = 'poincare';
    this.world = new THREE.Group();
    this.group.add(this.world);
    this.orbGroup = new THREE.Group();
    this.world.add(this.orbGroup);
    this.structure = new THREE.Group();
    this.world.add(this.structure);
    this.disposables = [];

    this.icosians = binaryIcosahedralGroup();
    this.cell600 = build600Cell(this.icosians);

    this.u = {
      wOn: { value: 0 },
      wAngle: { value: 0 },
      turb: { value: 0.2 },
      orbWOn: { value: 0 },
      skelAlpha: { value: 0.32 },
      geoAlpha: { value: 0.92 },
    };

    this.buildOrb();
    this.buildDodecahedron();
    this.buildSkeleton();
    this.buildGeodesics();
  }

  palUniforms() {
    return { uC1: this.shared.uC1, uC2: this.shared.uC2, uC3: this.shared.uC3, uC4: this.shared.uC4 };
  }

  buildOrb() {
    const orbGeo = new THREE.SphereGeometry(1.02, 96, 64);
    const orbMat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.palUniforms(),
        uTime: this.shared.uTime,
        uWOn: this.u.orbWOn,
      },
      vertexShader: orbVertex(),
      fragmentShader: ORB_FRAGMENT,
    });
    const orb = new THREE.Mesh(orbGeo, orbMat);
    orb.renderOrder = 1;
    this.orbGroup.add(orb);
    this.disposables.push(orbGeo, orbMat);

    const auraGeo = new THREE.SphereGeometry(1.3, 64, 48);
    const auraMat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.palUniforms(),
        uTime: this.shared.uTime,
      },
      vertexShader: orbVertex(),
      fragmentShader: AURA_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });
    const aura = new THREE.Mesh(auraGeo, auraMat);
    aura.renderOrder = 0;
    this.orbGroup.add(aura);
    this.disposables.push(auraGeo, auraMat);
  }

  buildDodecahedron() {
    this.dodecaGroup = new THREE.Group();
    this.structure.add(this.dodecaGroup);

    const geo = new THREE.DodecahedronGeometry(1.5, 0);
    const faceMat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.palUniforms(),
        uTime: this.shared.uTime,
      },
      vertexShader: orbVertex(),
      fragmentShader: DODECA_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const faces = new THREE.Mesh(geo, faceMat);
    faces.renderOrder = 2;
    this.dodecaGroup.add(faces);
    this.disposables.push(geo, faceMat);

    const edgeGeo = new THREE.EdgesGeometry(geo, 1);
    this.dodecaEdgeMat = new THREE.LineBasicMaterial({
      color: '#62f3ff',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const edges = new THREE.LineSegments(edgeGeo, this.dodecaEdgeMat);
    edges.renderOrder = 3;
    this.dodecaGroup.add(edges);
    this.disposables.push(edgeGeo, this.dodecaEdgeMat);
  }

  buildSkeleton() {
    this.skeletonGroup = new THREE.Group();
    this.structure.add(this.skeletonGroup);

    const n = this.cell600.vertices.length;
    const pos = skeletonPositions(this.cell600, 0, SKELETON_SCALE);
    const lineArr = new Float32Array(this.cell600.edges.length * 6);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(lineArr, 3).setUsage(THREE.DynamicDrawUsage));
    this.skeletonLineMat = new THREE.LineBasicMaterial({
      color: '#9d8cff',
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.skeletonLines = new THREE.LineSegments(lineGeo, this.skeletonLineMat);
    this.skeletonLines.frustumCulled = false;
    this.skeletonLines.renderOrder = 4;
    this.skeletonGroup.add(this.skeletonLines);
    this.disposables.push(lineGeo, this.skeletonLineMat);

    const pointGeo = new THREE.BufferGeometry();
    pointGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.skeletonPointMat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.palUniforms(),
        uTime: this.shared.uTime,
        uPixelRatio: this.shared.uPixelRatio,
        uSize: { value: 26 },
        uAlpha: this.u.skelAlpha,
      },
      vertexShader: SKELETON_POINT_VERTEX,
      fragmentShader: SKELETON_POINT_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.skeletonPoints = new THREE.Points(pointGeo, this.skeletonPointMat);
    this.skeletonPoints.frustumCulled = false;
    this.skeletonPoints.renderOrder = 5;
    this.skeletonGroup.add(this.skeletonPoints);
    this.disposables.push(pointGeo, this.skeletonPointMat);
    this.skeletonPos = pos;
    this.skeletonLineArr = lineArr;
    this.lastSkeletonAngle = null;
    this.lastSkeletonKey = null;
    void n;
  }

  buildGeodesics() {
    const data = buildGeodesicImages(this.icosians, 26, 20261220);
    this.geoTotal = data.total;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data.total * 3), 3));
    geo.setAttribute('aQ0', new THREE.BufferAttribute(data.q0, 4));
    geo.setAttribute('aV0', new THREE.BufferAttribute(data.v0, 4));
    geo.setAttribute('aGroup', new THREE.BufferAttribute(data.g, 4));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(data.seed, 2));
    this.geoMat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.palUniforms(),
        uTime: this.shared.uTime,
        uWOn: this.u.wOn,
        uWAngle: this.u.wAngle,
        uTurb: this.u.turb,
        uPixelRatio: this.shared.uPixelRatio,
        uSize: { value: 26 },
        uAlpha: this.u.geoAlpha,
      },
      vertexShader: GEODESIC_VERTEX,
      fragmentShader: GEODESIC_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.geodesics = new THREE.Points(geo, this.geoMat);
    this.geodesics.frustumCulled = false;
    this.geodesics.renderOrder = 6;
    this.structure.add(this.geodesics);
    this.disposables.push(geo, this.geoMat);
  }

  setPalette(palette) {
    if (this.dodecaEdgeMat) this.dodecaEdgeMat.color.set(palette.colors[0]);
    if (this.skeletonLineMat) this.skeletonLineMat.color.set(palette.colors[1]);
    // Orb, aura, faces, and points use shared palette uniforms.
  }

  setQuality(profile) {
    const count = Math.min(this.geoTotal, Math.max(600, Math.round(this.geoTotal * Math.min(1.2, Math.max(0.35, profile.particleScale)))));
    if (this.geodesics) this.geodesics.geometry.setDrawRange(0, count);
  }

  updateSkeleton(angle) {
    const pos = skeletonPositions(this.cell600, angle, SKELETON_SCALE);
    const pointAttr = this.skeletonPoints.geometry.attributes.position;
    pointAttr.array.set(pos);
    pointAttr.needsUpdate = true;
    const arr = this.skeletonLineArr;
    const edges = this.cell600.edges;
    for (let e = 0; e < edges.length; e += 1) {
      const a = edges[e][0] * 3;
      const b = edges[e][1] * 3;
      const o = e * 6;
      arr[o] = pos[a];
      arr[o + 1] = pos[a + 1];
      arr[o + 2] = pos[a + 2];
      arr[o + 3] = pos[b];
      arr[o + 4] = pos[b + 1];
      arr[o + 5] = pos[b + 2];
    }
    const lineAttr = this.skeletonLines.geometry.attributes.position;
    lineAttr.needsUpdate = true;
    this.skeletonPos = pos;
  }

  tick(time, dt, state) {
    const d = state.dimensions;
    const p = state.params;
    const w = d.w ? 1 : 0;
    this.u.wOn.value = w;
    this.u.orbWOn.value = w;
    this.u.turb.value = p.turbulence;
    this.u.wAngle.value = time * 0.24;

    // Projection of the spatial axes on the whole manifold scene.
    this.world.scale.set(d.x ? 1 : 0.001, d.y ? 1 : 0.001, d.z ? 1 : 0.001);

    // τ controls the domain proxy, universal-cover skeleton, and geodesic flow.
    this.structure.visible = d.topology;

    this.skelAlphaSlope = 0.3 + 0.7 * w;
    this.skeletonLineMat.opacity = 0.14 + 0.5 * w;
    this.u.skelAlpha.value = 0.28 + 0.72 * w;
    this.u.geoAlpha.value = 0.55 + 0.4 * w;
    this.dodecaEdgeMat.opacity = 0.55 + 0.25 * w;

    this.dodecaGroup.rotation.y = time * 0.06;
    this.dodecaGroup.rotation.x = 0.1 * Math.sin(time * 0.13);

    if (d.topology) {
      const angle = time * (w ? 0.22 : 0.035);
      // Recompute edge positions only when the angle actually changes.
      if (this.lastSkeletonKey !== `${angle.toFixed(5)}|${w}`) {
        this.updateSkeleton(angle);
        this.lastSkeletonKey = `${angle.toFixed(5)}|${w}`;
        this.lastSkeletonAngle = angle;
      }
    }
  }

  dispose() {
    for (const d of this.disposables) {
      if (d && typeof d.dispose === 'function') d.dispose();
    }
    this.group.clear();
  }
}
