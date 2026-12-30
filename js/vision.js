// Pixel measurements. Pure functions on raw RGBA arrays, so they run in Node for tests.

export const MOTION_W = 128;
export const MOTION_H = 72;
export const MARK = 72; // side of the square patch checked for hitmarkers

export function toGray(rgba, out = new Uint8Array(rgba.length / 4)) {
  for (let i = 0, k = 0; i < out.length; i++, k += 4) out[i] = (rgba[k] * 77 + rgba[k + 1] * 150 + rgba[k + 2] * 29) >> 8;
  return out;
}

function half(g, w, h) {
  const W = w >> 1, H = h >> 1, o = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * 2 * w + x * 2;
    o[y * W + x] = (g[i] + g[i + 1] + g[i + w] + g[i + w + 1]) >> 2;
  }
  return o;
}

// Mean absolute difference when the view has turned by (dx, dy). Skips the HUD edges and
// the lower part of the screen, where the player's own gun sits still.
function mad(a, b, w, h, dx, dy) {
  const x0 = Math.max(w * 0.08, w * 0.08 - dx) | 0, x1 = Math.min(w * 0.92, w * 0.92 - dx) | 0;
  const y0 = Math.max(h * 0.1, h * 0.1 - dy) | 0, y1 = Math.min(h * 0.6, h * 0.6 - dy) | 0;
  let s = 0;
  for (let y = y0; y < y1; y++) {
    const p = y * w, q = (y + dy) * w + dx;
    for (let x = x0; x < x1; x++) { const d = a[p + x] - b[q + x]; s += d < 0 ? -d : d; }
  }
  return s / Math.max(1, (x1 - x0) * (y1 - y0));
}

const sub = (l, c, r) => { const d = l - 2 * c + r; return d > 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * d))) : 0; };

/**
 * How far the aim moved between two frames, in screen heights (right and down positive).
 * `ok` is false on hard cuts, flashes, or views too flat to follow.
 */
export function aimMotion(prev, cur) {
  const w = MOTION_W, h = MOTION_H, a = half(prev, w, h), b = half(cur, w, h);
  let best = 1e9, bx = 0, by = 0, sum = 0, n = 0;
  for (let dy = -9; dy <= 9; dy++) for (let dx = -16; dx <= 16; dx++) {
    const v = mad(a, b, w >> 1, h >> 1, dx, dy) + (Math.abs(dx) + Math.abs(dy)) * 0.02;
    sum += v; n++;
    if (v < best) { best = v; bx = dx; by = dy; }
  }
  const mean = sum / n;
  let fx = bx * 2, fy = by * 2, f = 1e9;
  for (let dy = by * 2 - 2; dy <= by * 2 + 2; dy++) for (let dx = bx * 2 - 2; dx <= bx * 2 + 2; dx++) {
    const v = mad(prev, cur, w, h, dx, dy);
    if (v < f) { f = v; fx = dx; fy = dy; }
  }
  const sx = sub(mad(prev, cur, w, h, fx - 1, fy), f, mad(prev, cur, w, h, fx + 1, fy));
  const sy = sub(mad(prev, cur, w, h, fx, fy - 1), f, mad(prev, cur, w, h, fx, fy + 1));
  // The picture sliding left means the aim went right.
  return { dx: -(fx + sx) / h, dy: -(fy + sy) / h, ok: best < 26 && best < mean * 0.8, cut: best > 34 };
}

const ARMS = [45, 135, 225, 315].map((d) => (d * Math.PI) / 180);

/**
 * Strength of an X-shaped hitmarker around the crosshair, 0..255.
 * Four diagonal arms must all stand out from what is beside them and share one colour.
 */
export function hitmarker(rgba, n = MARK) {
  const c = (n - 1) / 2;
  const at = (r, ang, o) => {
    const x = Math.round(c + r * Math.cos(ang)), y = Math.round(c + r * Math.sin(ang)), i = (y * n + x) * 4;
    o[0] += rgba[i]; o[1] += rgba[i + 1]; o[2] += rgba[i + 2];
  };
  const R0 = 9, R1 = Math.floor(c) - 1, L = 5;
  let best = 0;
  for (let r0 = R0; r0 + L <= R1; r0 += 2) {
    let weakest = 1e9;
    const cols = [];
    for (const ang of ARMS) {
      const arm = [0, 0, 0], side1 = [0, 0, 0], side2 = [0, 0, 0];
      for (let r = r0; r < r0 + L; r++) {
        at(r, ang, arm);
        // Far enough to clear the arm, never far enough to touch a plus-shaped crosshair.
        const off = Math.max(0.22, 4 / r);
        at(r, ang - off, side1);
        at(r, ang + off, side2);
      }
      for (const v of [arm, side1, side2]) for (let k = 0; k < 3; k++) v[k] /= L;
      const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / 1.732;
      weakest = Math.min(weakest, d(arm, side1), d(arm, side2));
      cols.push(arm);
    }
    if (weakest <= best) continue;
    let spread = 0;
    for (let k = 0; k < 3; k++) { const v = cols.map((q) => q[k]); spread = Math.max(spread, Math.max(...v) - Math.min(...v)); }
    best = Math.max(best, weakest * Math.max(0, 1 - spread / 130));
  }
  return best;
}

/** Bright-digit mask of the ammo counter. */
export function digitMask(rgba) {
  const g = toGray(rgba);
  let hi = 0;
  for (const v of g) if (v > hi) hi = v;
  const cut = Math.max(150, hi * 0.82), m = new Uint8Array(g.length);
  let on = 0;
  for (let i = 0; i < g.length; i++) if (g[i] >= cut) { m[i] = 1; on++; }
  m.fill_ = on / g.length;
  return m;
}

/** Share of digit pixels that differ between two masks, 0 (same) to 1. */
export function maskChange(a, b) {
  let and = 0, or = 0;
  for (let i = 0; i < a.length; i++) { and += a[i] & b[i]; or += a[i] | b[i]; }
  return or ? 1 - and / or : 0;
}
