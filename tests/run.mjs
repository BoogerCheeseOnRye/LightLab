// Headless checks for the LightLab mathematical core and agent layer.
// Run with: npm test

import assert from 'node:assert/strict';
import {
  binaryIcosahedralGroup,
  build600Cell,
  verifyGroup,
  buildGeodesicImages,
  POINCARE_FACTS,
} from '../src/core/poincare.js';
import {
  SPECIMENS,
  getSpecimen,
  getSpecimenCurves,
  measureSpecimen,
  resolveSpecimen,
} from '../src/core/specimens.js';
import { evaluateSliceField, sliceIntersections, vortexCharges } from '../src/core/field-slice.js';
import {
  createInitialState,
  activeDimensionCount,
  clampParam,
  resolvePaletteIndex,
  PALETTES,
} from '../src/core/lab-state.js';
import { createAgent } from '../src/core/agent.js';

let passed = 0;
const failures = [];
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`FAIL  ${name}\n      ${error.message}`);
  }
}

console.log('LightLab core checks');

check('binary icosahedral group has 120 unit quaternions', () => {
  const g = binaryIcosahedralGroup();
  assert.equal(g.length, 120);
  for (const q of g) assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-12);
});

check('600-cell has 120 vertices, 720 edges, degree 12', () => {
  const cell = build600Cell();
  assert.equal(cell.vertices.length, 120);
  assert.equal(cell.edges.length, 720);
  const v = verifyGroup();
  assert.equal(v.regular, true);
  assert.equal(v.degree, 12);
  assert.ok(v.maxNormError < 1e-12);
});

check('geodesic images: 26 on S3 x 120 images = 3120 points', () => {
  const data = buildGeodesicImages();
  assert.equal(data.total, 3120);
  assert.equal(data.images, 120);
  assert.equal(data.count, 26);
  assert.ok(data.seed.every((x) => Number.isFinite(x)));
});

check('Poincaré facts: order 120, trivial H1, volume pi^2/60', () => {
  assert.equal(POINCARE_FACTS.groupOrder, 120);
  assert.equal(POINCARE_FACTS.h1, 0);
  assert.ok(Math.abs(POINCARE_FACTS.volume - Math.PI ** 2 / 60) < 1e-15);
  assert.equal(POINCARE_FACTS.cell600Edges, 720);
  assert.equal(POINCARE_FACTS.cell600Cells, 600);
});

check('specimen catalogue has six entries with unique ids', () => {
  assert.equal(SPECIMENS.length, 6);
  assert.equal(new Set(SPECIMENS.map((s) => s.id)).size, 6);
  assert.equal(resolveSpecimen('T(2,3)'), 'trefoil');
  assert.equal(resolveSpecimen('figure eight'), 'figure8');
  assert.equal(resolveSpecimen('Poincaré'), 'poincare');
  assert.equal(resolveSpecimen('nonsense'), null);
});

const expectedCrossings = { trefoil: 3, cinquefoil: 5, t34: 8, figure8: 4, hopf: 2 };

for (const id of Object.keys(expectedCrossings)) {
  check(`${id}: projected crossing count matches the known minimal diagram`, () => {
    const m = measureSpecimen(id);
    assert.equal(m.projectionCrossings, expectedCrossings[id]);
    assert.ok(m.length > 5);
    assert.ok(m.curvatureDeg > 360);
  });
}

check('trefoil: Gauss writhe estimate is about -3.38', () => {
  const m = measureSpecimen('trefoil');
  assert.ok(m.writhe < -3.0 && m.writhe > -3.8, `writhe ${m.writhe}`);
});

check('figure-eight: writhe estimate is near zero (amphichiral)', () => {
  const m = measureSpecimen('figure8');
  assert.ok(Math.abs(m.writhe) < 0.4, `writhe ${m.writhe}`);
});

check('Hopf link: Gauss linking estimate is 1.00', () => {
  const m = measureSpecimen('hopf');
  assert.equal(m.components, 2);
  assert.ok(Math.abs(m.linking[0] - 1) < 0.02, `linking ${m.linking[0]}`);
});

check('Fáry–Milnor check: every nontrivial knot specimen exceeds 720° total curvature', () => {
  for (const id of ['trefoil', 'cinquefoil', 't34', 'figure8']) {
    const m = measureSpecimen(id);
    assert.ok(m.curvatureDeg > 720, `${id} curvature ${m.curvatureDeg}`);
  }
});

