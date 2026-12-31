// Reads the damage numbers that pop up when a shot lands. Pure functions, no text library.
// Bright strokes are cut out against whatever is around them, then a tiny trained net
// (js/digits.js) says which digit each one is, or that it is not a digit at all.
import { DIGITS } from './digits.js';

export const NUM_W = 540, NUM_H = 468, NUM_PX = 900; // picture size, and its pixels per screen height
export const NUM_UP = 0.62; // share of the picture that lies above the crosshair
export const FINE = 1.4; // a second, enlarged look for small faint numbers in blurry or low resolution clips
const GW = 12, GH = 16;

/** Bright, compact strokes: [{ x, y, w, h, g: 12x16 coverage, rgb }] */
export function strokes(rgba, W, H, over = 20) {
  const n = W * H, v = new Uint8Array(n), sum = new Uint32Array((W + 1) * (H + 1));
  for (let y = 0, i = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++, i++) {
      const k = i * 4, r = rgba[k], g = rgba[k + 1], b = rgba[k + 2];
      v[i] = (Math.max(r, g, b) * 2 + r + g) >> 2;
      row += v[i];
      sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row;
    }
  }
  const on = new Uint8Array(n), R = 17;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (v[i] < 105) continue;
    const x0 = Math.max(0, x - R), x1 = Math.min(W, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(H, y + R + 1);
    const m = (sum[y1 * (W + 1) + x1] - sum[y0 * (W + 1) + x1] - sum[y1 * (W + 1) + x0] + sum[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    if (v[i] > m + over) on[i] = 1;
  }
  const out = [], stack = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    if (on[s] !== 1) continue;
    let top = 0, count = 0, x0 = W, x1 = 0, y0 = H, y1 = 0;
    stack[top++] = s; on[s] = 2;
    const px = [];
    while (top) {
      const i = stack[--top], x = i % W, y = (i / W) | 0;
      count++;
      if (count < 4200) px.push(i);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && on[i - 1] === 1) { on[i - 1] = 2; stack[top++] = i - 1; }
      if (x < W - 1 && on[i + 1] === 1) { on[i + 1] = 2; stack[top++] = i + 1; }
      if (y > 0 && on[i - W] === 1) { on[i - W] = 2; stack[top++] = i - W; }
      if (y < H - 1 && on[i + W] === 1) { on[i + W] = 2; stack[top++] = i + W; }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (h < 9 || h > 84 || w < 3 || w > h * 1.15 || count >= 4200 || count < w * h * 0.24) continue;
    if (!x0 || !y0 || x1 === W - 1 || y1 === H - 1) continue;
    const rgb = [0, 0, 0];
    for (const i of px) { rgb[0] += rgba[i * 4]; rgb[1] += rgba[i * 4 + 1]; rgb[2] += rgba[i * 4 + 2]; }
    for (let c = 0; c < 3; c++) rgb[c] /= count;
    let dev = 0;
    for (const i of px) dev += Math.abs(rgba[i * 4] - rgb[0]) + Math.abs(rgba[i * 4 + 1] - rgb[1]) + Math.abs(rgba[i * 4 + 2] - rgb[2]);
    if (dev / count > 150) continue; // numbers are one flat colour
    // Shrink to a small fixed grid, keeping the shape's own proportions.
    const g = new Float32Array(GW * GH), k = Math.min(GW / w, GH / h), ox = (GW - w * k) / 2;
    const cell = k * k;
    for (const i of px) {
      const u = ((i % W) - x0 + 0.5) * k + ox - 0.5, t = (((i / W) | 0) - y0 + 0.5) * k - 0.5;
      const u0 = Math.floor(u), t0 = Math.floor(t), fu = u - u0, ft = t - t0;
      for (const [a, b, q] of [[u0, t0, (1 - fu) * (1 - ft)], [u0 + 1, t0, fu * (1 - ft)], [u0, t0 + 1, (1 - fu) * ft], [u0 + 1, t0 + 1, fu * ft]]) if (a >= 0 && a < GW && b >= 0 && b < GH) g[b * GW + a] += q * cell;
    }
    for (let i = 0; i < g.length; i++) g[i] = Math.min(1, g[i]);
    out.push({ x: x0, y: y0, w, h, g, rgb });
  }
  return out;
}

let net = null;
function load() {
  const raw = Uint8Array.from(atob(DIGITS.data), (c) => c.charCodeAt(0)), q = new Int8Array(raw.buffer);
  let at = 0;
  net = DIGITS.shape.map(([n, k]) => { const m = Float32Array.from(q.subarray(at, at + n), (v) => v * k); at += n; return m; });
}
/** [digit 0-9 or 10 for "not a digit", how sure 0..1] */
export function digit(g) {
  if (!net) load();
  const [A, a, B, b] = net, hid = a.length, h = new Float32Array(hid), o = new Float32Array(11);
  for (let j = 0; j < hid; j++) { let s = a[j]; for (let i = 0; i < g.length; i++) s += g[i] * A[i * hid + j]; h[j] = s > 0 ? s : 0; }
  let top = 0, sum = 0;
  for (let k = 0; k < 11; k++) { let s = b[k]; for (let j = 0; j < hid; j++) s += h[j] * B[j * 11 + k]; o[k] = s; if (s > o[top]) top = k; }
  for (let k = 0; k < 11; k++) sum += Math.exp(o[k] - o[top]);
  return [top, 1 / sum];
}

/** Whole numbers in the picture, placed in screen heights from the crosshair: [{ x, y, h, v, s }] */
export function readNumbers(rgba, W = NUM_W, H = NUM_H, over = 20) {
  const PX = (NUM_PX * W) / NUM_W;
  const parts = strokes(rgba, W, H, over).map((p) => { const [d, s] = digit(p.g); return { ...p, d, s }; }).sort((a, b) => a.x - b.x);
  const out = [], used = new Set();
  for (const p of parts) {
    if (used.has(p) || p.d > 9 || p.s < 0.6) continue;
    const row = [p];
    used.add(p);
    let spoiled = false;
    const beside = (a, b) => { const gap = b.x - a.x - a.w; return gap > -a.h * 0.25 && gap < a.h * 0.42 && Math.abs(b.y + b.h / 2 - a.y - a.h / 2) < a.h * 0.28 && b.h / a.h > 0.72 && b.h / a.h < 1.4 && Math.hypot(b.rgb[0] - a.rgb[0], b.rgb[1] - a.rgb[1], b.rgb[2] - a.rgb[2]) < 75; };
    for (;;) {
      const next = parts.find((q) => !used.has(q) && q.x > row.at(-1).x && beside(row.at(-1), q));
      if (!next) break;
      used.add(next);
      if (next.d > 9 || next.s < 0.5) spoiled = true; // letters next to it: a name or a word, not damage
      row.push(next);
    }
    if (spoiled || row.length > 3 || row[0].d === 0) continue;
    if (parts.some((q) => !row.includes(q) && q.x < p.x && beside(q, p))) continue;
    const sure = row.reduce((s, q) => s * q.s, 1) ** (1 / row.length);
    if (sure < (row.length === 1 ? 0.97 : 0.8)) continue;
    const last = row.at(-1), h = Math.max(...row.map((q) => q.h));
    out.push({ x: ((p.x + last.x + last.w) / 2 - W / 2) / PX, y: (p.y + h / 2 - H * NUM_UP) / PX, h: h / PX, v: +row.map((q) => q.d).join(''), s: sure });
  }
  return out;
}
