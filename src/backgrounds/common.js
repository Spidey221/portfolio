// Shared helpers for the section backgrounds.

export const PALETTE = {
  paper: '#e3e5e1',
  ink: '#1c2124',
  steel: '#7e878c',
  signal: '#2d5be3',
  safety: '#f2b705',
};

export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isSmall = () => innerWidth < 640;

// rgba() from a #rrggbb colour and an alpha
export function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// One requestAnimationFrame loop for every background. Only one draw function is
// registered at a time (the active section's), so only that background is drawn.
let current = null;
let rafId = 0;
let last = 0;
function tick(now) {
  if (!current) return;
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  current(dt, now / 1000);
  rafId = requestAnimationFrame(tick);
}
export const ticker = {
  set(fn) {
    current = fn;
    cancelAnimationFrame(rafId);
    last = performance.now();
    rafId = requestAnimationFrame(tick);
  },
  clear(fn) {
    if (current !== fn) return;
    current = null;
    cancelAnimationFrame(rafId);
  },
};

// Size a canvas to its CSS box at devicePixelRatio (capped at 2) and keep it sized.
// onResize(w, h) gets CSS pixel sizes; draw with the returned ctx in CSS pixels.
export function fitCanvas(canvas, onResize) {
  const ctx = canvas.getContext('2d');
  const size = { w: 0, h: 0, dpr: 1 };
  const apply = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (w === size.w && h === size.h && dpr === size.dpr) return;
    Object.assign(size, { w, h, dpr });
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    onResize(w, h);
  };
  const ro = new ResizeObserver(apply);
  ro.observe(canvas);
  // first sizing pass in a microtask: after the caller has stored the returned object,
  // but still before the next animation frame
  let alive = true;
  queueMicrotask(() => alive && apply());
  return {
    ctx,
    size,
    dispose: () => {
      alive = false;
      ro.disconnect();
    },
  };
}

// Deterministic pseudo-random numbers, so a layout is stable for a given seed
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

// Offscreen canvas at the same device pixel ratio, for static layers
export function layer(w, h) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { canvas: c, ctx };
}