check('Poincaré measurement contains the exact finite-group facts', () => {
  const m = measureSpecimen('poincare');
  assert.equal(m.kind, 'manifold');
  assert.equal(m.groupOrder, 120);
  assert.equal(m.skeleton.vertices, 120);
  assert.equal(m.skeleton.edges, 720);
});

for (const id of ['trefoil', 'cinquefoil', 't34', 'figure8', 'hopf']) {
  check(`${id}: phase slice zeros equal real curve-plane intersections with net charge = zero count`, () => {
    const curves = getSpecimenCurves(id);
    for (const z of [-0.4, 0, 0.35]) {
      const intersections = sliceIntersections(curves, z);
      const field = evaluateSliceField(curves, z, { size: 64 });
      assert.equal(field.zeroCount, intersections.length);
      const charges = vortexCharges(field);
      assert.equal(charges.length, intersections.length);
      const sum = charges.reduce((a, b) => a + b.charge, 0);
      assert.equal(sum, intersections.length, `charge sum ${sum} at z=${z}`);
    }
  });

  check(`${id}: slice outside the curve has no phase zeros`, () => {
    const curves = getSpecimenCurves(id);
    const field = evaluateSliceField(curves, 1.28, { size: 64 });
    assert.equal(field.zeroCount, 0);
  });
}

check('phase field stays finite and normalized', () => {
  const curves = getSpecimenCurves('trefoil');
  const field = evaluateSliceField(curves, 0, { size: 96 });
  let max = 0;
  for (const v of field.data) {
    assert.ok(Number.isFinite(v));
    max = Math.max(max, Math.abs(v));
  }
  assert.ok(max <= 1.0001, `max ${max}`);
});

check('initial state has 7 of 10 dimensions active and valid defaults', () => {
  const s = createInitialState();
  assert.equal(activeDimensionCount(s.dimensions), 7);
  assert.equal(s.targetFps, 120);
  assert.equal(s.quality, 'auto');
  assert.equal(PALETTES.length, 6);
  assert.equal(resolvePaletteIndex(1), 0);
  assert.equal(resolvePaletteIndex(6), 5);
  assert.equal(resolvePaletteIndex(0), 0);
  assert.equal(resolvePaletteIndex('solar'), 1);
  assert.equal(resolvePaletteIndex('not-a-palette'), null);
});

check('clampParam respects ranges and steps', () => {
  assert.equal(clampParam('flow', 99), 2);
  assert.equal(clampParam('flow', -5), 0);
  assert.equal(clampParam('sliceZ', 0.444), 0.44);
  assert.equal(clampParam('oam', 6.7), 6);
  assert.equal(clampParam('oam', 0.2), 1);
});

// ---------- agent layer with a stub store ----------

function makeAgentHarness(initial = createInitialState()) {
  const state = initial;
  const calls = [];
  const actions = {
    open(id, source) {
      calls.push(['open', id, source]);
      const spec = getSpecimen(id);
      state.subject = id;
      state.measurement = measureSpecimen(id);
      return { ok: true };
    },
    setDimension(id, on, source) {
      calls.push(['setDimension', id, on, source]);
      const spec = getSpecimen(id === 'poincare' ? 'poincare' : state.subject);
      if (spec.kind === 'manifold' && !['x', 'y', 'z', 'w', 't', 'topology'].includes(id)) {
        return { error: `${id} applies to vortex specimens only.` };
      }
      state.dimensions = { ...state.dimensions, [id]: on };
      return { ok: true };
    },
    setParam(key, value, source) {
      calls.push(['setParam', key, value, source]);
      const next = clampParam(key, value);
      state.params = { ...state.params, [key]: next };
      return { ok: true, value: next };
    },
    setPalette(i, source) {
      calls.push(['setPalette', i, source]);
      state.params = { ...state.params, palette: i };
      return { ok: true };
    },
    setQuality(q, source) {
      calls.push(['setQuality', q, source]);
      state.quality = q;
      return { ok: true };
    },
    setTargetFps(n, source) {
      calls.push(['setTargetFps', n, source]);
      state.targetFps = n;
      return { ok: true };
    },
    setOrbit(b, source) {
      calls.push(['setOrbit', b, source]);
      state.params = { ...state.params, autoOrbit: b };
      return { ok: true };
    },
    play(source) {
      calls.push(['play', source]);
      state.playing = true;
      return { ok: true };
    },
    pause(source) {
      calls.push(['pause', source]);
      state.playing = false;
      return { ok: true };
    },
    reset(source) {
      calls.push(['reset', source]);
      return { ok: true };
    },
    measure(source) {
      calls.push(['measure', source]);
      return measureSpecimen(state.subject);
    },
    scan(source) {
      calls.push(['scan', source]);
      if (getSpecimen(state.subject).kind === 'manifold') return { error: 'Slice scan applies to vortex specimens.' };
      return { ok: true };
    },
    snapshot(source) {
      calls.push(['snapshot', source]);
      return { ok: true, filename: 'lightlab-test.json', bytes: 123 };
    },
    openGuide(source) {
      calls.push(['openGuide', source]);
      return { ok: true };
    },
    openPaper(source) {
      calls.push(['openPaper', source]);
      return { ok: true };
    },
  };
  const agent = createAgent({ getState: () => state, actions });
  return { agent, state, calls };
}

