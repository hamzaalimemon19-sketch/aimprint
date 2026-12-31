// What the player did with their feet and fingers: moving or standing still, jumps, abilities used, pieces built. Pure functions.
import { MOTION_W as W, MOTION_H as H } from './vision.js';

/* ---------- moving or standing still ---------- */
const S = 8, SPOTS = [];
for (let y = 6; y <= 60; y += 9) for (let x = 6; x <= 114; x += 12) SPOTS.push([x, y]);

/**
 * Turning on the spot slides the whole picture as one piece. Walking slides near things more than far ones.
 * This is how much the pieces disagree, in screen heights, once the turn (dx, dy) is taken out. null when it can't be told.
 */
export function parallax(a, b, dx, dy) {
  const px = Math.round(-dx * H), py = Math.round(-dy * H), off = [];
  for (const [X, Y] of SPOTS) {
    let lo = 255, hi = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const v = a[(Y + y) * W + X + x]; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi - lo < 22) continue;
    const cost = (u, v) => {
      if (Y + v < 0 || Y + v + S > H || X + u < 0 || X + u + S > W) return 1e9;
      let s = 0;
      for (let y = 0; y < S; y++) { const p = (Y + y) * W + X, q = (Y + y + v) * W + X + u; for (let x = 0; x < S; x++) { const d = a[p + x] - b[q + x]; s += d < 0 ? -d : d; } }
      return s;
    };
    let m = 1e9, U = 0, V = 0;
    for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) { const c = cost(px + u, py + v) + (Math.abs(u) + Math.abs(v)) * 6; if (c < m) { m = c; U = px + u; V = py + v; } }
    if (m > S * S * 22) continue;
    const c = cost(U, V);
    if ((px || py) && cost(0, 0) < c * 1.15) continue; // stuck to the screen: the gun, the HUD
    const fine = (l, r) => { const d = l - 2 * c + r; return l < 1e8 && r < 1e8 && d > 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * d))) : 0; };
    off.push(Math.hypot(U + fine(cost(U - 1, V), cost(U + 1, V)) + dx * H, V + fine(cost(U, V - 1), cost(U, V + 1)) + dy * H));
  }
  if (off.length < 9) return null;
  return off.sort((p, q) => p - q)[Math.floor(off.length * 0.6)] / H;
}

const MOVING = 0.13; // screen heights a second; standing still reads about 0.04, walking 0.2 and up
/** Was the player moving at this moment? true, false, or null when the picture can't say. */
export function movingAt(frames, t, reach = 0.12) {
  const v = frames.filter((f) => f.slip != null && Math.abs(f.t - t) < reach && (f.turn ?? 0) < 0.9).map((f) => f.slip).sort((a, b) => a - b);
  return v.length < 2 ? null : v[v.length >> 1] > MOVING;
}

/* ---------- jumps ---------- */
const HZ = 60, FIT = 0.85;
/**
 * In a jump the whole view goes up fast, slows, and comes down just as fast, then stops dead. Nothing a mouse does looks like that.
 * Every stretch of the clip is compared with that shape. -> [{ t, end }]
 */
export function findJumps(frames) {
  if (frames.length < 30) return [];
  const t0 = frames[0].t, n = Math.floor((frames.at(-1).t - t0) * HZ), r = new Float32Array(n), ok = new Uint8Array(n);
  for (let i = 0, k = 1; i < n; i++) {
    const t = t0 + (i + 0.5) / HZ;
    while (k < frames.length - 1 && frames[k].t < t) k++;
    const dt = frames[k].t - frames[k - 1].t;
    if (frames[k].ok && dt > 0 && dt < 0.12) { r[i] = -frames[k].dy / dt; ok[i] = 1; }
  }
  const pad = 6, all = [];
  const edge = (i) => { let e = 0; for (let j = 0; j < pad; j++) e += Math.abs(r[i + j]); return e / pad; }; // feet on the ground just before and after
  for (const D of [0.45, 0.52, 0.6, 0.68, 0.76, 0.85]) {
    const L = Math.round(D * HZ), T = L + 2 * pad;
    const shape = Array.from({ length: T }, (_, j) => (j < pad || j >= pad + L ? 0 : 1 - (2 * (j - pad + 0.5)) / L)), power = shape.reduce((s, v) => s + v * v, 0);
    for (let i = 0; i + T <= n; i++) {
      let good = 0, mean = 0, s = 0, c = 0;
      for (let j = 0; j < T; j++) { good += ok[i + j]; mean += r[i + j]; }
      if (good < T * 0.85) continue;
      mean /= T;
      for (let j = 0; j < T; j++) { const v = r[i + j] - mean; s += v * v; c += v * shape[j]; }
      const speed = c / power, fit = c / Math.sqrt(power * s + 1e-9), high = (speed * D) / 4;
      if (fit > FIT && high > 0.012 && high < 0.5 && Math.abs(mean) < speed * 0.5 && edge(i) < speed * 0.4 && edge(i + pad + L) < speed * 0.4) all.push({ t: t0 + (i + pad) / HZ, end: t0 + (i + pad + L) / HZ, fit });
    }
  }
  const keep = [];
  for (const e of all.sort((a, b) => b.fit - a.fit)) if (!keep.some((k) => e.t < k.end - 0.08 && k.t < e.end - 0.08)) keep.push(e);
  return keep.sort((a, b) => a.t - b.t).map(({ t, end }) => ({ t, end }));
}

