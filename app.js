import { SHAPES, SYMMETRIES, cell, decode, encode, invent, makeGrid, move, partners, symmetry, trace } from './kolam.js';

const $ = (id) => document.getElementById(id);
const svg = $('kolam'), form = $('controls'), CHALK = '#fbf6ea';
const COLOURS = [
  ['#fbf6ea', 'வெள்ளை White'], ['#d92b3f', 'குங்குமம் Red'], ['#f07a24', 'செம்மஞ்சள் Orange'], ['#f4bb21', 'மஞ்சள் Yellow'],
  ['#4aa653', 'பச்சை Green'], ['#3f86e0', 'நீலம் Blue'], ['#9563cf', 'ஊதா Violet'], ['#f07fab', 'தாமரை Pink'],
];
const FLOORS = { earth: ['#4a2c20', 'செம்மண்', 'Red earth'], kaavi: ['#8a3a24', 'காவி', 'Kaavi'], saanam: ['#2f3a2a', 'சாணம்', 'Washed yard'], stone: ['#34383f', 'கருங்கல்', 'Stone'] };
const HINTS = {
  weave: 'இரு புள்ளிகளுக்கு நடுவே தொட்டால் இழை மாறும்.\nTap between two dots to change the weave.',
  colour: 'புள்ளியைத் தொட்டு வண்ணம் இடுங்கள்.\nTap a dot to colour the space around it.',
  draw: 'விரலால் வரையுங்கள்; சமச்சீராக மீண்டும் வரும்.\nDraw with your finger and it repeats all round.',
};
const store = 'kolam';

// ---------- state ----------
let k = { shape: 'diamond', size: 7, closed: [], fills: {}, strokes: [] }; // the kolam itself; undo restores this
let ui = { sym: 'spin', floor: 'earth', line: true, dots: true, words: '' };
let tool = 'weave', colour = 1, grid, mats, past = [], cursor = -1, playing = 0;

function load() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(store)) ?? {}; } catch { /* first visit, or storage is off */ }
  const { ui: u = {}, k: old = {} } = saved;
  if (SYMMETRIES.includes(u.sym)) ui.sym = u.sym;
  if (Object.hasOwn(FLOORS, u.floor ?? '')) ui.floor = u.floor;
  for (const f of ['line', 'dots']) if (typeof u[f] === 'boolean') ui[f] = u[f];
  if (typeof u.words === 'string') ui.words = u.words.slice(0, 40);
  const mine = typeof old.code === 'string' && decode(old.code);
  if (mine) {
    const n = makeGrid(mine.shape, mine.size).dots.length;
    k = {
      ...mine,
      fills: Object.fromEntries(Object.entries(old.fills ?? {}).filter(([i, c]) => +i >= 0 && +i < n && COLOURS[c])),
      strokes: (Array.isArray(old.strokes) ? old.strokes : []).filter((s) => COLOURS[s?.c] && [s.p, s.m].every((list) => Array.isArray(list) && list.length && list.every((q) => Array.isArray(q) && q.every(Number.isFinite)))),
    };
  }
  const [weave, fills = ''] = location.hash.slice(1).split('.');
  const linked = decode(weave);
  if (linked) {
    if (k.closed.length) past.push(JSON.stringify(k)); // Undo brings back your own kolam
    const count = makeGrid(linked.shape, linked.size).dots.length;
    k = { ...linked, strokes: [], fills: fills.length === count ? Object.fromEntries([...fills].flatMap((c, i) => (COLOURS[c] ? [[i, +c]] : []))) : {} };
    history.replaceState(null, '', location.pathname + location.search);
  }
}
const save = () => { try { localStorage.setItem(store, JSON.stringify({ ui, k: { code: encode(k), fills: k.fills, strokes: k.strokes } })); } catch { /* full or off */ } };
const regrid = () => { grid = makeGrid(k.shape, k.size); mats = symmetry(ui.sym, grid.sides); cursor = -1; };

/** Every change to the kolam goes through here, so it can be undone. */
function change(edit) {
  stop();
  past.push(JSON.stringify(k));
  if (past.length > 80) past.shift();
  edit();
  save(); render();
}
const fresh = (shape, size) => { k = { shape, size, closed: [], fills: {}, strokes: [] }; regrid(); k.closed = invent(grid, ui.sym); };

