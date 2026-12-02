// About background: a LiDAR / SLAM scan. A robot drifts around a room while a
// rotating scan line casts rays at the walls; every hit becomes a point in a
// point-cloud map that slowly fades, like a robot mapping its surroundings.
import { PALETTE as C, rgba, fitCanvas, ticker, reducedMotion, isSmall } from './common.js';

// Room in normalised coordinates (0..1 on both axes, stretched to the screen)
const ROOM = (() => {
  const segs = [];
  const poly = (pts, closed = true) => {
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) segs.push([pts[i], pts[(i + 1) % pts.length]]);
  };
  const box = (x0, y0, x1, y1) => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  // outer walls (an L-shaped room)
  poly([[0.012, 0.07], [0.58, 0.07], [0.58, 0.3], [0.985, 0.3], [0.985, 0.95], [0.012, 0.95]]);
  // partial walls
  poly([[0.42, 0.95], [0.42, 0.78]], false);
  poly([[0.58, 0.3], [0.58, 0.45]], false);
  // furniture, kept low in the room so its edges don't run through the text columns
  box(0.12, 0.8, 0.24, 0.9); // table
  box(0.75, 0.72, 0.88, 0.84); // cabinet
  // pillar (octagon)
  const pc = [0.72, 0.665];
  poly([...Array(8)].map((_, i) => [pc[0] + Math.cos((i / 8) * Math.PI * 2) * 0.022, pc[1] + Math.sin((i / 8) * Math.PI * 2) * 0.03]));
  return segs;
})();

// The robot's loop through free space (closed Catmull-Rom spline)
const PATH = [[0.22, 0.58], [0.36, 0.22], [0.5, 0.5], [0.8, 0.62], [0.62, 0.84], [0.32, 0.7]];
function pathAt(u) {
  const n = PATH.length;
  const i = Math.floor(u) % n;
  const t = u - Math.floor(u);
  const p = (k) => PATH[(i + k + n) % n];
  const [p0, p1, p2, p3] = [p(-1), p(0), p(1), p(2)];
  const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])];
}

const FADE = 9; // seconds a point stays visible
let fit = null;
let frameFn = null;
let px; // point buffer: x, y (normalised), birth time
let cap = 0;
let head = 0;
let count = 0;
let angle = 0;
let pathU = 0;
let clock = 0;
let segsPx = [];
let map = { mx: 0, my: 0, sw: 1, sh: 1 };
const trail = [];

function layout(w, h) {
  const mx = w < 640 ? 10 : Math.max(24, w * 0.04);
  const my = Math.max(64, h * 0.06);
  map = { mx, my, sw: w - 2 * mx, sh: h - 2 * my };
  segsPx = ROOM.map(([a, b]) => [toPx(a), toPx(b)]);
}
const toPx = ([u, v]) => [map.mx + u * map.sw, map.my + v * map.sh];
const toNorm = (x, y) => [(x - map.mx) / map.sw, (y - map.my) / map.sh];

// nearest wall hit along a ray from (ox, oy) at angle a, in px
function cast(ox, oy, a) {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  let best = Infinity;
  for (const [[x1, y1], [x2, y2]] of segsPx) {
    const ex = x2 - x1;
    const ey = y2 - y1;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((x1 - ox) * ey - (y1 - oy) * ex) / den;
    const s = ((x1 - ox) * dy - (y1 - oy) * dx) / den;
    if (t > 0 && s >= 0 && s <= 1 && t < best) best = t;
  }
  return best;
}

function addPoint(x, y, t) {
  const [u, v] = toNorm(x, y);
  const i = head * 3;
  px[i] = u;
  px[i + 1] = v;
  px[i + 2] = t;
  head = (head + 1) % cap;
  count = Math.min(cap, count + 1);
}

function scan(ox, oy, a0, a1, step, t) {
  for (let a = a0; a < a1; a += step) {
    const d = cast(ox, oy, a);
    if (!isFinite(d)) continue;
    const n = (Math.random() - 0.5) * 2.2; // range noise
    addPoint(ox + Math.cos(a) * (d + n), oy + Math.sin(a) * (d + n), t);
  }
}

