// Curve generators and numerical measurements for LightLab.
// Everything here is plain JavaScript with no renderer dependency, so it can
// be checked headlessly. Measurements are numerical estimates on the sampled
// centerline; the exact invariants live in specimens.js.

export const TAU = Math.PI * 2;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const round = (v, digits = 3) => {
  const p = 10 ** digits;
  return Math.round(v * p) / p;
};

function fromFn(fn, n) {
  const points = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) {
    const p = fn((i / n) * TAU);
    points[i * 3] = p[0];
    points[i * 3 + 1] = p[1];
    points[i * 3 + 2] = p[2];
  }
  return { points, count: n };
}

function normalizeComponents(components, target = 1.35) {
  let maxR = 0;
  for (const comp of components) {
    for (let i = 0; i < comp.points.length; i += 3) {
      const r = Math.hypot(comp.points[i], comp.points[i + 1], comp.points[i + 2]);
      if (r > maxR) maxR = r;
    }
  }
  if (maxR === 0) return components;
  const scale = target / maxR;
  for (const comp of components) {
    for (let i = 0; i < comp.points.length; i += 1) comp.points[i] *= scale;
  }
  return components;
}

/** Standard (p,q) torus knot on a torus of major radius 1 and minor radius 0.42. */
export function torusKnot(p, q, n = 720) {
  const R = 1;
  const r = 0.42;
  const comp = fromFn((t) => {
    const radial = R + r * Math.cos(q * t);
    return [radial * Math.cos(p * t), radial * Math.sin(p * t), r * Math.sin(q * t)];
  }, n);
  return normalizeComponents([{ ...comp, closed: true, name: 'K' }]);
}

/** The figure-eight knot 4_1: a closed 3-braid with four crossings. */
export function figureEight(n = 720) {
  const comp = fromFn((t) => {
    const radial = 2 + Math.cos(2 * t);
    return [radial * Math.cos(3 * t), radial * Math.sin(3 * t), Math.sin(4 * t)];
  }, n);
  return normalizeComponents([{ ...comp, closed: true, name: 'K' }]);
}

/** The Hopf link: two round circles, each threading the other's disk once. */
export function hopfLink(n = 420) {
  const d = 0.55;
  const r = 0.78;
  const a = fromFn((t) => [d + r * Math.cos(t), r * Math.sin(t), 0], n);
  const b = fromFn((t) => [-d + r * Math.cos(t), 0, r * Math.sin(t)], n);
  // Tilt the standard coordinate-plane link by a generic rotation. Linking is
  // unchanged, and no component now lies flat in a coordinate plane, so a
  // slice plane through the middle gives isolated vortex zeros, not an arc.
  const ax = 0.42;
  const ay = 0.31;
  for (const comp of [a, b]) {
    for (let i = 0; i < comp.points.length; i += 3) {
      const x = comp.points[i];
      const y = comp.points[i + 1];
      const z = comp.points[i + 2];
      const y1 = y * Math.cos(ax) - z * Math.sin(ax);
      const z1 = y * Math.sin(ax) + z * Math.cos(ax);
      comp.points[i] = x * Math.cos(ay) + z1 * Math.sin(ay);
      comp.points[i + 1] = y1;
      comp.points[i + 2] = -x * Math.sin(ay) + z1 * Math.cos(ay);
    }
  }
  return normalizeComponents([
    { ...a, closed: true, name: 'A' },
    { ...b, closed: true, name: 'B' },
  ]);
}

