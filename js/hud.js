// Reads what the game itself writes on screen: the ammo counter and the kill feed. Pure functions.
import { strokes, digit } from './numbers.js';

export const HUD_H = 300;               // the strip along the bottom of the screen that is searched, in pixels
export const HUD_PX = 1000;             // its pixels per screen height
export const HUD_LOW = 0.3;             // share of the screen height it covers, from the bottom
export const AMMO_W = 180, AMMO_H = 72; // the small patch around the counter once it is found

const alike = (a, b) => Math.hypot(b.rgb[0] - a.rgb[0], b.rgb[1] - a.rgb[1], b.rgb[2] - a.rgb[2]) < 80;
const beside = (a, b) => { const gap = b.x - a.x - a.w; return gap > -a.h * 0.25 && gap < a.h * 0.45 && Math.abs(b.y + b.h - a.y - a.h) < a.h * 0.16 && b.h / a.h > 0.8 && b.h / a.h < 1.25 && alike(a, b); };

/** Every whole number in a piece of the screen: [{ x, y, w, h, v, s }] in pixels. Looser than damage numbers. */
export function hudNumbers(rgba, W, H) {
  const parts = strokes(rgba, W, H).map((p) => { const [d, s] = digit(p.g); return { ...p, d, s }; }).filter((p) => p.d < 10 && p.s > 0.4).sort((a, b) => a.x - b.x);
  const used = new Set(), out = [];
  for (const p of parts) {
    if (used.has(p)) continue;
    const row = [p];
    used.add(p);
    for (;;) { const q = parts.find((c) => !used.has(c) && c.x > row.at(-1).x && beside(row.at(-1), c)); if (!q) break; used.add(q); row.push(q); }
    if (row.length > 3 || (row.length > 1 && row[0].d === 0)) continue;
    const last = row.at(-1), y = Math.min(...row.map((q) => q.y));
    out.push({ x: p.x, y, w: last.x + last.w - p.x, h: Math.max(...row.map((q) => q.y + q.h)) - y, v: +row.map((q) => q.d).join(''), n: row.length, s: row.reduce((m, q) => Math.min(m, q.s), 1) });
  }
  return out;
}

/**
 * Places that might be the ammo counter, best guess first: numbers that stay put on screen and change.
 * looks: [{ t, nums: [{ x, y, w, h, v, s }] }], placed in any one unit.
 */
