// Toolkit background: an oscilloscope. Three faint live channels (a sine, a noisy
// IMU-like signal and a PWM square wave) roll across a graticule grid.
import { PALETTE as C, rgba, fitCanvas, layer, ticker, reducedMotion, isSmall } from './common.js';

let fit = null;
let frameFn = null;
let grid = null;
let offset = 0;

// smooth 1D value noise, deterministic in s
const hash = (i) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
function noise(s) {
  const i = Math.floor(s);
  const f = s - i;
  const u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u - 0.5;
}

function buildGrid(w, h) {
  grid = layer(w, h);
  const g = grid.ctx;
  const cols = isSmall() ? 6 : 10;
  const rows = 8;
  const cw = w / cols;
  const rh = h / rows;
  g.lineWidth = 1;
  g.strokeStyle = rgba(C.steel, 0.1);
  g.beginPath();
  for (let i = 1; i < cols; i++) {
    g.moveTo(Math.round(i * cw) + 0.5, 0);
    g.lineTo(Math.round(i * cw) + 0.5, h);
  }
  for (let j = 1; j < rows; j++) {
    g.moveTo(0, Math.round(j * rh) + 0.5);
    g.lineTo(w, Math.round(j * rh) + 0.5);
  }
  g.stroke();
  // centre axes with minor ticks, like a real graticule
  const cx = Math.round(w / 2) + 0.5;
  const cy = Math.round(h / 2) + 0.5;
  g.strokeStyle = rgba(C.steel, 0.17);
  g.beginPath();
  g.moveTo(cx, 0);
  g.lineTo(cx, h);
  g.moveTo(0, cy);
  g.lineTo(w, cy);
  for (let x = 0; x < w; x += cw / 5) {
    g.moveTo(Math.round(x) + 0.5, cy - 4);
    g.lineTo(Math.round(x) + 0.5, cy + 4);
  }
  for (let y = 0; y < h; y += rh / 5) {
    g.moveTo(cx - 4, Math.round(y) + 0.5);
    g.lineTo(cx + 4, Math.round(y) + 0.5);
  }
  g.stroke();
}

// A channel as a list of points across the screen, at scroll position `off`
function sine(w, cy, amp, off, stepPx) {
  const pts = [];
  for (let x = 0; x <= w + stepPx; x += stepPx) pts.push([x, cy - amp * Math.sin(((x + off) / 260) * Math.PI * 2)]);
  return pts;
}
function imu(w, cy, amp, off, stepPx) {
  const pts = [];
  for (let x = 0; x <= w + stepPx; x += stepPx) {
    const s = x + off;
    // drift + vibration + sensor noise + an occasional bump (a tap on the board)
    const m = ((s % 1100) + 1100) % 1100;
    const bump = Math.exp(-((m - 550) ** 2) / (2 * 22 ** 2)) * Math.sin(m / 6) * 1.4;
    const v = noise(s / 55) * 1.1 + noise(s / 11) * 0.45 + (hash(Math.floor(s / 3)) - 0.5) * 0.28 + bump;
    pts.push([x, cy - amp * v]);
  }
  return pts;
}
function pwm(w, cy, amp, off) {
  const P = 96; // period in px
  const pts = [];
  const k0 = Math.floor(off / P) - 1;
  const k1 = Math.ceil((off + w) / P) + 1;
  const hi = cy - amp * 0.8;
  const lo = cy + amp * 0.8;
  for (let k = k0; k <= k1; k++) {
    const duty = 0.5 + 0.36 * Math.sin(k * 0.21); // duty cycle drifts, like a servo command
    const x0 = k * P - off;
    const x1 = x0 + duty * P;
    pts.push([x0, lo], [x0, hi], [x1, hi], [x1, lo]);
  }
  return pts;
}

function strokeTrace(ctx, pts, color, alpha) {
  const path = () => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  };
  // phosphor glow, then the beam
  ctx.strokeStyle = rgba(color, alpha * 0.22);
  ctx.lineWidth = 5;
  path();
  ctx.stroke();
  ctx.strokeStyle = rgba(color, alpha);
  ctx.lineWidth = 1.4;
  path();
  ctx.stroke();
}

function render() {
  const { ctx, size } = fit;
  const { w, h } = size;
  ctx.clearRect(0, 0, w, h);
  if (grid) ctx.drawImage(grid.canvas, 0, 0, w, h);
  const small = isSmall();
  const stepPx = small ? 4 : 3;
  const amp = Math.min(h * 0.075, small ? 34 : 56);
  const ys = [h * 0.27, h * 0.52, h * 0.77];
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // kept faint: these run behind the toolkit lists (fainter still on phones,
  // where the single-column lists cross the traces more often)
  const k = small ? 0.7 : 1;
  const channels = [
    ['CH1', sine(w, ys[0], amp, offset, stepPx), C.signal, 0.26 * k],
    ['CH2', imu(w, ys[1], amp, offset * 1.3, stepPx), C.ink, 0.13 * k],
    ['CH3', pwm(w, ys[2], amp * 0.8, offset * 0.9), C.safety, 0.5 * k],
  ];
  ctx.font = '500 11px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textBaseline = 'bottom';
  for (const [, pts, color, alpha] of channels) strokeTrace(ctx, pts, color, alpha);
  // channel tags sit in the page margin, left of the content; skipped on phones
  const lx = small ? 12 : Math.max(16, w * 0.012);
  ctx.fillStyle = rgba(C.steel, 0.55);
  if (small) return;
  channels.forEach(([label], i) => ctx.fillText(label, lx, ys[i] - amp - 8));
  ctx.fillText('20 ms/div   roll', lx, h - 14); // bottom left: the key hints sit bottom right
}

export function start(canvas) {
  stop();
  fit = fitCanvas(canvas, (w, h) => {
    buildGrid(w, h);
    if (reducedMotion) render();
  });
  if (reducedMotion) return;
  frameFn = (dt) => {
    offset += dt * 75;
    render();
  };
  ticker.set(frameFn);
}

export function stop() {
  if (frameFn) ticker.clear(frameFn);
  frameFn = null;
  fit?.dispose();
  fit = null;
}