/** Parallel-transport frames along a closed polyline. Used by veils and helixes. */
export function computeFrames(points) {
  const n = points.length / 3;
  const tangents = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  const binormals = new Float32Array(n * 3);

  for (let i = 0; i < n; i += 1) {
    const a = ((i - 1 + n) % n) * 3;
    const b = ((i + 1) % n) * 3;
    const tx = points[b] - points[a];
    const ty = points[b + 1] - points[a + 1];
    const tz = points[b + 2] - points[a + 2];
    const len = Math.hypot(tx, ty, tz) || 1;
    tangents[i * 3] = tx / len;
    tangents[i * 3 + 1] = ty / len;
    tangents[i * 3 + 2] = tz / len;
  }

  // Seed the normal with a vector that is not parallel to the first tangent.
  let nx = 0;
  let ny = 0;
  let nz = 1;
  if (Math.abs(tangents[2]) > 0.85) {
    nx = 1;
    nz = 0;
  }
  // n = ref - t (ref . t)
  let dot = nx * tangents[0] + ny * tangents[1] + nz * tangents[2];
  nx -= dot * tangents[0];
  ny -= dot * tangents[1];
  nz -= dot * tangents[2];
  let len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;

  for (let i = 0; i < n; i += 1) {
    const ti = i * 3;
    const tx = tangents[ti];
    const ty = tangents[ti + 1];
    const tz = tangents[ti + 2];
    // Remove the tangent component from the transported normal.
    dot = nx * tx + ny * ty + nz * tz;
    nx -= dot * tx;
    ny -= dot * ty;
    nz -= dot * tz;
    len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    normals[ti] = nx;
    normals[ti + 1] = ny;
    normals[ti + 2] = nz;
    // binormal = tangent x normal
    binormals[ti] = ty * nz - tz * ny;
    binormals[ti + 1] = tz * nx - tx * nz;
    binormals[ti + 2] = tx * ny - ty * nx;
  }
  return { tangents, normals, binormals };
}

/** Evenly subsample a closed polyline to m points. */
export function subsample(points, m) {
  const n = points.length / 3;
  const out = [];
  for (let k = 0; k < m; k += 1) {
    const idx = Math.floor((k * n) / m) % n;
    out.push([points[idx * 3], points[idx * 3 + 1], points[idx * 3 + 2]]);
  }
  return out;
}

/** A midpoint + edge representation of a closed polyline with m edges. */
export function edgeRepresentation(points, m) {
  const n = points.length / 3;
  const mids = [];
  const dirs = [];
  for (let k = 0; k < m; k += 1) {
    const i0 = Math.floor((k * n) / m) % n;
    const i1 = Math.floor(((k + 1) * n) / m) % n;
    const ax = points[i0 * 3];
    const ay = points[i0 * 3 + 1];
    const az = points[i0 * 3 + 2];
    const bx = points[i1 * 3];
    const by = points[i1 * 3 + 1];
    const bz = points[i1 * 3 + 2];
    mids.push([(ax + bx) / 2, (ay + by) / 2, (az + bz) / 2]);
    dirs.push([bx - ax, by - ay, bz - az]);
  }
  return { mids, dirs };
}

export function curveLength(points) {
  let length = 0;
  const n = points.length / 3;
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    length += Math.hypot(
      points[j * 3] - points[i * 3],
      points[j * 3 + 1] - points[i * 3 + 1],
      points[j * 3 + 2] - points[i * 3 + 2],
    );
  }
  return length;
}

/** Total curvature in radians, the discrete turning angle of the tangent. */
export function totalCurvature(points) {
  const n = points.length / 3;
  let total = 0;
  let prevTx = 0;
  let prevTy = 0;
  let prevTz = 0;
  let hasPrev = false;
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const tx = points[j * 3] - points[i * 3];
    const ty = points[j * 3 + 1] - points[i * 3 + 1];
    const tz = points[j * 3 + 2] - points[i * 3 + 2];
    const len = Math.hypot(tx, ty, tz) || 1;
    const ux = tx / len;
    const uy = ty / len;
    const uz = tz / len;
    if (hasPrev) {
      const c = Math.min(1, Math.max(-1, prevTx * ux + prevTy * uy + prevTz * uz));
      total += Math.acos(c);
    }
    prevTx = ux;
    prevTy = uy;
    prevTz = uz;
    hasPrev = true;
  }
  return total;
}

/**
 * Discrete Gauss writhe of one closed component:
 * Wr = (1/4π) ΣΣ (d_i × d_j) · (p_i - p_j) / |p_i - p_j|³.
 */