// ---------- drawing ----------
const strokePath = (p) => {
  if (p.length < 2) return `M${p[0][0]} ${p[0][1]}h.001`;
  let d = `M${p[0].join(' ')}`;
  for (let i = 1; i < p.length - 1; i++) d += `Q${p[i].join(' ')} ${(p[i][0] + p[i + 1][0]) / 2} ${(p[i][1] + p[i + 1][1]) / 2}`;
  return `${d}L${p.at(-1).join(' ')}`;
};
/** A stroke repeated round the kolam, with exact repeats removed. */
const copies = (s) => [...new Set(s.m.map((m) => strokePath(s.p.map(([x, y]) => move(m, x, y).map((v) => +v.toFixed(3))))))];
/** The picture as plain shapes, used by both the screen and the shared image. */
function shapes() {
  const out = Object.entries(k.fills).map(([i, c]) => ({ d: cell(grid, k.closed, +i), fill: COLOURS[c][0] }));
  if (ui.line) for (const l of trace(grid, k.closed)) out.push({ d: l.path, line: CHALK, width: 0.085, long: l.length });
  for (const s of k.strokes) for (const d of copies(s)) out.push({ d, line: COLOURS[s.c][0], width: 0.085, long: s.p.length / 6 });
  if (ui.dots) for (const p of grid.dots) out.push({ d: `M${p.x} ${p.y}h.001`, line: CHALK, width: 0.15, dot: true });
  return out;
}
const half = () => grid.reach + 0.75;
const markup = (s) => (s.fill ? `<path d="${s.d}" fill="${s.fill}"/>`
  : `<path d="${s.d}" fill="none" stroke="${s.line}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round"${s.dot ? ' class="dot"' : ' class="line"'}/>`);

function render() {
  const h = half();
  svg.setAttribute('viewBox', `${-h} ${-h} ${2 * h} ${2 * h}`);
  svg.innerHTML = shapes().map(markup).join('') + '<g id="live"></g>';
  showCursor();
  const loops = trace(grid, k.closed).length;
  $('count').textContent = !ui.line ? '' : loops === 1 ? 'ஒரே இழை! · One single line' : `${loops} இழைகள் · ${loops} lines`;
  const { sizes } = SHAPES[k.shape], at = sizes.indexOf(k.size);
  $('size').textContent = { square: `${k.size} × ${k.size}`, diamond: `${k.size} புள்ளி, 1 வரை`, hexagon: `${k.size} புள்ளி, ${(k.size + 1) / 2} வரை` }[k.shape];
  $('smaller').disabled = at === 0;
  $('bigger').disabled = at === sizes.length - 1;
  $('undo').disabled = !past.length;
  $('clear').disabled = !k.strokes.length && !Object.keys(k.fills).length;
  form.elements.shape.value = k.shape;
  form.elements.sym.value = ui.sym;
  form.elements.floor.value = ui.floor;
  form.elements.line.checked = ui.line;
  form.elements.dots.checked = ui.dots;
  document.documentElement.style.setProperty('--floor', FLOORS[ui.floor][0]);
  document.querySelector('meta[name=theme-color]').content = FLOORS[ui.floor][0];
  $('hint').innerText = tool === 'weave' && !ui.line ? 'இழையை மாற்ற, முதலில் "இழையைக் காட்டு" என்பதைத் தேர்ந்தெடுங்கள்.\nTurn on "Show the woven line" to change the weave.' : HINTS[tool];
  svg.classList.toggle('draw', tool === 'draw');
  $('palette').hidden = tool === 'weave';
  $('eraser').hidden = tool !== 'colour';
}

// ---------- tapping, colouring and freehand ----------
const place = (e) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [p.x, p.y]; };
const targets = () => (tool === 'colour' ? grid.dots : tool === 'weave' && ui.line ? grid.edges : []);
const nearest = (list, x, y, within) => {
  let best = -1, far = within;
  list.forEach((t, i) => { const d = Math.hypot(t.x - x, t.y - y); if (d < far) { far = d; best = i; } });
  return best;
};
function act(i) {
  if (i < 0) return;
  const group = partners(targets(), i, mats);
  if (tool === 'weave') change(() => { const v = !k.closed[i]; group.forEach((j) => { k.closed[j] = v; }); });
  else change(() => { const off = colour < 0 || k.fills[i] === colour; group.forEach((j) => { if (off) delete k.fills[j]; else k.fills[j] = colour; }); });
}
svg.addEventListener('click', (e) => { if (e.detail && tool !== 'draw') { cursor = -1; act(nearest(targets(), ...place(e), 0.6)); } });

function showCursor() {
  const t = targets()[cursor];
  if (tool !== 'draw' && $('live')) $('live').innerHTML = t ? `<circle cx="${t.x}" cy="${t.y}" r=".24" fill="none" stroke="#f4bb21" stroke-width=".06"/>` : '';
}
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
svg.addEventListener('keydown', (e) => {
  const list = targets(), dir = ARROWS[e.key];
  if (!list.length) return;
  if (dir) {
    e.preventDefault();
    const from = list[cursor];
    if (!from) cursor = nearest(list, 0, 0, 9);
    else {
      let best = -1, score = 9;
      list.forEach((t, i) => {
        const ahead = (t.x - from.x) * dir[0] + (t.y - from.y) * dir[1], aside = Math.abs((t.x - from.x) * dir[1]) + Math.abs((t.y - from.y) * dir[0]);
        if (ahead > 0.1 && ahead + aside * 2 < score) { score = ahead + aside * 2; best = i; }
      });
      if (best >= 0) cursor = best;
    }
    showCursor();
  } else if ((e.key === 'Enter' || e.key === ' ') && cursor >= 0) { e.preventDefault(); act(cursor); }
});

