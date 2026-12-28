// The maths of சிக்கு கோலம். No DOM in here.
//
// Dots sit on a grid. Between two neighbouring dots the line either crosses over ("open") or turns
// back around its own dot ("closed"). Whatever is open or closed, the line always joins up into
// complete loops around every dot, which is what makes any choice a proper kolam.

const TURN = Math.PI * 2;
const LOOP = 0.36; // how far from its dot a line turns back; 0.5 is halfway to the next dot
const key = (x, y) => `${Math.round(x * 1000) + 0},${Math.round(y * 1000) + 0}`;

export const SHAPES = {
  square: { sides: 4, sizes: [3, 4, 5, 6, 7, 8, 9] },
  diamond: { sides: 4, sizes: [3, 5, 7, 9, 11] },
  hexagon: { sides: 6, sizes: [3, 5, 7, 9] },
};

/** Dots, and the edges between neighbours. `size` is the number of dots across the middle. */
export function makeGrid(shape, size) {
  const { sides } = SHAPES[shape];
  const dots = [], h = (size - 1) / 2;
  if (shape === 'hexagon') {
    for (let r = -h; r <= h; r++) for (let q = -h; q <= h; q++) {
      if (Math.abs(q + r) <= h) dots.push({ x: q + r / 2, y: (r * Math.sqrt(3)) / 2 });
    }
  } else {
    for (let y = -h; y <= h; y++) for (let x = -h; x <= h; x++) {
      if (shape === 'square' || Math.abs(x) + Math.abs(y) <= h) dots.push({ x, y });
    }
  }
  const at = new Map(dots.map((d, i) => [key(d.x, d.y), i]));
  const edges = [];
  dots.forEach((d) => { d.edge = Array(sides).fill(-1); d.next = Array(sides).fill(-1); });
  dots.forEach((d, i) => {
    for (let s = 0; s < sides / 2; s++) {
      const a = (s * TURN) / sides;
      const j = at.get(key(d.x + Math.cos(a), d.y + Math.sin(a)));
      if (j === undefined) continue;
      const e = edges.push({ x: (d.x + dots[j].x) / 2, y: (d.y + dots[j].y) / 2 }) - 1;
      d.edge[s] = e; d.next[s] = j;
      dots[j].edge[s + sides / 2] = e; dots[j].next[s + sides / 2] = i;
    }
  });
  const reach = Math.max(...dots.map((d) => Math.max(Math.abs(d.x), Math.abs(d.y))));
  return { shape, size, sides, dots, edges, reach };
}

/** One quarter (or sixth) of the way round a dot, clockwise from side s to the next side. */
function arc(grid, closed, dot, s) {
  const { sides, dots } = grid, d = dots[dot], step = TURN / sides;
  const slant = TURN / 4 - step / 2; // the angle at which open lines cross
  const end = (side, arriving) => {
    const a = side * step, e = d.edge[side], open = e >= 0 && !closed[e];
    const r = open ? 0.5 : LOOP;
    const t = open ? (arriving ? a + slant : a + TURN / 2 - slant) : a + TURN / 4;
    return { x: d.x + r * Math.cos(a), y: d.y + r * Math.sin(a), tx: Math.cos(t), ty: Math.sin(t) };
  };
  const p = end(s, false), q = end((s + 1) % sides, true);
  const pull = Math.hypot(q.x - p.x, q.y - p.y) * (sides === 4 ? 0.39 : 0.351); // exact circle when both sides are closed
  return [p.x, p.y, p.x + p.tx * pull, p.y + p.ty * pull, q.x - q.tx * pull, q.y - q.ty * pull, q.x, q.y];
}

const n3 = (v) => +v.toFixed(3);
const toPath = (arcs) => `M${n3(arcs[0][0])} ${n3(arcs[0][1])}${arcs.map((c) => `C${c.slice(2).map(n3).join(' ')}`).join('')}Z`;