export function gaussWrithe(points, m = 96) {
  const { mids, dirs } = edgeRepresentation(points, m);
  let sum = 0;
  const eps = 1e-9;
  for (let i = 0; i < m; i += 1) {
    const pi = mids[i];
    const di = dirs[i];
    for (let j = 0; j < m; j += 1) {
      if (i === j) continue;
      const pj = mids[j];
      const dj = dirs[j];
      const rx = pi[0] - pj[0];
      const ry = pi[1] - pj[1];
      const rz = pi[2] - pj[2];
      const r2 = rx * rx + ry * ry + rz * rz + eps;
      const cx = di[1] * dj[2] - di[2] * dj[1];
      const cy = di[2] * dj[0] - di[0] * dj[2];
      const cz = di[0] * dj[1] - di[1] * dj[0];
      sum += (cx * rx + cy * ry + cz * rz) / (r2 * Math.sqrt(r2));
    }
  }
  return sum / (4 * Math.PI);
}

/** Gauss linking integral between two closed components. */
export function gaussLinking(pointsA, pointsB, m = 88) {
  const a = edgeRepresentation(pointsA, m);
  const b = edgeRepresentation(pointsB, m);
  let sum = 0;
  const eps = 1e-9;
  for (let i = 0; i < m; i += 1) {
    const pi = a.mids[i];
    const di = a.dirs[i];
    for (let j = 0; j < m; j += 1) {
      const pj = b.mids[j];
      const dj = b.dirs[j];
      const rx = pi[0] - pj[0];
      const ry = pi[1] - pj[1];
      const rz = pi[2] - pj[2];
      const r2 = rx * rx + ry * ry + rz * rz + eps;
      const cx = di[1] * dj[2] - di[2] * dj[1];
      const cy = di[2] * dj[0] - di[0] * dj[2];
      const cz = di[0] * dj[1] - di[1] * dj[0];
      sum += (cx * rx + cy * ry + cz * rz) / (r2 * Math.sqrt(r2));
    }
  }
  return sum / (4 * Math.PI);
}

function basisFor(direction) {
  const [dx, dy, dz] = normalize3(direction);
  let ux = 0;
  let uy = 0;
  let uz = 1;
  if (Math.abs(dz) > 0.9) ux = 1;
  if (Math.abs(dz) > 0.9) uz = 0;
  // u = normalize(ref - d (ref·d))
  const dot = ux * dx + uy * dy + uz * dz;
  let vx = ux - dot * dx;
  let vy = uy - dot * dy;
  let vz = uz - dot * dz;
  const len = Math.hypot(vx, vy, vz) || 1;
  ux = vx / len;
  uy = vy / len;
  uz = vz / len;
  // v = d × u
  return {
    u: [ux, uy, uz],
    v: [dy * uz - dz * uy, dz * ux - dx * uz, dx * uy - dy * ux],
  };
}

function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

/**
 * Crossings of a projection along `direction`. For one component the signed
 * sum divided by two estimates projection writhe. For links, inter-component
 * crossings sum to twice the linking number.
 */