let stroke = null;
svg.addEventListener('pointerdown', (e) => {
  if (tool !== 'draw' || stroke || e.button) return;
  stop();
  svg.setPointerCapture(e.pointerId);
  stroke = { id: e.pointerId, c: Math.max(colour, 0), m: mats, p: [place(e).map((v) => +v.toFixed(3))] };
  drawLive();
});
const drawLive = () => { $('live').innerHTML = copies(stroke).map((d) => markup({ d, line: COLOURS[stroke.c][0], width: 0.085 })).join(''); };
svg.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stroke?.id) return;
  const p = place(e).map((v) => +v.toFixed(3));
  if (Math.hypot(p[0] - stroke.p.at(-1)[0], p[1] - stroke.p.at(-1)[1]) < 0.06) return;
  stroke.p.push(p);
  drawLive();
});
svg.addEventListener('pointerup', (e) => {
  if (e.pointerId !== stroke?.id) return;
  const { c, m, p } = stroke;
  stroke = null;
  change(() => k.strokes.push({ c, m, p }));
});
svg.addEventListener('pointercancel', () => { if (stroke) { stroke = null; $('live').innerHTML = ''; } });

// ---------- watching it being drawn ----------
function stop() {
  if (!playing) return;
  cancelAnimationFrame(playing);
  playing = 0;
  $('play').firstChild.data = 'வரைந்து காட்டு';
  $('play').lastElementChild.textContent = 'Watch it drawn';
  render();
}
function play() {
  if (playing) { stop(); return; }
  const lines = [...svg.querySelectorAll('.line')], specs = shapes().filter((s) => s.long);
  if (!lines.length) return;
  $('play').firstChild.data = 'நிறுத்து';
  $('play').lastElementChild.textContent = 'Stop';
  const fills = [...svg.querySelectorAll('path[fill^="#"]')];
  fills.forEach((f) => { f.style.opacity = 0; });
  const total = specs.reduce((n, s) => n + s.long, 0), time = Math.min(24000, Math.max(4000, total * 130));
  let sum = 0;
  const parts = lines.map((el, i) => {
    const long = el.getTotalLength(), from = sum / total;
    sum += specs[i].long;
    el.style.strokeDasharray = `${long} ${long + 1}`;
    el.style.strokeDashoffset = long;
    el.style.visibility = 'hidden'; // a round line end would show as a stray dot
    return { el, long, from, to: sum / total };
  });
  $('live').innerHTML = `<circle r=".11" fill="${CHALK}"/>`;
  const tip = $('live').firstChild;
  let start;
  const step = (t) => {
    start ??= t;
    const f = Math.min(1, (t - start) / time);
    for (const p of parts) {
      const part = Math.min(1, Math.max(0, (f - p.from) / (p.to - p.from)));
      if (part > 0) p.el.style.visibility = '';
      p.el.style.strokeDashoffset = p.long * (1 - part);
      if (part > 0 && part < 1) { const q = p.el.getPointAtLength(p.long * part); tip.setAttribute('cx', q.x); tip.setAttribute('cy', q.y); }
    }
    if (f < 1) { playing = requestAnimationFrame(step); return; }
    stop();
  };
  playing = requestAnimationFrame(step);
}

// ---------- controls ----------
$('palette').insertAdjacentHTML('beforeend', COLOURS.map(([c, name], i) =>
  `<label title="${name}"><input type="radio" name="colour" value="${i}" aria-label="${name}"${i === 1 ? ' checked' : ''}><span style="background:${c}"></span></label>`).join('')
  + '<label id="eraser" title="அழி Remove"><input type="radio" name="colour" value="-1" aria-label="வண்ணம் நீக்கு Remove colour"><span>✕</span></label>');
$('floors').insertAdjacentHTML('beforeend', Object.entries(FLOORS).map(([id, [c, ta, en]]) =>
  `<label><input type="radio" name="floor" value="${id}"><span style="--swatch:${c}">${ta}<small>${en}</small></span></label>`).join(''));

