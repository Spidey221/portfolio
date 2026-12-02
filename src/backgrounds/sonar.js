// Contact background: an ultrasonic sensor. Sonar bursts ping out from the bottom
// centre; when a wavefront reaches the email address it echoes back off it.
import { PALETTE as C, rgba, fitCanvas, ticker, reducedMotion, isSmall } from './common.js';

const PERIOD = 1.9; // seconds between pings
const ARC0 = Math.PI + 0.32; // the sensor's beam: an upward cone
const ARC1 = Math.PI * 2 - 0.32;

let fit = null;
let frameFn = null;
let getEcho = () => null;
let pings = []; // { r }
let echoes = []; // { x, y, r, max }
let flash = 0; // brackets around the email after an echo
let reading = null; // last measured range
let sincePing = PERIOD;

const origin = (w, h) => [w / 2, h + 4];

// nearest point of a rect to (x, y)
function nearest(rect, x, y) {
  return [Math.max(rect.left, Math.min(x, rect.right)), Math.max(rect.top, Math.min(y, rect.bottom))];
}

function drawSensor(ctx, w, h) {
  const cx = w / 2;
  const s = isSmall() ? 0.8 : 1;
  ctx.fillStyle = rgba(C.steel, 0.16);
  ctx.strokeStyle = rgba(C.steel, 0.4);
  ctx.lineWidth = 1.2;
  // board and the two transducers (a HC-SR04 peeking up from the bottom edge)
  ctx.beginPath();
  ctx.rect(cx - 46 * s, h - 22 * s, 92 * s, 30 * s);
  ctx.fill();
  ctx.stroke();
  for (const dx of [-24, 24]) {
    ctx.beginPath();
    ctx.arc(cx + dx * s, h - 2 * s, 15 * s, Math.PI, 0);
    ctx.fillStyle = C.paper;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + dx * s, h - 2 * s, 8 * s, Math.PI, 0);
    ctx.strokeStyle = rgba(C.steel, 0.28);
    ctx.stroke();
    ctx.strokeStyle = rgba(C.steel, 0.4);
  }
  ctx.font = '500 11px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillStyle = rgba(C.steel, 0.75);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText(reading == null ? 'HC-SR04  --- m' : `HC-SR04  ${reading.toFixed(2)} m`, cx - 56 * s, h - 8);
  ctx.textAlign = 'left';
}

function drawBrackets(ctx, r, a) {
  const pad = 10;
  const l = r.left - pad;
  const t = r.top - pad;
  const rr = r.right + pad;
  const b = r.bottom + pad;
  const k = 14;
  ctx.strokeStyle = rgba(C.signal, 0.5 * a);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(l, t + k); ctx.lineTo(l, t); ctx.lineTo(l + k, t);
  ctx.moveTo(rr - k, t); ctx.lineTo(rr, t); ctx.lineTo(rr, t + k);
  ctx.moveTo(rr, b - k); ctx.lineTo(rr, b); ctx.lineTo(rr - k, b);
  ctx.moveTo(l + k, b); ctx.lineTo(l, b); ctx.lineTo(l, b - k);
  ctx.stroke();
}

function render() {
  const { ctx, size } = fit;
  const { w, h } = size;
  ctx.clearRect(0, 0, w, h);
  const [ox, oy] = origin(w, h);
  const rmax = Math.hypot(w / 2, h) + 20;
  ctx.lineCap = 'round';

  // outgoing bursts: a bright wavefront plus two trailing cycles
  const cycles = isSmall() ? 1 : 3;
  for (const p of pings) {
    const fade = Math.pow(1 - p.r / rmax, 1.3);
    for (let c = 0; c < cycles; c++) {
      const r = p.r - c * 7;
      if (r <= 0) continue;
      ctx.strokeStyle = rgba(C.steel, 0.36 * fade * (1 - c * 0.35));
      ctx.lineWidth = c ? 1 : 1.6;
      ctx.beginPath();
      ctx.arc(ox, oy, r, ARC0, ARC1);
      ctx.stroke();
    }
  }

  // echoes: arcs travelling back down from the email
  for (const e of echoes) {
    const fade = Math.pow(1 - e.r / e.max, 1.2);
    ctx.strokeStyle = rgba(C.signal, 0.3 * fade);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r, 0.35, Math.PI - 0.35);
    ctx.stroke();
  }

  const rect = getEcho();
  if (rect && flash > 0.01) drawBrackets(ctx, rect, flash);
  drawSensor(ctx, w, h);
}

function step(dt) {
  const { w, h } = fit.size;
  const [ox, oy] = origin(w, h);
  const speed = Math.max(260, h * 0.42);
  const rmax = Math.hypot(w / 2, h) + 20;
  sincePing += dt;
  if (sincePing >= PERIOD) {
    sincePing = 0;
    pings.push({ r: 0 });
  }
  const rect = getEcho();
  const hit = rect && rect.bottom > 0 && rect.top < h ? nearest(rect, ox, oy) : null;
  const dHit = hit ? Math.hypot(hit[0] - ox, hit[1] - oy) : Infinity;
  pings = pings.filter((p) => {
    const before = p.r;
    p.r += speed * dt;
    if (before < dHit && p.r >= dHit) {
      echoes.push({ x: hit[0], y: hit[1], r: 0, max: Math.min(260, h * 0.4) });
      flash = 1;
      reading = (dHit / Math.max(h, 1)) * 2.4; // pretend the screen height is 2.4 m
    }
    return p.r < rmax;
  });
  echoes = echoes.filter((e) => (e.r += speed * 0.8 * dt) < e.max);
  flash = Math.max(0, flash - dt * 1.6);
  render();
}

export function start(canvas, opts = {}) {
  stop();
  getEcho = opts.getEcho || (() => null);
  pings = [];
  echoes = [];
  flash = 0;
  sincePing = PERIOD - 0.25;
  fit = fitCanvas(canvas, (w, h) => {
    if (!reducedMotion) return;
    // static frame: a few rings in flight and one echo off the email
    const rmax = Math.hypot(w / 2, h);
    pings = [0.18, 0.42, 0.66].map((f) => ({ r: f * rmax }));
    const rect = getEcho();
    if (rect) {
      const [ox, oy] = origin(w, h);
      const [x, y] = nearest(rect, ox, oy);
      echoes = [{ x, y, r: 60, max: Math.min(260, h * 0.4) }];
      reading = (Math.hypot(x - ox, y - oy) / h) * 2.4;
      flash = 0.6;
    }
    render();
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
