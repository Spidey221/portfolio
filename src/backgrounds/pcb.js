// Work background: a PCB. Copper traces routed at 45°/90°, vias at the corners and
// glowing signal pulses travelling along them. When a project is expanded, extra
// traces route from the board edges to it and pulses run towards it.
import { PALETTE as C, rgba, fitCanvas, layer, ticker, reducedMotion, isSmall, rng } from './common.js';

const DIRS = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
];

let fit = null;
let frameFn = null;
let getTarget = () => null;
let board = null; // static layer
let traces = []; // board traces: { pts, len, cum }
let pulses = [];
let routes = []; // traces towards the expanded project
let routeKey = '';
let routeAlpha = 0;

// ---------- geometry ----------
function makePath(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, len: cum[cum.length - 1] };
}

function pointAt(path, d) {
  const { pts, cum } = path;
  d = Math.max(0, Math.min(path.len, d));
  let i = 1;
  while (i < cum.length - 1 && cum[i] < d) i++;
  const seg = cum[i] - cum[i - 1] || 1;
  const t = (d - cum[i - 1]) / seg;
  return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
}

// stroke the part of a path between distances d0 and d1
function strokeRange(ctx, path, d0, d1) {
  d0 = Math.max(0, d0);
  d1 = Math.min(path.len, d1);
  if (d1 <= d0) return;
  const { pts, cum } = path;
  ctx.beginPath();
  ctx.moveTo(...pointAt(path, d0));
  for (let i = 1; i < pts.length - 1; i++) if (cum[i] > d0 && cum[i] < d1) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.lineTo(...pointAt(path, d1));
  ctx.stroke();
}

function buildBoard(w, h) {
  const small = isSmall();
  const g = small ? 30 : 26; // grid pitch
  const cols = Math.floor(w / g);
  const rows = Math.floor(h / g);
  const rand = rng(7);
  const used = new Set();
  const key = (x, y) => x + ',' + y;
  traces = [];
  const target = small ? 16 : Math.min(46, Math.round((w * h) / 26000));
  let attempts = 0;
  while (traces.length < target && attempts++ < target * 12) {
    let x = 1 + Math.floor(rand() * (cols - 1));
    let y = 1 + Math.floor(rand() * (rows - 1));
    if (used.has(key(x, y))) continue;
    let dir = Math.floor(rand() * 8);
    const pts = [[x, y]];
    const mine = [key(x, y)];
    const segs = 2 + Math.floor(rand() * 4);
    for (let s = 0; s < segs; s++) {
      const len = 2 + Math.floor(rand() * 7);
      let moved = 0;
      for (let k = 0; k < len; k++) {
        const nx = x + DIRS[dir][0];
        const ny = y + DIRS[dir][1];
        if (nx < 1 || ny < 1 || nx >= cols || ny >= rows || used.has(key(nx, ny))) break;
        x = nx;
        y = ny;
        mine.push(key(x, y));
        moved++;
      }
      if (!moved) break;
      pts.push([x, y]);
      // turn 45° (mostly) or 90°
      const turn = (rand() < 0.75 ? 1 : 2) * (rand() < 0.5 ? -1 : 1);
      dir = (dir + turn + 8) % 8;
    }
    if (pts.length < 2) continue;
    mine.forEach((k) => used.add(k));
    traces.push(makePath(pts.map(([px, py]) => [px * g + (w - cols * g) / 2, py * g + (h - rows * g) / 2])));
  }

  // static layer: traces, vias at corners, pads at the ends
  board = layer(w, h);
  const b = board.ctx;
  b.lineCap = 'round';
  b.lineJoin = 'round';
  b.strokeStyle = rgba(C.steel, 0.2);
  b.lineWidth = small ? 1.4 : 1.7;
  for (const t of traces) {
    b.beginPath();
    t.pts.forEach(([px, py], i) => (i ? b.lineTo(px, py) : b.moveTo(px, py)));
    b.stroke();
  }
  for (const t of traces) {
    t.pts.forEach(([px, py], i) => {
      const end = i === 0 || i === t.pts.length - 1;
      b.beginPath();
      b.arc(px, py, end ? 3.6 : 2.6, 0, Math.PI * 2);
      b.fillStyle = C.paper;
      b.fill();
      b.lineWidth = 1.3;
      b.strokeStyle = rgba(C.steel, end ? 0.36 : 0.28);
      b.stroke();
      if (end) {
        b.beginPath();
        b.arc(px, py, 1.1, 0, Math.PI * 2);
        b.fillStyle = rgba(C.steel, 0.45);
        b.fill();
      }
    });
  }
}

// Route from a board edge to an anchor beside the expanded project: run straight,
// then a 45° diagonal, then (if the diagonal ran out of room) a vertical leg.
function routeFrom(side, y0, ax, ay, w) {
  const x0 = side < 0 ? 0 : w;
  const run = Math.abs(ax - x0);
  const dy = ay - y0;
  const m = Math.min(14, run * 0.3); // final straight into the anchor
  const s = Math.min(Math.abs(dy), Math.max(0, run - m - 20));
  const sx = side < 0 ? 1 : -1;
  const xd = ax - sx * m; // where the diagonal (and vertical) ends
  const pts = [[x0, y0], [xd - sx * s, y0], [xd, y0 + Math.sign(dy) * s]];
  if (Math.abs(dy) > s + 0.5) pts.push([xd, ay]);
  pts.push([ax, ay]);
  return makePath(pts);
}