function render(robot, heading, scanAngle) {
  const { ctx, size } = fit;
  const { w, h } = size;
  ctx.clearRect(0, 0, w, h);
  const [ox, oy] = robot;

  // range rings around the robot
  ctx.lineWidth = 1;
  ctx.strokeStyle = rgba(C.steel, 0.09);
  for (let r = 1; r <= 3; r++) {
    ctx.beginPath();
    ctx.arc(ox, oy, r * Math.min(w, h) * 0.16, 0, Math.PI * 2);
    ctx.stroke();
  }

  // robot's path so far
  if (trail.length > 1) {
    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = rgba(C.steel, 0.22);
    ctx.beginPath();
    trail.forEach(([u, v], i) => {
      const [x, y] = toPx([u, v]);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // point cloud, bucketed by age so each alpha is one fillStyle
  const buckets = 6;
  const dot = w < 640 ? 1.7 : 1.9;
  for (let b = 0; b < buckets; b++) {
    const a = 0.3 * (1 - b / buckets);
    ctx.fillStyle = rgba(C.ink, a);
    for (let k = 0; k < count; k++) {
      const i = k * 3;
      const age = clock - px[i + 2];
      if (age > FADE || Math.min(buckets - 1, Math.floor((age / FADE) * buckets)) !== b) continue;
      ctx.fillRect(map.mx + px[i] * map.sw - dot / 2, map.my + px[i + 1] * map.sh - dot / 2, dot, dot);
    }
  }

  // sweep: a fading wedge behind the scan line
  const reach = Math.hypot(w, h);
  for (let s = 0; s < 8; s++) {
    ctx.fillStyle = rgba(C.signal, 0.022 * (1 - s / 8));
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, reach, scanAngle - (s + 1) * 0.07, scanAngle - s * 0.07);
    ctx.closePath();
    ctx.fill();
  }
  // scan line to the current hit
  const d = cast(ox, oy, scanAngle);
  const hx = ox + Math.cos(scanAngle) * (isFinite(d) ? d : reach);
  const hy = oy + Math.sin(scanAngle) * (isFinite(d) ? d : reach);
  ctx.strokeStyle = rgba(C.signal, 0.32);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.fillStyle = rgba(C.signal, 0.8);
  ctx.beginPath();
  ctx.arc(hx, hy, 2.4, 0, Math.PI * 2);
  ctx.fill();

  // the robot: outline only, so it never covers the text it drives under
  ctx.strokeStyle = rgba(C.ink, 0.4);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(ox, oy, 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ox + Math.cos(heading) * 13, oy + Math.sin(heading) * 13);
  ctx.stroke();
  ctx.fillStyle = C.safety;
  ctx.beginPath();
  ctx.arc(ox, oy, 3, 0, Math.PI * 2);
  ctx.fill();
}

function pose() {
  const p = pathAt(pathU);
  const q = pathAt(pathU + 0.01);
  const [x, y] = toPx(p);
  const [x2, y2] = toPx(q);
  return { robot: [x, y], heading: Math.atan2(y2 - y, x2 - x), norm: p };
}

function step(dt) {
  clock += dt;
  pathU = (pathU + dt * 0.045) % PATH.length;
  const { robot, heading, norm } = pose();
  const res = isSmall() ? 0.012 : 0.006;
  const a0 = angle;
  angle += dt * 1.5;
  scan(robot[0], robot[1], a0, angle, res, clock);
  if (angle > Math.PI * 2) angle -= Math.PI * 2;
  if (!trail.length || Math.hypot(trail[trail.length - 1][0] - norm[0], trail[trail.length - 1][1] - norm[1]) > 0.006) {
    trail.push(norm);
    if (trail.length > 160) trail.shift();
  }
  render(robot, heading, angle);
}

export function start(canvas) {
  stop();
  cap = isSmall() ? 2200 : 4200;
  px = new Float32Array(cap * 3);
  head = count = 0;
  trail.length = 0;
  fit = fitCanvas(canvas, (w, h) => {
    layout(w, h);
    if (reducedMotion) {
      // one full static scan from the robot's starting pose
      head = count = 0;
      clock = 0;
      const { robot, heading } = pose();
      scan(robot[0], robot[1], 0, Math.PI * 2, 0.006, 0);
      render(robot, heading, -0.6);
    }
  });
  if (reducedMotion) return;
  frameFn = (dt) => step(dt);
  ticker.set(frameFn);
}

export function stop() {
  if (frameFn) ticker.clear(frameFn);
  frameFn = null;
  fit?.dispose();
  fit = null;
}