/* ---------- Valorant abilities ---------- */
export const SLOTS_W = 280, SLOTS_H = 56;
/** Where the ability bar is: middle of the screen's width, in screen heights. */
export const SLOTS = { w: 0.4978, y: 0.894, h: 0.0996 };
const KEYS = ['C', 'Q', 'E'];
/** How much green is lit under each ability, C Q E. */
export function abilityBars(rgba) {
  return [0.182, 0.393, 0.604].map((x) => {
    const cx = Math.round(x * SLOTS_W);
    let g = 0;
    for (let y = 34; y < 50; y++) for (let k = -16; k <= 16; k++) { const q = (y * SLOTS_W + cx + k) * 4; if (rgba[q + 1] > 150 && rgba[q + 1] - rgba[q] > 60 && rgba[q + 1] - rgba[q + 2] > 15) g++; }
    return g;
  });
}
/** reads: [{ t, bars }] -> { ready, used: [{ t, key }] }. A bar that goes from lit to dark, and stays dark, is an ability used. */
export function abilitiesUsed(reads) {
  if (reads.length < 8) return null;
  const used = [];
  let ready = 0, any = false;
  KEYS.forEach((key, k) => {
    const v = reads.map((r) => r.bars[k]);
    // One charge lights the whole bar or half of it. Levels: 0, 1 or 2 halves.
    const lvl = v.map((_, i) => { const s = v.slice(Math.max(0, i - 2), i + 3).sort((a, b) => a - b)[Math.min(2, (Math.min(v.length, i + 3) - Math.max(0, i - 2)) >> 1)]; return s > 125 ? 2 : s > 45 ? 1 : 0; });
    if (lvl.some(Boolean)) any = true;
    ready += lvl[0] ? 1 : 0;
    for (let i = 1; i < lvl.length; i++) {
      if (lvl[i] > lvl[i - 1]) ready++;
      if (lvl[i] < lvl[i - 1] && lvl.slice(i, i + 5).every((q) => q <= lvl[i])) used.push({ t: reads[i].t, key });
    }
  });
  // Everything dark at one moment means the bar was hidden: a death, a menu, the end of the round.
  const real = used.filter((u) => used.filter((q) => Math.abs(q.t - u.t) < 0.4).length < 2);
  return any ? { ready: Math.max(ready, real.length), used: real.sort((a, b) => a.t - b.t) } : null;
}

/* ---------- Fortnite building ---------- */
export const MATS_W = 640, MATS_H = 440;
/** The right side of the screen, above the weapons, in screen heights from the right and top edges. */
export const MATS = { w: 0.64, y: 0.48, h: 0.44 };
/** Wood, stone and metal are three numbers side by side, evenly spaced, on one line. -> [{ x, y, v: [wood, stone, metal] }] */
export function threeInARow(nums) {
  const out = [], line = nums.filter((n) => n.h > 9 && n.h < 34).sort((a, b) => a.x - b.x), mid = (n) => n.x + n.w / 2;
  for (const a of line) for (const b of line) {
    const gap = mid(b) - mid(a);
    if (gap < a.h * 2 || gap > a.h * 6 || Math.abs(b.y - a.y) > a.h * 0.2 || Math.abs(b.h - a.h) > a.h * 0.2) continue;
    const c = line.find((n) => Math.abs(mid(n) - mid(b) - gap) < a.h * 0.3 && Math.abs(n.y - a.y) < a.h * 0.2 && Math.abs(n.h - a.h) < a.h * 0.2);
    if (c) out.push({ x: mid(b), y: a.y, v: [a.v, b.v, c.v] });
  }
  return out;
}
/** reads: [{ t, rows }] -> { pieces, times, had } or null when no materials are on screen. Every piece costs 10 of one material. */
export function piecesBuilt(reads) {
  const all = reads.flatMap((r) => r.rows.map((q) => ({ ...q, t: r.t })));
  let spot = null, most = 0;
  for (const a of all) { const n = all.filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < 9).length; if (n > most) { most = n; spot = a; } }
  if (!spot || most < Math.max(4, reads.length * 0.25)) return null;
  const seen = all.filter((b) => Math.hypot(spot.x - b.x, spot.y - b.y) < 9);
  const times = [];
  // Follow each material alone. A new value counts once it is read twice, or when the next one carries on down in tens.
  const tens = (from, to) => from > to && from - to <= 100 && (from - to) % 10 === 0;
  for (let k = 0; k < 3; k++) {
    let now = null, maybe = null;
    const take = () => { if (now !== null && tens(now, maybe.v)) for (let i = 0; i < (now - maybe.v) / 10; i++) times.push(maybe.t); now = maybe.v; };
    for (const s of seen) {
      const v = s.v[k];
      if (v === now) { maybe = null; continue; }
      if (maybe?.v === v) { take(); maybe = null; continue; }
      if (maybe && now !== null && tens(now, maybe.v) && tens(maybe.v, v)) take();
      maybe = { v, t: s.t };
    }
  }
  return { pieces: times.length, times: times.sort((a, b) => a - b), had: Math.max(...seen.map((s) => s.v[0] + s.v[1] + s.v[2])) };
}