export function findCounters(looks, most = 4) {
  const spots = [];
  for (const [i, look] of looks.entries()) for (const n of look.nums) {
    const base = n.y + n.h;
    let k = spots.find((q) => Math.abs(q.base - base) < n.h * 0.2 && Math.abs(q.h - n.h) < n.h * 0.2 && !q.at.some((a) => a.i === i)
      && Math.min(Math.abs(q.left - n.x), Math.abs(q.right - n.x - n.w), Math.abs((q.left + q.right) / 2 - n.x - n.w / 2)) < n.h * 0.3);
    if (!k) spots.push(k = { base, h: n.h, left: n.x, right: n.x + n.w, x0: n.x, x1: n.x + n.w, at: [] });
    k.at.push({ i, t: look.t, v: n.v, s: n.s });
    k.x0 = Math.min(k.x0, n.x); k.x1 = Math.max(k.x1, n.x + n.w);
  }
  const out = [];
  for (const k of spots) {
    if (k.at.length < Math.max(2, looks.length * 0.2) || k.h < 0.015) continue;
    let down = 0, up = 0;
    for (let i = 1; i < k.at.length; i++) { const d = k.at[i].v - k.at[i - 1].v; if (d < 0) down++; else if (d > 0) up++; }
    if (!down) continue;
    out.push({ ...k, score: down - up * 0.8 + (k.at.length / looks.length) * 2 + Math.min(1, k.h * 25) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, most).map(patch);
}

/** The small patch to watch around a number: { x, y, w, h, size } in the units of its place. */
export function patch(k) {
  const h = k.h, w = Math.max(k.x1 - k.x0, h * 1.9) + h * 1.6, bw = Math.max(w, (h * 1.6 * AMMO_W) / AMMO_H), bh = (bw * AMMO_H) / AMMO_W;
  return { x: (k.x0 + k.x1) / 2 - bw / 2, y: k.base - h / 2 - bh / 2, w: bw, h: bh, size: h / bh };
}

/** A countdown loses one every second whatever the player does. */
function isClock(list) {
  const all = list.filter((r) => r.v !== null).map((r) => r.v + r.t), long = list.at(-1).t - list[0].t;
  if (long < 4 || new Set(list.map((r) => r.v)).size < 4) return false;
  let top = 0;
  for (const c of new Set(all.map((v) => Math.round(v * 4) / 4))) top = Math.max(top, all.filter((v) => Math.abs(v - c) < 0.6).length);
  return top > all.length * 0.45;
}

/**
 * Of several followed numbers, the one that drops when the gun fires. Clocks and cooldowns tick on
 * their own, so they are turned away. reads: one list per place. Returns followCount()'s answer or null.
 */
export function chooseCounter(reads, onsets, sound) {
  let best = null;
  for (const [which, list] of reads.entries()) {
    const got = followCount(list), all = got.shots.length;
    if (!all || got.sure < 0.72 || got.seen < 0.12) continue;
    if (isClock(list)) continue;
    const gaps = got.shots.slice(1).map((s, i) => s.t - got.shots[i].t);
    const heard = (s) => onsets.some((o) => o.p > 0.12 && s.t - o.t > -0.09 && s.t - o.t < 0.2);
    const shots = sound === 'ok' ? got.shots.filter(heard) : got.shots;
    if (shots.length < 2 || shots.length < all * 0.72) continue;
    // With no sound to check against, only a clearly read counter with quick runs of shots will do.
    if (sound !== 'ok' && (got.seen < 0.6 || got.sure < 0.9 || gaps.filter((g) => g < 0.7).length < gaps.length * 0.3)) continue;
    const score = shots.length * got.sure * (shots.length / all);
    if (!best || score > best.score) best = { ...got, shots, which, score, matched: shots.length / all };
  }
  return best;
}

/** The counter's number inside its small patch, or null. `size` is the height its digits should have, 0 to 1. */
export function readCounter(rgba, size, W = AMMO_W, H = AMMO_H, fixed = false) {
  let best = null, top = 0;
  for (const n of hudNumbers(rgba, W, H)) {
    const r = size ? n.h / H / size : 1; // a counter marked by hand has no known size
    if (r < 0.75 || r > 1.3) continue;
    if (fixed && Math.abs((n.x + n.w / 2) / W - 0.5) > 0.24) continue; // the spare bullets next to it
    const s = n.s * (1 - Math.abs(r - 1)) * (1 - Math.abs((n.y + n.h / 2) / H - 0.5));
    if (s > top) { top = s; best = n; }
  }
  return best ? { v: best.v, s: best.s } : null;
}

/** One digit of a longer number went unread: 3 where the screen says 30. */
const part = (v, whole) => String(whole).length > String(v).length && (String(whole).startsWith(String(v)) || String(whole).endsWith(String(v)));

/**
 * Follows the count through the clip. Single frames get misread, so the whole history is weighed at once:
 * staying put is free, one shot is cheap, and a jump (reload, new gun) must be backed by several frames.
 * reads: [{ t, v: number|null, s }] -> { shots: [{ t, n, left }], counts: [number|null], sure: 0..1 }
 */
export function followCount(reads) {
  const values = [...new Set(reads.filter((r) => r.v !== null).flatMap((r) => [r.v, r.v - 1, r.v + 1]))].filter((v) => v >= 0).sort((a, b) => a - b);
  const none = { shots: [], counts: reads.map(() => null), sure: 0, seen: 0 };
  if (!values.length) return none;
  const N = values.length, at = new Map(values.map((v, i) => [v, i]));
  const STEP = [0, 0.55, 1.1, 1.7, 2.3], JUMP = 3.4;
  let cost = new Float64Array(N);
  const back = [];
  for (const [i, r] of reads.entries()) {
    const next = new Float64Array(N), from = new Int16Array(N);
    let low = 0;
    for (let k = 1; k < N; k++) if (cost[k] < cost[low]) low = k;
    for (let k = 0; k < N; k++) {
      let c = cost[k], w = k;
      if (i) {
        for (let d = 1; d <= 4; d++) { const q = at.get(values[k] + d); if (q !== undefined && cost[q] + STEP[d] < c) { c = cost[q] + STEP[d]; w = q; } }
        if (cost[low] + JUMP < c) { c = cost[low] + JUMP; w = low; }
      }
      next[k] = c + (r.v === null ? 0.15 : r.v === values[k] ? 0 : part(r.v, values[k]) ? 0.2 : String(r.v).length === String(values[k]).length ? 0.55 + 0.45 * r.s : 0.6 + 0.3 * r.s);
      from[k] = w;
    }
    cost = next;
    back.push(from);
  }
  let k = 0;
  for (let j = 1; j < N; j++) if (cost[j] < cost[k]) k = j;
  const counts = new Array(reads.length);
  for (let i = reads.length - 1; i >= 0; i--) { counts[i] = values[k]; k = back[i][k]; }
  const shots = [];
  let right = 0, read = 0;
  for (let i = 0; i < reads.length; i++) {
    if (reads[i].v !== null) { read++; if (reads[i].v === counts[i]) right++; }
    const d = i ? counts[i - 1] - counts[i] : 0;
    // Four or more gone between two frames that were both read is a reload or a new gun.
    if (d > 3 && reads[i].t - reads[i - 1].t < 0.06 && reads[i].v !== null && reads[i - 1].v !== null) continue;
    if (d > 0 && d <= 4) for (let n = 0; n < d; n++) shots.push({ i, t: reads[i - 1].t + ((reads[i].t - reads[i - 1].t) * (n + 1)) / d, left: counts[i - 1] - n - 1 });
  }
  for (let k = shots.length - 1; k > 0; k--) {
    const a = shots[k - 1], b = shots[k];
    if (b.t - a.t > 0.06 || b.left !== a.left - 1) continue;
    // Two drops at once, while the number was only half readable: the second one came when the reading changed.
    let j = b.i;
    while (j + 1 < reads.length && reads[j + 1].v === reads[b.i].v) j++;
    if (reads[b.i].v !== b.left && reads[j + 1]?.v === b.left && reads[j + 1].t - b.t > 0.06 && reads[j + 1].t - b.t < 1.2 && counts[j + 1] === b.left) { b.i = j + 1; b.t = reads[j + 1].t; a.sure = true; continue; }
    // Or another number had been standing there for a while: the gun was reloaded or swapped, not fired twice in one frame.
    let m = k - 1;
    while (m > 0 && shots[m].t - shots[m - 1].t <= 0.06 && shots[m].left === shots[m - 1].left - 1) m--;
    let q = shots[m].i - 1;
    while (q >= 0 && reads[q].v !== shots[m].left + 1) q--;
    const other = reads.slice(q + 1, shots[m].i).filter((r) => r.v !== null);
    if (other.length >= 5 && a.t - (reads[q]?.t ?? -1) > 0.3) { a.no = b.no = true; }
  }
  // A shot is the moment the reading changed. While a number is only half readable, step back to that moment.
  for (const [k, s] of shots.entries()) {
    let j = s.i;
    while (j > 1 && reads[j].v !== null && reads[j].v === reads[j - 1].v && s.t - reads[j].t < 0.6) j--;
    if (j < s.i && reads[j].v !== null && reads[j].v !== reads[j - 1].v && counts[j] === s.left + 1 && reads[j].v !== counts[j] && reads[j].t > (shots[k - 1]?.t ?? -1) + 0.05) s.t = reads[j].t;
  }
  // The count must really have been read at the value a run of drops ends on. If it was not, this was a reload, not shots.
  const backed = (s) => { let hit = 0; for (let j = s.i; j < reads.length && counts[j] === s.left && reads[j].t - s.t < 1.5; j++) if (reads[j].v === s.left) hit++; return hit > 0; };
  for (let k = shots.length - 1, ok = true; k >= 0; k--) {
    const next = shots[k + 1];
    if (!next || next.t - shots[k].t > 0.2 || next.left !== shots[k].left - 1) ok = backed(shots[k]); else ok = ok || backed(shots[k]);
    if (shots[k].sure) ok = true;
    shots[k].ok = ok;
  }
  const kept = shots.filter((s) => s.ok && !s.no).map(({ t, left }) => ({ t, left }));
  return { shots: kept, counts, sure: read ? right / read : 0, seen: read / reads.length };
}

/* ---------- Fortnite's "ELIMINATED name" and "KNOCKED DOWN name" ---------- */
export const BANNER = { w: 0.84, up: 0.6, h: 0.22 }; // centred on the screen: width, top and height in screen heights
export const BANNER_W = 756, BANNER_H = 198;
/** Is it written there? A row of white capitals, then a name in strong yellow or red, together in the middle of the screen. */
export function bannerName(rgba, W = BANNER_W, H = BANNER_H) {
  const all = strokes(rgba, W, H), white = [], bold = [];
  for (const p of all) {
    if (p.h < H * 0.05 || p.h > H * 0.2) continue;
    const [r, g, b] = p.rgb, low = Math.min(r, g, b), high = Math.max(r, g, b);
    if (low > 165 && high - low < 45) white.push(p); else if (r > 140 && r - b > 70 && (g > r * 0.68 || g < r * 0.45)) bold.push(p);
  }
  white.sort((p, q) => p.x - q.x);
  bold.sort((p, q) => p.x - q.x);
  // The white words can be hidden by something bright behind them. A long name just right of the middle is enough then.
  const long = bold.some((a, i) => {
    if (a.h < H * 0.08 || a.x < W * 0.4 || a.x > W * 0.62) return false;
    let last = a, n = 1;
    for (const c of bold.slice(i + 1)) if (c.x > last.x && c.x - last.x - last.w < a.h * 1.6 && Math.abs(c.y + c.h / 2 - a.y - a.h / 2) < a.h * 0.4 && c.h < a.h * 1.6 && c.h > a.h * 0.5 && Math.hypot(...c.rgb.map((v, k) => v - a.rgb[k])) < 50) { last = c; n++; }
    return n >= 6 && white.some((w) => w.x < a.x && Math.abs(w.y + w.h / 2 - a.y - a.h / 2) < a.h * 0.6);
  });
  if (long) return true;
  return white.some((a) => {
    let last = a, n = 1;
    for (const c of white) if (c.x > last.x && c.x - last.x - last.w < a.h * 1.5 && Math.abs(c.y + c.h / 2 - a.y - a.h / 2) < a.h * 0.25 && Math.abs(c.h - a.h) < a.h * 0.25) { last = c; n++; }
    if (n < 7) return false;
    const name = bold.filter((c) => c.x > last.x && c.x - last.x < W * 0.4 && Math.abs(c.y + c.h / 2 - a.y - a.h / 2) < a.h * 0.8);
    if (name.length < 2) return false;
    const end = Math.max(...name.map((c) => c.x + c.w));
    return Math.abs((a.x + end) / 2 - W / 2) < W * 0.12;
  });
}
/** Moments a name first shows up. looks: [{ t, on }] */
export function newBanners(looks) {
  const out = [];
  let last = -9, n = 0, first = 0;
  for (const l of looks) {
    if (!l.on) continue;
    if (l.t - last > 1) { n = 0; first = l.t; }
    last = l.t;
    if (++n === 2) out.push({ t: first, slow: true });
  }
  return out;
}

/* ---------- kill feed ---------- */
export const FEED = { x: 0.75, y: 0.035, w: 0.75, h: 0.3 }; // distance from the right edge, then top, width, height, in screen heights
export const FEED_W = 675, FEED_H = 270;
const isRed = (r, g, b) => r > 110 && r - g > 60 && r - b > 55;

/** Valorant: a teal plate meets a red one (your side killed theirs), with a yellow edge when it was you. */
export function plates(rgba, W, H) {
  const PX = W / FEED.w, L = Math.round(PX * 0.1), Q = Math.round(PX * 0.035), rows = [];
  const teal = new Uint16Array(W + 1), red = new Uint16Array(W + 1);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      teal[x + 1] = teal[x] + (g > 95 && g - r > 22 && g - b > 6 ? 1 : 0);
      red[x + 1] = red[x] + (r > 135 && r - g > 70 && r - b > 60 ? 1 : 0);
    }
    let top = 0, at = -1;
    for (let x = L; x < W - Q; x++) { const a = (teal[x] - teal[x - L]) / L, c = (red[x + Q] - red[x]) / Q; if (a > 0.5 && c > 0.6 && a + c > top) { top = a + c; at = x; } }
    const p = rows.at(-1);
    if (at < 0) continue;
    if (p && y - p.y1 <= 3 && Math.abs(p.x - at) < PX * 0.02) { p.y1 = y; p.n++; p.x += (at - p.x) * 0.1; } else rows.push({ y0: y, y1: y, x: at, n: 1 });
  }
  const yellow = (y, x) => {
    if (y < 0 || y >= H) return -99;
    let s = 0, n = 0;
    for (let k = Math.max(0, Math.round(x - PX * 0.24)); k < x - PX * 0.03; k++) { const i = (y * W + k) * 4; s += Math.min(rgba[i], rgba[i + 1]) - rgba[i + 2]; n++; }
    return s / n;
  };
  return rows.filter((r) => r.n > PX * 0.015 && r.y1 - r.y0 < PX * 0.05).map((r) => {
    const edge = (y) => Math.max(...[-3, -2, -1, 0, 1, 2, 3].map((d) => yellow(y + d, r.x)));
    const mid = yellow(Math.round((r.y0 + r.y1) / 2), r.x);
    return { x: r.x / PX, y: r.y0 / PX, top: edge(r.y0) - mid, low: edge(r.y1) - mid };
  });
}

