// Exact finite-group and S³ objects for the Poincaré homology sphere track.
// The 120 unit icosians are the binary icosahedral group I* ⊂ Sp(1).
// Left multiplication by I* on S³ (unit quaternions) has quotient S³/I*,
// the Poincaré homology sphere. Its 600-cell skeleton has 120 vertices,
// 720 edges, and 600 tetrahedral cells.

export const PHI = (1 + Math.sqrt(5)) / 2;
export const INV_PHI = PHI - 1;

const EPS = 1e-7;
const KEY_SCALE = 1e5;

function qKey(q) {
  // Canonical rounded key, resolving the sign ambiguity of quaternion keys
  // only by exact value here (I* contains q, not -q as identical elements).
  return q.map((v) => Math.round(v * KEY_SCALE)).join(',');
}

function normalizeQuat(q) {
  const len = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return q.map((v) => v / len);
}

/** All even permutations of four entries. */
function evenPermutations(a, b, c, d) {
  return [
    [a, b, c, d],
    [a, c, d, b],
    [a, d, b, c],
    [b, a, d, c],
    [b, c, a, d],
    [b, d, c, a],
    [c, a, b, d],
    [c, b, d, a],
    [c, d, a, b],
    [d, a, c, b],
    [d, b, a, c],
    [d, c, b, a],
  ];
}

/** Generate the 120 unit icosians as quaternions [w, x, y, z]. */
export function binaryIcosahedralGroup() {
  const set = new Map();
  const add = (q) => {
    const n = normalizeQuat(q);
    const key = qKey(n);
    if (!set.has(key)) set.set(key, n);
  };

  // 8: ±1 on each axis
  for (let axis = 0; axis < 4; axis += 1) {
    for (const sign of [-1, 1]) {
      const q = [0, 0, 0, 0];
      q[axis] = sign;
      add(q);
    }
  }

  // 16: (±1/2, ±1/2, ±1/2, ±1/2)
  for (let mask = 0; mask < 16; mask += 1) {
    add([0, 1, 2, 3].map((i) => ((mask >> i) & 1 ? 0.5 : -0.5)));
  }

  // 96: even permutations of (0, ±1/2, ±φ/2, ±1/(2φ))
  const base = [0, 0.5, PHI / 2, INV_PHI / 2];
  const perms = evenPermutations(...base);
  for (const perm of perms) {
    // Signs on the three nonzero positions (the zero position stays 0).
    for (let mask = 0; mask < 8; mask += 1) {
      let bit = 0;
      const q = perm.map((v) => {
        if (v === 0) return 0;
        const s = ((mask >> bit) & 1) === 1 ? 1 : -1;
        bit += 1;
        return v * s;
      });
      add(q);
    }
  }

  return [...set.values()];
}

/** Quaternion multiplication [w, x, y, z]. */
export function quatMul(a, b) {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

export function quatDot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
}

/**
 * 600-cell edge list: two vertices are adjacent when their inner product is
 * cos(π/5) = φ/2. That gives 720 edges and degree 12 at every vertex.
 */
export function build600Cell(group = binaryIcosahedralGroup()) {
  const edges = [];
  const target = PHI / 2;
  for (let i = 0; i < group.length; i += 1) {
    for (let j = i + 1; j < group.length; j += 1) {
      if (Math.abs(quatDot(group[i], group[j]) - target) < 1e-5) edges.push([i, j]);
    }
  }
  return { vertices: group, edges };
}

/** Rotate in the XW plane, then the YZ plane, then scale/project in R³. */
export function rotate4D(q, angle = 0, yzAngle = angle * 0.6) {
  const [w, x, y, z] = q;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  // XW
  const x1 = x * c - w * s;
  const w1 = x * s + w * c;
  // YZ
  const c2 = Math.cos(yzAngle);
  const s2 = Math.sin(yzAngle);
  const y1 = y * c2 - z * s2;
  const z1 = y * s2 + z * c2;
  return [w1, x1, y1, z1];
}