export function projectionCrossings(components, direction, m = 150) {
  const d = normalize3(direction);
  const { u, v } = basisFor(d);
  const edgesByComp = components.map((comp) => {
    const pts = subsample(comp.points, m);
    const edges = [];
    for (let k = 0; k < m; k += 1) {
      const p = pts[k];
      const q = pts[(k + 1) % m];
      const px = p[0] * u[0] + p[1] * u[1] + p[2] * u[2];
      const py = p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
      const ph = p[0] * d[0] + p[1] * d[1] + p[2] * d[2];
      const qx = q[0] * u[0] + q[1] * u[1] + q[2] * u[2];
      const qy = q[0] * v[0] + q[1] * v[1] + q[2] * v[2];
      const qh = q[0] * d[0] + q[1] * d[1] + q[2] * d[2];
      edges.push({ px, py, qx, qy, ph, qh, k });
    }
    return edges;
  });

  let count = 0;
  let signed = 0;
  let self = 0;
  let inter = 0;
  const eps = 1e-7;

  const testPair = (e1, e2, sameComp) => {
    const rx = e1.qx - e1.px;
    const ry = e1.qy - e1.py;
    const sx = e2.qx - e2.px;
    const sy = e2.qy - e2.py;
    const denom = rx * sy - ry * sx;
    if (Math.abs(denom) < 1e-10) return;
    const qpx = e2.px - e1.px;
    const qpy = e2.py - e1.py;
    const t = (qpx * sy - qpy * sx) / denom;
    const s = (qpx * ry - qpy * rx) / denom;
    if (t <= eps || t >= 1 - eps || s <= eps || s >= 1 - eps) return;
    const h1 = e1.ph + t * (e1.qh - e1.ph);
    const h2 = e2.ph + s * (e2.qh - e2.ph);
    if (Math.abs(h1 - h2) < 1e-6) return;
    const sign = Math.sign(h1 - h2) * Math.sign(denom);
    count += 1;
    signed += sign;
    if (sameComp) self += 1;
    else inter += 1;
  };

  for (let a = 0; a < edgesByComp.length; a += 1) {
    const ea = edgesByComp[a];
    for (let b = a; b < edgesByComp.length; b += 1) {
      const eb = edgesByComp[b];
      const same = a === b;
      for (let i = 0; i < m; i += 1) {
        const e1 = ea[i];
        const start = same ? i + 2 : 0;
        const end = same ? m - 1 : m;
        for (let j = start; j < end; j += 1) {
          // On the same component wrap-around pairs are adjacent too.
          if (same && (i === 0 && j === m - 1)) continue;
          testPair(e1, eb[j], same);
        }
      }
    }
  }
  return { count, signed, self, inter };
}

function fibonacciDirections(n = 18) {
  const dirs = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i += 1) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const th = golden * i + 0.37;
    dirs.push([Math.cos(th) * r, y, Math.sin(th) * r]);
  }
  return dirs;
}

/** Best of a fixed Fibonacci set of projection directions (fewest crossings). */
export function bestProjection(components, m = 144) {
  let best = null;
  for (const dir of fibonacciDirections()) {
    const proj = projectionCrossings(components, dir, m);
    if (!best || proj.count < best.count) best = { ...proj, direction: dir.map((x) => round(x, 4)) };
  }
  return best;
}

/**
 * Numerical readout for a knot or link specimen. Exact invariants are not
 * recomputed here; this returns geometry estimates from the sampled centerline.
 */
export function measureCurves(components) {
  const isLink = components.length > 1;
  let length = 0;
  let curvature = 0;
  for (const comp of components) {
    length += curveLength(comp.points);
    curvature += totalCurvature(comp.points);
  }
  const proj = bestProjection(components);
  const out = {
    kind: isLink ? 'link' : 'knot',
    components: components.length,
    length: round(length, 3),
    curvatureDeg: round((curvature * 180) / Math.PI, 1),
    curvatureRad: round(curvature, 3),
    projectionCrossings: proj.count,
    projectionSigned: proj.signed,
    projectionDirection: proj.direction,
  };
  if (isLink) {
    const links = [];
    for (let i = 0; i < components.length; i += 1) {
      for (let j = i + 1; j < components.length; j += 1) {
        links.push(round(gaussLinking(components[i].points, components[j].points), 3));
      }
    }
    out.linking = links;
    out.writhe = null;
  } else {
    out.writhe = round(gaussWrithe(components[0].points), 3);
    out.linking = [];
  }
  return out;
}

/** Shared 4D lift used by shaders and CPU field slices. */
export function lift4D(x, z, s, { angle = 0, amplitude = 0.45, frequency = 2 } = {}) {
  const w = amplitude * Math.sin(TAU * frequency * s + 0.7);
  const c = Math.cos(angle);
  const sn = Math.sin(angle);
  return {
    x: x * c - w * sn,
    w: x * sn + w * c,
    z,
  };
}

export { clamp01 };