/** Rows of the kill feed that are framed as the player's own: [{ x, y }], top to bottom. */
export function ownRows(rgba, colour, W = FEED_W, H = FEED_H) {
  if (colour === 'yellow') return plates(rgba, W, H).filter((r) => r.top > 14 && r.low > 14);
  const is = isRed, lines = [], PX = W / FEED.w;
  for (let y = 0; y < H; y++) {
    let run = 0, start = 0, gap = 0, best = 0, bx = 0;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (is(rgba[i], rgba[i + 1], rgba[i + 2])) { if (!run) start = x; run++; gap = 0; if (x - start + 1 > best && run > (x - start + 1) * 0.8) { best = x - start + 1; bx = start; } } else if (run && ++gap > 4) { run = 0; gap = 0; }
    }
    if (best > PX * 0.1) lines.push({ y, x: bx, w: best });
  }
  // A thick coloured patch is scenery. A frame is a thin line above and a thin line below.
  const thin = [];
  for (const l of lines) { const p = thin.at(-1); if (p && l.y - p.y1 <= 1 && Math.abs(l.x - p.x) < PX * 0.02) { p.y1 = l.y; if (l.w > p.w) { p.w = l.w; p.x = l.x; } } else thin.push({ y0: l.y, y1: l.y, x: l.x, w: l.w }); }
  const edge = thin.filter((l) => l.y1 - l.y0 < PX * 0.008), out = [];
  for (let i = 0; i < edge.length; i++) for (let j = i + 1; j < edge.length; j++) {
    const a = edge[i], b = edge[j], tall = (b.y0 + b.y1 - a.y0 - a.y1) / 2 / PX;
    if (tall < 0.022 || tall > 0.055) continue;
    if (Math.max(a.x + a.w, b.x + b.w) < W * 0.92 || Math.abs(a.x - b.x) > PX * 0.03 || Math.min(a.w, b.w) < Math.max(a.w, b.w) * 0.7) continue;
    out.push({ x: Math.min(a.x, b.x) / PX, y: (a.y0 + b.y1) / 2 / PX });
    i = j; break;
  }
  return out;
}

/** Moments when a new row of the player's own joins the feed. looks: [{ t, rows }] */
export function newKills(looks) {
  // Rows slide up and flicker, but each keeps its own left edge, set by the names in it.
  const known = [], out = [];
  for (const l of looks) {
    const used = new Set();
    for (const r of l.rows) {
      const k = known.find((q) => !used.has(q) && Math.abs(q.x - r.x) < 0.014 && l.t - q.last < 3 && r.y < q.y + 0.012);
      // A row that flickers can lose its left half for a moment. It is still the row that was there.
      if (!k && known.some((q) => Math.abs(q.y - r.y) < 0.012 && l.t - q.last < 0.6 && r.x > q.x)) continue;
      if (!k) { const q = { x: r.x, y: r.y, t: l.t, last: l.t, n: 1 }; known.push(q); used.add(q); continue; }
      used.add(k); k.n++; k.last = l.t; k.y = Math.min(k.y, r.y);
      if (k.n === 3 && k.last - k.t < 1.5) out.push({ t: k.t });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