/** Softened stereographic projection S³ → R³ from the pole w = +1. */
export function stereographic(q, scale = 0.72, minDenom = 0.24) {
  const [w, x, y, z] = q;
  const denom = Math.max(minDenom, 1 - w);
  return [(x * scale) / denom, (y * scale) / denom, (z * scale) / denom];
}

/** Deterministic PRNG for reproducible geodesic samples. */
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

function randomUnitQuat(rng) {
  // Marsaglia-style uniform unit quaternion.
  const u1 = rng();
  const u2 = rng() * Math.PI * 2;
  const u3 = rng() * Math.PI * 2;
  const a = Math.sqrt(1 - u1);
  const b = Math.sqrt(u1);
  return [a * Math.cos(u2), a * Math.sin(u2), b * Math.cos(u3), b * Math.sin(u3)];
}

/**
 * Build `count` closed great circles on S³. Each keeps 120 copies under the
 * left action of I*, matching the quotient's geodesic flow. Vertex attributes
 * are laid out for direct GPU use.
 */
export function buildGeodesicImages(group = binaryIcosahedralGroup(), count = 26, seed = 20261220) {
  const rng = mulberry32(seed);
  const total = count * group.length;
  const q0 = new Float32Array(total * 4);
  const v0 = new Float32Array(total * 4);
  const g = new Float32Array(total * 4);
  const seedAttr = new Float32Array(total * 2);
  let k = 0;
  for (let line = 0; line < count; line += 1) {
    const a = randomUnitQuat(rng);
    // Orthogonal tangent by Gram–Schmidt against a random helper vector.
    let b = randomUnitQuat(rng);
    const dot = quatDot(a, b);
    b = b.map((v, i) => v - dot * a[i]);
    const len = Math.hypot(...b) || 1;
    b = b.map((v) => v / len);
    const speed = 0.55 + rng() * 1.15;
    const offset = rng() * Math.PI * 2;
    for (let j = 0; j < group.length; j += 1) {
      for (let c = 0; c < 4; c += 1) {
        q0[k * 4 + c] = a[c];
        v0[k * 4 + c] = b[c];
        g[k * 4 + c] = group[j][c];
      }
      seedAttr[k * 2] = speed;
      seedAttr[k * 2 + 1] = offset + line * 0.61803398875;
      k += 1;
    }
  }
  return { q0, v0, g, seed: seedAttr, count, images: group.length, total };
}

/** Bounding radius of the 600-cell after 4D rotation and projection. */
export function skeletonPositions(cell, angle = 0, scale = 0.72) {
  const out = new Float32Array(cell.vertices.length * 3);
  for (let i = 0; i < cell.vertices.length; i += 1) {
    const p = stereographic(rotate4D(cell.vertices[i], angle), scale);
    out[i * 3] = p[0];
    out[i * 3 + 1] = p[1];
    out[i * 3 + 2] = p[2];
  }
  return out;
}

/** Exact facts for the Poincaré homology sphere and its universal cover. */
export const POINCARE_FACTS = {
  manifold: 'Σ(2,3,5) = S³ / I*',
  groupName: 'Binary icosahedral I*',
  groupOrder: 120,
  h1: 0,
  volume: Math.PI ** 2 / 60,
  dodecaFaces: 12,
  dodecaVertices: 20,
  dodecaEdges: 30,
  twistDeg: 36,
  cell600Vertices: 120,
  cell600Edges: 720,
  cell600Cells: 600,
  cell120Vertices: 600,
  cell120Edges: 1200,
  cell120Cells: 120,
};

export function verifyGroup(group = binaryIcosahedralGroup()) {
  const cell = build600Cell(group);
  let maxNormError = 0;
  for (const q of group) {
    maxNormError = Math.max(maxNormError, Math.abs(Math.hypot(...q) - 1));
  }
  const counts = new Array(group.length).fill(0);
  for (const [a, b] of cell.edges) {
    counts[a] += 1;
    counts[b] += 1;
  }
  return {
    order: group.length,
    edges: cell.edges.length,
    degree: Math.min(...counts),
    maxDegree: Math.max(...counts),
    regular: counts.every((c) => c === 12),
    maxNormError,
  };
}