function updateRoutes(w, h) {
  const r = getTarget();
  if (!r || r.bottom < 0 || r.top > h) {
    routeKey = '';
    return false;
  }
  const ay = Math.max(70, Math.min(h - 30, r.top + Math.min(40, (r.bottom - r.top) / 2)));
  const k = `${Math.round(r.left)},${Math.round(ay)},${Math.round(r.right)},${w}`;
  if (k === routeKey) return true;
  routeKey = k;
  const offs = isSmall() ? [-120, 90] : [-210, -80, 60, 190];
  const leftX = Math.max(6, r.left - 10);
  const rightX = Math.min(w - 6, r.right + 10);
  routes = [];
  offs.forEach((o, i) => {
    const y0 = Math.max(20, Math.min(h - 20, ay + o));
    if (r.left > 24) routes.push(routeFrom(-1, y0, leftX, ay + (i - 1.5) * 4, w));
    if (w - r.right > 24) routes.push(routeFrom(1, Math.max(20, Math.min(h - 20, ay - o * 0.8)), rightX, ay + (i - 1.5) * 4, w));
  });
  // Phones: the project spans the width, so run rails down the side gutters instead,
  // from the top and bottom edges into the project, with a 45° jog at the end.
  if (!routes.length) {
    const rail = (gx, ex, fromTop) => {
      const jog = Math.abs(ex - gx);
      return makePath([[gx, fromTop ? 0 : h], [gx, fromTop ? ay - jog : ay + jog], [ex, ay]]);
    };
    const lg = Math.max(4, r.left / 2);
    const rg = Math.min(w - 4, (r.right + w) / 2);
    routes.push(rail(lg, r.left - 1, true), rail(lg, r.left - 1, false), rail(rg, r.right + 1, true), rail(rg, r.right + 1, false));
  }
  return true;
}

// ---------- drawing ----------
function spawn(onRoute) {
  const pool = onRoute ? routes : traces;
  if (!pool.length) return;
  const ri = Math.floor(Math.random() * pool.length);
  const fwd = onRoute || Math.random() < 0.5;
  // route pulses keep an index, not a path: routes are rebuilt whenever the project moves
  pulses.push({ path: pool[ri], ri, onRoute, t: fwd ? 0 : 1, dir: fwd ? 1 : -1, speed: onRoute ? 150 + Math.random() * 60 : 55 + Math.random() * 70 });
}

function drawPulse(ctx, p) {
  const d = p.t * p.path.len;
  const tail = p.onRoute ? 46 : 30;
  ctx.strokeStyle = rgba(C.signal, p.onRoute ? 0.42 : 0.3);
  ctx.lineWidth = 2;
  strokeRange(ctx, p.path, p.dir > 0 ? d - tail : d, p.dir > 0 ? d : d + tail);
  const [x, y] = pointAt(p.path, d);
  ctx.fillStyle = rgba(C.signal, 0.14);
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgba(C.signal, 0.85);
  ctx.beginPath();
  ctx.arc(x, y, 2.2, 0, Math.PI * 2);
  ctx.fill();
}

function draw(dt) {
  const { ctx, size } = fit;
  const { w, h } = size;
  ctx.clearRect(0, 0, w, h);
  if (board) ctx.drawImage(board.canvas, 0, 0, w, h);

  // routes towards the expanded project
  const hasTarget = updateRoutes(w, h);
  routeAlpha += ((hasTarget ? 1 : 0) - routeAlpha) * Math.min(1, dt * 5);
  if (!hasTarget && routeAlpha < 0.02) {
    routes = [];
    pulses = pulses.filter((p) => !p.onRoute);
  }
  if (routes.length && routeAlpha > 0.01) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = rgba(C.signal, 0.2 * routeAlpha);
    for (const r of routes) strokeRange(ctx, r, 0, r.len);
    ctx.fillStyle = rgba(C.signal, 0.45 * routeAlpha);
    for (const r of routes) {
      const [x, y] = r.pts[r.pts.length - 1];
      ctx.fillRect(x - 3, y - 3, 6, 6);
    }
  }

  // pulses
  const small = isSmall();
  const maxBoard = small ? 5 : 13;
  if (pulses.filter((p) => !p.onRoute).length < maxBoard && Math.random() < dt * (small ? 2 : 5)) spawn(false);
  if (hasTarget && routes.length && Math.random() < dt * (small ? 3 : 7)) spawn(true);
  ctx.lineCap = 'round';
  pulses = pulses.filter((p) => {
    if (p.onRoute) {
      p.path = routes[p.ri];
      if (!p.path) return false;
    }
    p.t += (p.dir * p.speed * dt) / p.path.len;
    if (p.t < 0 || p.t > 1) return false;
    drawPulse(ctx, p);
    return true;
  });
}

function drawStatic() {
  const { ctx, size } = fit;
  ctx.clearRect(0, 0, size.w, size.h);
  if (board) ctx.drawImage(board.canvas, 0, 0, size.w, size.h);
  // a few frozen pulses so the static frame still reads as a live board
  const rand = rng(3);
  for (let i = 0; i < Math.min(8, traces.length); i++) {
    const path = traces[Math.floor(rand() * traces.length)];
    drawPulse(ctx, { path, t: 0.2 + rand() * 0.6, dir: 1, onRoute: false });
  }
}

export function start(canvas, opts = {}) {
  stop();
  getTarget = opts.getTarget || (() => null);
  pulses = [];
  routes = [];
  routeKey = '';
  routeAlpha = 0;
  fit = fitCanvas(canvas, (w, h) => {
    buildBoard(w, h);
    routeKey = '';
    if (reducedMotion) drawStatic();
  });
  if (reducedMotion) return;
  frameFn = (dt) => draw(dt);
  ticker.set(frameFn);
}

export function stop() {
  if (frameFn) ticker.clear(frameFn);
  frameFn = null;
  fit?.dispose();
  fit = null;
}
