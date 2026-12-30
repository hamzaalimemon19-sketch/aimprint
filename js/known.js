// Works out which game a clip is from by the way its screen is laid out, and where that game keeps its ammo number.
// Pure functions. Positions are fractions of a 16:9 screen; other shapes keep the distance to the nearest edge or the middle.
import { HUD_PX, HUD_LOW } from './hud.js';

/** Where each game writes the bullets left in the gun: middle of the search area, its half size, and the digit height, all in screen heights but x. */
const AMMO = {
  fortnite: [{ x: 0.619, y: 0.872 }, { x: 0.468, y: 0.777, paired: true }], // the older screen always writes spare bullets beside the loaded ones
  apex: [{ x: 0.908, y: 0.905 }],
  valorant: [{ x: 0.69, y: 0.946 }],
  cs2: [{ x: 0.92, y: 0.952 }],
};
const RX = 0.09, RY = 0.04;
export const knows = (id) => id in AMMO;
/** From a 16:9 position to screen heights from the left edge, for a screen of this shape. */
const place = (x, wide) => (x < 0.25 ? x * 1.778 : x > 0.75 ? wide - (1 - x) * 1.778 : wide / 2 + (x - 0.5) * 1.778);
const within = (n, p, wide, rx = RX, ry = RY) => Math.abs(n.x + n.w / 2 - place(p.x, wide)) < rx && Math.abs(1 - HUD_LOW + n.y + n.h / 2 - p.y) < ry;

/** Fortnite's shield and health: a long blue bar with a long green one right under it. rgba is the strip along the bottom. */
export function twinBars(rgba, W, H) {
  const run = (y, is) => { // longest run of a colour in this row
    let best = 0, at = 0, s = -1, gap = 0;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (is(rgba[i], rgba[i + 1], rgba[i + 2])) { if (s < 0) s = x; gap = 0; if (x - s + 1 > best) { best = x - s + 1; at = s; } } else if (s >= 0 && ++gap > 14) s = -1; // the figures on the bar leave gaps
    }
    return [best, at];
  };
  const green = (r, g, b) => g > 110 && g - r > 40 && g - b > 60, blue = (r, g, b) => b > 130 && b - r > 60 && b - g > 25;
  const g = [], b = [];
  for (let y = 0; y < H; y += 2) { g.push(run(y, green)); b.push(run(y, blue)); }
  const long = HUD_PX * 0.09;
  for (let i = 0; i < b.length; i++) {
    if (b[i][0] < long || b[i][0] > HUD_PX * 0.6) continue;
    for (let j = i + 4; j < Math.min(g.length, i + 26); j++) if (g[j][0] > long && g[j][0] < HUD_PX * 0.6 && Math.abs(g[j][1] - b[i][1]) < HUD_PX * 0.02) return true;
  }
  return false;
}

/** looks: [{ nums, bars }] from the bottom strip. wide: screen width in heights. -> { id, sure } or null */
export function guessGame(looks, wide) {
  const share = (test) => looks.filter(test).length / (looks.length || 1);
  const has = (l, p, rx, ry, ok = () => true) => l.nums.some((n) => within(n, p, wide, rx, ry) && ok(n));
  const scores = {
    // No other game has those two bars, so a few looks are enough. They go away once you are out.
    fortnite: Math.max(share((l) => l.bars) * 1.3, looks.filter((l) => l.bars).length >= 3 ? 0.35 : 0),
    // Health and ammo mirror each other either side of the middle, on one line.
    valorant: share((l) => has(l, { x: 0.32, y: 0.946 }, 0.05, 0.03, (n) => n.v <= 150) && has(l, AMMO.valorant[0], 0.05, 0.03)) * 1.2,
    // Ammo with the spare rounds right below it.
    apex: share((l) => l.nums.some((n) => within(n, AMMO.apex[0], wide, 0.05, 0.03) && l.nums.some((m) => m !== n && Math.abs(m.x + m.w - n.x - n.w) < 0.04 && m.y > n.y + n.h * 0.8 && m.y < n.y + n.h * 2.2))) * 1.2,
    // Health far left, ammo far right, on the very same line.
    cs2: share((l) => l.nums.some((a) => within(a, AMMO.cs2[0], wide, 0.09, 0.03) && l.nums.some((q) => q.x < 0.36 && q.v <= 100 && Math.abs(q.y + q.h - a.y - a.h) < 0.012 && Math.abs(q.h - a.h) < a.h * 0.35))),
  };
  const [id, sure] = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return sure >= 0.3 ? { id, sure: Math.min(1, sure), scores } : null;
}

/** The ammo spot of a known game: the number that shows up most in its place. Returned like findCounters(). */
export function knownCounter(id, looks, wide, patch) {
  let best = null;
  for (const p of AMMO[id] ?? []) {
    const all = looks.flatMap((l, i) => l.nums.filter((n) => within(n, p, wide) && n.h > 0.014).map((n) => ({ ...n, i, t: l.t,
      gun: l.nums.some((m) => m.x > n.x + n.w && m.x - n.x - n.w < n.h * 3 && Math.abs(m.y + m.h / 2 - n.y - n.h / 2) < n.h * 0.4 && m.h > n.h * 0.4),
      // The spare bullets sit to the right of the loaded ones, on the same line.
      spare: l.nums.some((m) => m !== n && m.x + m.w < n.x && n.x - m.x - m.w < n.h * 3 && Math.abs(m.y + m.h - n.y - n.h) < n.h * 0.3 && m.h > n.h * 0.7) })));
    for (const a of all) {
      const like = all.filter((n) => Math.abs(n.h - a.h) < a.h * 0.2 && Math.abs(n.y + n.h - a.y - a.h) < a.h * 0.25 && Math.abs(n.x + n.w / 2 - a.x - a.w / 2) < a.h * 1.1);
      const score = new Set(like.map((n) => n.i)).size * a.h * (like.filter((n) => n.spare).length > like.length * 0.2 ? 0.1 : 1) * (like.some((n) => n.gun) ? 1.5 : 1) * (new Set(like.map((n) => n.v)).size > 1 ? 1.6 : 1); // the bullets in the gun are written bigger than the spare ones
      if (!best || score > best.score) best = { score, like, paired: p.paired, seen: new Set(like.map((n) => n.i)).size, x0: Math.min(...like.map((n) => n.x)), x1: Math.max(...like.map((n) => n.x + n.w)), base: a.y + a.h, h: a.h };
    }
  }
  // In Fortnite, grenades and potions show how many are left in the same spot, but never any spare ones.
  return best && { ...patch(best), known: true, seen: best.seen, items: best.paired ? best.like.map(({ t, gun }) => ({ t, gun })) : null };
}

/** What the known spot says about the clip. Unlike a guessed counter, it is believed even if no shot was fired. */
export function readKnown(place, got) {
  if (got.seen < 0.03 || got.sure < 0.75) return null;
  const gun = (t) => { const near = [...place.items].sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t)).slice(0, 3); return near.some((l) => l.gun); };
  return { ...got, shots: place.items ? got.shots.filter((s) => gun(s.t)) : got.shots, known: true, matched: 1 };
}
