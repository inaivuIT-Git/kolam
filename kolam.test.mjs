import test from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES, SYMMETRIES, cell, decode, encode, invent, makeGrid, partners, symmetry, trace } from './kolam.js';

const seeded = (a) => () => { a = (a * 1664525 + 1013904223) % 4294967296; return a / 4294967296; };
const all = (g, v) => Array(g.edges.length).fill(v);
const everyGrid = Object.entries(SHAPES).flatMap(([s, { sizes }]) => sizes.map((n) => makeGrid(s, n)));

test('dot counts', () => {
  assert.equal(makeGrid('square', 5).dots.length, 25);
  assert.equal(makeGrid('diamond', 7).dots.length, 25); // 1-3-5-7-5-3-1
  assert.equal(makeGrid('hexagon', 7).dots.length, 37); // 4-5-6-7-6-5-4
});

test('all closed: one ring per dot. All open: an n × n square weaves n loops', () => {
  for (const g of everyGrid) assert.equal(trace(g, all(g, true)).length, g.dots.length);
  for (const n of SHAPES.square.sizes) assert.equal(trace(makeGrid('square', n), all(makeGrid('square', n), false)).length, n);
});

test('any kolam: every side of every dot is drawn exactly once, and the line is unbroken and smooth', () => {
  const random = seeded(7);
  for (const g of everyGrid) for (let k = 0; k < 20; k++) {
    const closed = g.edges.map(() => random() < 0.4);
    const loops = trace(g, closed);
    assert.equal(loops.reduce((n, l) => n + l.length, 0), g.dots.length * g.sides);
    for (const { path } of loops) {
      const v = path.match(/-?[\d.]+/g).map(Number), segs = [];
      for (let i = 2; i < v.length; i += 6) segs.push([v[i - 2], v[i - 1], ...v.slice(i, i + 6)]);
      segs.forEach((a, i) => {
        const b = segs[(i + 1) % segs.length];
        assert.ok(Math.hypot(a[6] - b[0], a[7] - b[1]) < 0.002, 'unbroken');
        const u = [a[6] - a[4], a[7] - a[5]], w = [b[2] - b[0], b[3] - b[1]];
        const cos = (u[0] * w[0] + u[1] * w[1]) / (Math.hypot(...u) * Math.hypot(...w));
        assert.ok(cos > 0.999, `smooth: ${cos}`);
      });
    }
  }
});

test('symmetry partners stay on the grid and form closed groups', () => {
  for (const g of everyGrid) for (const name of SYMMETRIES) {
    const mats = symmetry(name, g.sides);
    for (const items of [g.edges, g.dots]) items.forEach((_, i) => {
      const p = partners(items, i, mats);
      assert.ok(p.includes(i));
      assert.deepEqual(new Set(partners(items, p[p.length - 1], mats)), new Set(p));
    });
    assert.equal(partners(g.edges, 0, mats).length >= 1, true);
  }
});

test('invented kolams are symmetrical, and often a single line', () => {
  let single = 0;
  for (let k = 1; k <= 20; k++) {
    const g = makeGrid('square', 5), closed = invent(g, 'spin', seeded(k * 99));
    g.edges.forEach((_, i) => partners(g.edges, i, symmetry('spin', 4)).forEach((j) => assert.equal(closed[i], closed[j])));
    if (trace(g, closed).length === 1) single++;
  }
  assert.ok(single >= 15, `${single} of 20`);
});

test('links round-trip, and bad links are refused', () => {
  const random = seeded(3);
  for (const g of everyGrid) {
    const k = { shape: g.shape, size: g.size, closed: g.edges.map(() => random() < 0.5) };
    assert.deepEqual(decode(encode(k)), k);
  }
  for (const bad of ['', 'x', 'square-5-', 'square-99-AAAA', 'diamond-4-AA', 'square-5-<b>']) assert.equal(decode(bad), null);
});

test('cells are closed shapes', () => {
  const g = makeGrid('hexagon', 5);
  g.dots.forEach((_, i) => assert.match(cell(g, all(g, false), i), /^M[-\d. ]+(C[-\d. ]+){6}Z$/));
});