form.addEventListener('submit', (e) => e.preventDefault());
form.addEventListener('change', ({ target: t }) => {
  if (t.name === 'shape') {
    const { sizes } = SHAPES[t.value];
    change(() => fresh(t.value, sizes.reduce((a, b) => (Math.abs(b - k.size) < Math.abs(a - k.size) ? b : a))));
    return;
  }
  stop();
  if (t.name === 'tool') { tool = t.value; cursor = -1; if (tool === 'draw' && colour < 0) { colour = 0; form.elements.colour.value = '0'; } }
  if (t.name === 'colour') colour = +t.value;
  if (t.name === 'floor') ui.floor = t.value;
  if (t.name === 'sym') { ui.sym = t.value; mats = symmetry(ui.sym, grid.sides); }
  if (t.name === 'line' || t.name === 'dots') ui[t.name] = t.checked;
  save(); render();
});
const resize = (by) => () => { const { sizes } = SHAPES[k.shape]; change(() => fresh(k.shape, sizes[sizes.indexOf(k.size) + by])); };
$('smaller').onclick = resize(-1);
$('bigger').onclick = resize(1);
$('new').onclick = () => { ui.line = true; change(() => fresh(k.shape, k.size)); };
$('play').onclick = play;
$('undo').onclick = () => { stop(); k = JSON.parse(past.pop()); regrid(); save(); render(); };
$('clear').onclick = () => change(() => { k.fills = {}; k.strokes = []; });

// ---------- sharing ----------
let blob = null, pictureUrl = '';
const FONT = getComputedStyle(document.body).fontFamily;
async function paintPicture() {
  await document.fonts.load(`700 40px ${FONT}`, 'அ a').catch(() => {});
  const W = 1080, H = 1350, c = document.createElement('canvas'), words = ui.words.trim();
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = FLOORS[ui.floor][0];
  g.fillRect(0, 0, W, H);
  const size = 980, s = size / (2 * half());
  g.save();
  g.translate(W / 2, words ? 560 : 625);
  g.scale(s, s);
  g.lineCap = g.lineJoin = 'round';
  for (const p of shapes()) {
    const path = new Path2D(p.d);
    if (p.fill) { g.fillStyle = p.fill; g.fill(path); } else { g.strokeStyle = p.line; g.lineWidth = p.width; g.stroke(path); }
  }
  g.restore();
  g.textAlign = 'center';
  g.fillStyle = CHALK;
  if (words) {
    let px = 60;
    do g.font = `700 ${px}px ${FONT}`; while (g.measureText(words).width > W - 100 && (px -= 3) > 24);
    g.fillText(words, W / 2, 1180);
  }
  g.globalAlpha = 0.8;
  g.font = `400 30px ${FONT}`;
  g.fillText('கோலம் · inaivuit.com', W / 2, 1290);
  return new Promise((done) => { c.toBlob(done, 'image/png'); });
}
async function refresh() {
  blob = await paintPicture();
  URL.revokeObjectURL(pictureUrl);
  pictureUrl = URL.createObjectURL(blob);
  $('picture').src = $('save').href = pictureUrl;
}
const file = () => new File([blob], 'kolam.png', { type: 'image/png' });
const inClaude = Boolean(globalThis.claude); // Claude pages block downloads and have no address of their own to link to
$('share').onclick = async () => {
  stop();
  $('words').value = ui.words;
  await refresh();
  const can = navigator.canShare?.({ files: [file()] }) && !inClaude;
  $('send').hidden = !can;
  $('save').hidden = $('link').hidden = inClaude;
  $('sheet-note').textContent = inClaude ? 'படத்தை அழுத்திப் பிடித்துச் சேமிக்கலாம். Press and hold the picture to save it.' : '';
  $('sheet').showModal();
};
$('words').oninput = (e) => { ui.words = e.target.value; save(); refresh(); };
$('send').onclick = async () => {
  try { await navigator.share({ files: [file()] }); } catch (e) { if (e.name !== 'AbortError') $('sheet-note').textContent = 'பகிர முடியவில்லை. படத்தைச் சேமித்து அனுப்பலாம். Sharing did not work. Save the picture and send it instead.'; }
};
$('link').onclick = async () => {
  const fills = Object.keys(k.fills).length ? `.${grid.dots.map((_, i) => k.fills[i] ?? '-').join('')}` : '';
  const url = `${location.origin}${location.pathname}#${encode(k)}${fills}`;
  try {
    await navigator.clipboard.writeText(url);
    $('sheet-note').textContent = `இணைப்பு நகலெடுக்கப்பட்டது. Link copied.${k.strokes.length ? ' கைவரைவு படத்தில் மட்டுமே வரும். Freehand lines are only in the picture.' : ''}`;
  } catch { $('sheet-note').textContent = url; }
};
$('close').onclick = () => $('sheet').close();

try { navigator.serviceWorker?.register('sw.js').catch(() => {}); } catch { /* online only */ }

// ---------- start ----------
load();
regrid();
if (k.closed.length !== grid.edges.length) k.closed = invent(grid, ui.sym);
save(); render();
if (!matchMedia('(prefers-reduced-motion: reduce)').matches && !document.hidden) play();
