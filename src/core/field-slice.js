// Complex field on a slice plane. The zero set is pinned to the real
// intersections of the sampled knot centerline with the plane z = z0.
//
// On the plane we evaluate
//     ψ(x, y) = e^{i(kx x + ky y)} ∏_j ((x - x_j) + i (y - y_j)).
// Each factor contributes a unit phase vortex at (x_j, y_j), so the zeros are
// exactly the plane's intersections with the curve. This is the standard
// polynomial picture of phase singularities on a transverse plane, used here
// as a slice diagnostic rather than a full 3D paraxial beam solution.

export function sliceIntersections(components, z0) {
  const zeros = [];
  // Shift by a tiny generic offset so a vertex that lands exactly on the
  // plane is still counted once, and a curve tangent to the plane is not
  // over-counted. This changes no visible position at display scale.
  const ze = z0 + 1e-5;
  for (let c = 0; c < components.length; c += 1) {
    const comp = components[c];
    const pts = comp.points;
    const n = comp.count ?? pts.length / 3;
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const z1 = pts[i * 3 + 2] - ze;
      const z2 = pts[j * 3 + 2] - ze;
      if (z1 * z2 < 0) {
        const t = z1 / (z1 - z2);
        zeros.push({
          x: pts[i * 3] + t * (pts[j * 3] - pts[i * 3]),
          y: pts[i * 3 + 1] + t * (pts[j * 3 + 1] - pts[i * 3 + 1]),
          component: c,
        });
      }
    }
  }
  // Remove near-duplicates (vertices that land exactly on the plane).
  const unique = [];
  for (const z of zeros) {
    if (!unique.some((u) => Math.hypot(u.x - z.x, u.y - z.y) < 1e-3)) unique.push(z);
  }
  return unique;
}

/**
 * Evaluate the complex field on a size × size grid.
 * Returns Float32Array RGBA data, zeros, and amplitude statistics.
 */
export function evaluateSliceField(components, z0, { size = 160, extent = 1.9 } = {}) {
  const zeros = sliceIntersections(components, z0);
  const data = new Float32Array(size * size * 4);
  const n = zeros.length;
  // A mild nonvanishing background phase. It changes the phase pattern without
  // moving any zero, which keeps the vortex positions exact.
  const kx = 2.4;
  const ky = 1.7;
  let maxAmp = 0;
  for (let j = 0; j < size; j += 1) {
    const y = -extent + (2 * extent * j) / (size - 1);
    for (let i = 0; i < size; i += 1) {
      const x = -extent + (2 * extent * i) / (size - 1);
      const bg = kx * x + ky * y;
      let re = Math.cos(bg);
      let im = Math.sin(bg);
      for (let k = 0; k < n; k += 1) {
        const dx = x - zeros[k].x;
        const dy = y - zeros[k].y;
        const nr = re * dx - im * dy;
        const ni = re * dy + im * dx;
        // Damp the polynomial growth so the texture remains well-scaled.
        re = nr;
        im = ni;
        if (n > 2) {
          const damp = 1 / Math.sqrt(1 + (dx * dx + dy * dy) * 0.16);
          re *= damp;
          im *= damp;
        }
      }
      const idx = (j * size + i) * 4;
      data[idx] = re;
      data[idx + 1] = im;
      data[idx + 2] = 0;
      data[idx + 3] = 1;
      const amp = Math.hypot(re, im);
      if (amp > maxAmp) maxAmp = amp;
    }
  }
  // Normalize to a stable range. Zeros stay zeros under positive scaling.
  const inv = maxAmp > 0 ? 1 / maxAmp : 1;
  for (let i = 0; i < data.length; i += 4) {
    data[i] *= inv;
    data[i + 1] *= inv;
  }
  return { data, size, extent, zeros, zeroCount: n, maxAmp };
}

/** For each zero, the local vorticity sign (+1 or -1) for a compact readout. */
export function vortexCharges(field) {
  const { data, size, zeros, extent } = field;
  const sample = (x, y) => {
    const i = Math.max(0, Math.min(size - 1, Math.round(((x + extent) / (2 * extent)) * (size - 1))));
    const j = Math.max(0, Math.min(size - 1, Math.round(((y + extent) / (2 * extent)) * (size - 1))));
    const idx = (j * size + i) * 4;
    return Math.atan2(data[idx + 1], data[idx]);
  };
  const r = (4 * extent) / size;
  return zeros.map((z) => {
    let total = 0;
    let prev = sample(z.x + r, z.y);
    for (let k = 1; k <= 16; k += 1) {
      const a = (k / 16) * Math.PI * 2;
      const cur = sample(z.x + r * Math.cos(a), z.y + r * Math.sin(a));
      let d = cur - prev;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      total += d;
      prev = cur;
    }
    return { x: z.x, y: z.y, charge: Math.round(total / (Math.PI * 2)) };
  });
}