/* ---------- putting a number on it ---------- */
const SLOW = ['cs2', 'valorant', 'r6', 'tarkov', 'counter-blox', 'pubg'];
const JUMPY = ['rivals-roblox', 'arsenal', 'hypershot', 'krunker'];
const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
const blank = (id, name, need) => ({ id, name, score: null, value: null, need });

/** The movement scores that matter in this game, in order. Those without a score are shown but not counted. */
export function movement(raw, shots, game) {
  const id = raw.game ?? game.id, frames = raw.frames, span = raw.end - raw.start, out = [];
  const jumps = raw.jumps ?? [], slow = SLOW.includes(id);
  if (id === 'valorant') {
    const a = raw.abilities, name = 'Abilities';
    out.push(!a || !a.ready ? blank('abilities', name, 'Needs the ability bar at the bottom of the screen, with something ready to use.')
      : { id: 'abilities', name, big: `${a.used.length}`, unit: ` of ${a.ready}`, score: a.used.length || span >= 20 ? clamp((100 * a.used.length) / a.ready) : null, value: a.used.length ? `Used: ${a.used.map((u) => u.key).join(', ')}` : 'None of the abilities you had ready were used', at: a.used[0]?.t });
  }
  if (id === 'fortnite') {
    const b = raw.builds, name = 'Building';
    out.push(!b ? blank('builds', name, 'Needs your wood, stone and metal on screen. Zero Build has none, so it’s left out.')
      : b.had < 10 && !b.pieces ? blank('builds', name, 'You had no materials to build with, so it’s left out.')
        : { id: 'builds', name, big: `${b.pieces}`, unit: b.pieces === 1 ? ' piece' : ' pieces', score: b.pieces || span >= 20 ? clamp((b.pieces / span) * 60 * 5) : null, value: `${Math.round((b.pieces / span) * 60)} a minute`, at: b.times[0] });
  }
  if (slow) {
    const name = 'Still when you shoot', known = shots.map((s) => ({ t: s.t, m: movingAt(frames, s.t) })).filter((s) => s.m !== null);
    const n = known.filter((s) => !s.m).length;
    out.push(known.length < 3 ? blank('still', name, 'Needs three or more shots with a clear view around you.')
      : { id: 'still', name, big: `${clamp((100 * n) / known.length)}`, unit: '/100', score: clamp((100 * n) / known.length), value: `You had stopped for ${n} of ${known.length} shots`, at: known.find((s) => s.m)?.t });
  } else {
    const name = 'On the move', at = [];
    for (let i = 0; i < frames.length; i += 4) { const t = frames[i].t; if (!shots.some((s) => Math.abs(s.t - t) < 0.7)) continue; const m = movingAt(frames, t); if (m !== null) at.push({ t, m }); }
    const v = (100 * at.filter((q) => q.m).length) / (at.length || 1);
    out.push(at.length < 8 ? blank('moving', name, 'Needs a longer fight with a clear view around you.')
      : { id: 'moving', name, big: `${clamp(v * 1.25)}`, unit: '/100', score: clamp(v * 1.25), value: 'for staying on the move in fights', at: at.find((q) => !q.m)?.t });
  }
  const rate = (jumps.length / span) * 60;
  out.push({ id: 'jumps', name: 'Jumps', big: `${jumps.length}`, score: JUMPY.includes(id) ? clamp(rate * 7) : null, value: jumps.length ? `${Math.round(rate)} a minute` : 'No clear jump was seen', at: jumps[0]?.t });
  return out;
}