/** Follows the line until every part is drawn. Returns one entry per separate loop (இழை). */
export function trace(grid, closed) {
  const { sides, dots } = grid, seen = new Set(), loops = [];
  dots.forEach((_, dot0) => {
    for (let s0 = 0; s0 < sides; s0++) {
      if (seen.has(dot0 * sides + s0)) continue;
      const arcs = [];
      let dot = dot0, s = s0, forward = true;
      do {
        seen.add(dot * sides + s);
        const c = arc(grid, closed, dot, s);
        arcs.push(forward ? c : [c[6], c[7], c[4], c[5], c[2], c[3], c[0], c[1]]);
        const side = forward ? (s + 1) % sides : s, e = dots[dot].edge[side];
        if (e >= 0 && !closed[e]) { // cross over, and go round the next dot the other way
          dot = dots[dot].next[side];
          const across = (side + sides / 2) % sides;
          s = forward ? (across + sides - 1) % sides : across;
          forward = !forward;
        } else s = forward ? side : (side + sides - 1) % sides;
      } while (!(dot === dot0 && s === s0 && forward));
      loops.push({ path: toPath(arcs), length: arcs.length });
    }
  });
  return loops;
}

/** The space around one dot, for filling with colour. */
export const cell = (grid, closed, dot) =>
  toPath(Array.from({ length: grid.sides }, (_, s) => arc(grid, closed, dot, s)));

/** Symmetry as 2×2 matrices [a, b, c, d]: x' = ax + by, y' = cx + dy. */
export const SYMMETRIES = ['full', 'spin', 'mirror', 'none'];
export function symmetry(name, sides) {
  const spin = (i) => { const a = (i * TURN) / sides, c = Math.cos(a), s = Math.sin(a); return [c, -s, s, c]; };
  const turns = Array.from({ length: sides }, (_, i) => spin(i));
  const flip = ([a, b, c, d]) => [-a, b, -c, d];
  if (name === 'full') return [...turns, ...turns.map(flip)];
  if (name === 'spin') return turns;
  if (name === 'mirror') return [turns[0], flip(turns[0])];
  return [turns[0]];
}
export const move = ([a, b, c, d], x, y) => [a * x + b * y, c * x + d * y];

/** Every item (dot or edge) that must change together with item i. */
export function partners(items, i, mats) {
  const at = new Map(items.map((p, j) => [key(p.x, p.y), j]));
  return [...new Set(mats.map((m) => at.get(key(...move(m, items[i].x, items[i].y)))).filter((j) => j !== undefined))];
}

/** A new symmetrical kolam, preferring few separate loops. `random` is like Math.random. */
export function invent(grid, sym, random = Math.random, tries = 160) {
  const mats = symmetry(sym, grid.sides), groups = [], done = new Set();
  grid.edges.forEach((_, i) => {
    if (done.has(i)) return;
    const g = partners(grid.edges, i, mats);
    g.forEach((j) => done.add(j));
    groups.push(g);
  });
  let best = null;
  for (let t = 0; t < tries; t++) {
    const closed = Array(grid.edges.length).fill(false), chance = 0.15 + random() * 0.3;
    for (const g of groups) if (random() < chance) g.forEach((j) => { closed[j] = true; });
    const shut = closed.filter(Boolean).length / closed.length;
    if (!shut || !joined(grid, closed)) continue;
    const loops = trace(grid, closed).length;
    const score = loops + Math.abs(shut - 0.3) * 2 + random() * 0.8;
    if (!best || score < best.score) best = { score, closed };
  }
  return best ? best.closed : Array(grid.edges.length).fill(false);
}
/** Is the kolam one connected piece? */
function joined(grid, closed) {
  const seen = new Set([0]), todo = [0];
  while (todo.length) {
    const d = grid.dots[todo.pop()];
    d.edge.forEach((e, s) => { if (e >= 0 && !closed[e] && !seen.has(d.next[s])) { seen.add(d.next[s]); todo.push(d.next[s]); } });
  }
  return seen.size === grid.dots.length;
}

// ---------- links: shape, size and closed edges as short text ----------
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function encode({ shape, size, closed }) {
  let out = '';
  for (let i = 0; i < closed.length; i += 6) {
    out += DIGITS[[0, 1, 2, 3, 4, 5].reduce((v, b) => v | (closed[i + b] ? 1 << b : 0), 0)];
  }
  return `${shape}-${size}-${out}`;
}
export function decode(text) {
  const m = /^(square|diamond|hexagon)-(\d+)-([\w-]*)$/.exec(text);
  if (!m || !SHAPES[m[1]].sizes.includes(+m[2])) return null;
  const count = makeGrid(m[1], +m[2]).edges.length;
  if (m[3].length !== Math.ceil(count / 6)) return null;
  return { shape: m[1], size: +m[2], closed: Array.from({ length: count }, (_, i) => Boolean(DIGITS.indexOf(m[3][Math.floor(i / 6)]) >> (i % 6) & 1)) };
}
