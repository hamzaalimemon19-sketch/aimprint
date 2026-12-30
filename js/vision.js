// Pixel measurements. Pure functions on raw RGBA arrays, so they run in Node for tests.

export const MOTION_W = 128;
export const MOTION_H = 72;
export const MARK = 96; // side of the square patch checked for hitmarkers
export const MARK_SIDE = 0.11; // and its size on screen, in screen heights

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


/**
 * The strongest X-shaped hitmarker near the crosshair: { v: 0..255, ox, oy }.
 * Four diagonal arms must stand out from what is beside them along their whole length, sit
 * evenly around one point and share a colour. That point is searched for, because recordings
 * and sights often put the crosshair a few pixels away from the middle; ox, oy say how far.
 */
const REACH = 9, HALF = 3, SIDE = 4;
export function hitmarker(rgba, n = MARK) {
  const lo = SIDE + HALF, hi = n - lo;
  const fall = new Float32Array(n * n), rise = new Float32Array(n * n); // lines running \ and /
  const lum = (i) => Math.max(rgba[i], rgba[i + 1], rgba[i + 2]), low = (i) => Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
  const line = (x, y, sy) => {
    // Thinnest contrast along the arm, in three steps, against both sides.
    let weak = 255;
    for (let u = -HALF + 1; u < HALF; u += 2) {
      const i = ((y + u * sy) * n + x + u) * 4;
      for (const o of [-SIDE + 1, SIDE - 1]) {
        const q = ((y + u * sy - o * sy) * n + x + u + o) * 4;
        // Hitmarkers are brighter or more colourful than what is behind them, never plain darker.
        const a = lum(i), b = lum(q);
        if (!(a > b + 4 || a - low(i) > b - low(q) + 25)) return 0;
        const d = Math.hypot(rgba[i] - rgba[q], rgba[i + 1] - rgba[q + 1], rgba[i + 2] - rgba[q + 2]) / 1.732;
        if (d < weak) { weak = d; if (weak < 8) return 0; }
      }
    }
    return weak;
  };
  for (let y = lo; y < hi; y++) for (let x = lo; x < hi; x++) { fall[y * n + x] = line(x, y, 1); rise[y * n + x] = line(x, y, -1); }

  // The true middle rarely falls on a whole pixel, so let each arm slip sideways by one.
  const slack = (m) => {
    const at = new Int32Array(m.length), v = new Float32Array(m.length);
    for (let i = 1; i < m.length - 1; i++) { let q = i; if (m[i - 1] > m[q]) q = i - 1; if (m[i + 1] > m[q]) q = i + 1; at[i] = q * 4; v[i] = m[q]; }
    return { at, v };
  };
  const F = slack(fall), R = slack(rise);

  const best = { v: 0, ox: 0, oy: 0 }, c = n >> 1;
  for (let oy = -REACH; oy <= REACH; oy++) for (let ox = -REACH; ox <= REACH; ox++) {
    const near = 1 - 0.012 * Math.hypot(ox, oy);
    for (let k = 5; k < c - lo - REACH; k++) {
      const y0 = (c + oy - k) * n, y1 = (c + oy + k) * n, x0 = c + ox - k, x1 = c + ox + k;
      const a = F.v[y0 + x0], b = F.v[y1 + x1], d = R.v[y0 + x1], e = R.v[y1 + x0];
      const least = Math.min(a, b, d, e);
      // One arm may be hidden by a health bar or a bright spot, but then the rest must be clear.
      const w = Math.max(least, 0.4 * Math.min(Math.max(a, b), Math.max(d, e), Math.max(Math.min(a, b), Math.min(d, e)))) * near;
      if (w <= best.v) continue;
      const arms = [[a, F.at[y0 + x0]], [b, F.at[y1 + x1]], [d, R.at[y0 + x1]], [e, R.at[y1 + x0]]].filter((q) => q[0] > least || least > 0);
      let spread = 0;
      for (let ch = 0; ch < 3; ch++) { const q = arms.map((m) => rgba[m[1] + ch]); spread = Math.max(spread, Math.max(...q) - Math.min(...q)); }
      const v = w * Math.max(0, 1 - spread / 150);
      if (v > best.v) Object.assign(best, { v, ox, oy });
    }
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