check('agent: compound command opens poincare, enables W, measures', () => {
  const { agent, state, calls } = makeAgentHarness();
  const res = agent.execute('open poincare; on w; measure');
  assert.equal(res.ok, true);
  assert.equal(state.subject, 'poincare');
  assert.equal(state.dimensions.w, true);
  assert.deepEqual(calls[0], ['open', 'poincare', 'agent']);
  assert.deepEqual(calls[1], ['setDimension', 'w', true, 'agent']);
  assert.deepEqual(calls[2], ['measure', 'agent']);
  assert.match(res.lines.at(-1), /π₁ order 120/);
});

check('agent: set slice, palette, quality, target, and scan', () => {
  const { agent, state, calls } = makeAgentHarness();
  let res = agent.execute('set slice 0.42');
  assert.equal(res.ok, true);
  assert.equal(state.params.sliceZ, 0.42);
  res = agent.execute('set palette 3');
  assert.equal(res.ok, true);
  assert.equal(state.params.palette, 2);
  res = agent.execute('set palette solar');
  assert.equal(state.params.palette, 1);
  res = agent.execute('set quality high');
  assert.equal(res.ok, true);
  assert.equal(state.quality, 'high');
  res = agent.execute('set target 144');
  assert.equal(res.ok, true);
  assert.equal(state.targetFps, 144);
  res = agent.execute('scan');
  assert.equal(res.ok, true);
  assert.ok(calls.some((c) => c[0] === 'scan'));
});

check('agent: rejects unknown input and unsupported Poincaré dimensions', () => {
  const { agent } = makeAgentHarness();
  assert.equal(agent.execute('open nope').ok, false);
  assert.equal(agent.execute('set nope 3').ok, false);
  assert.equal(agent.execute('set phase maybe').ok, false);
  agent.execute('open poincare');
  const res = agent.execute('on phase');
  assert.equal(res.ok, false);
  assert.match(res.lines[0], /vortex specimens only/);
  const scan = agent.execute('scan');
  assert.equal(scan.ok, false);
  assert.match(scan.lines[0], /vortex specimens/);
  assert.equal(agent.execute('set slice 0.3').ok, true); // stub does not gate params; only checks parsing
});

check('agent: status, help, play/pause, snapshot, orbit', () => {
  const { agent, state } = makeAgentHarness();
  let res = agent.execute('help');
  assert.equal(res.ok, true);
  assert.ok(res.lines.length > 8);
  res = agent.execute('pause');
  assert.equal(state.playing, false);
  res = agent.execute('play');
  assert.equal(state.playing, true);
  res = agent.execute('orbit off');
  assert.equal(state.params.autoOrbit, false);
  res = agent.execute('snapshot');
  assert.equal(res.ok, true);
  assert.match(res.lines[0], /lightlab-test\.json/);
  res = agent.execute('status');
  assert.equal(res.ok, true);
  assert.match(res.lines.join(' '), /7\/10 active/);
});

check('agent: bare specimen name opens it', () => {
  const { agent, state } = makeAgentHarness();
  const res = agent.execute('trefoil');
  assert.equal(res.ok, true);
  assert.equal(state.subject, 'trefoil');
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.error(`- ${f.name}: ${f.error.stack || f.error.message}`);
  process.exit(1);
}
