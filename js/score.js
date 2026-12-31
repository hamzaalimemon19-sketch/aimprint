// Turns raw measurements into shots, scores and advice. Pure functions.
import { pickShots } from './audio.js';
import { MARK, MARK_SIDE } from './vision.js';
import { movement, movingAt } from './moves.js';

const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
const pct = (n, d) => (d ? Math.round((100 * n) / d) : null);
const MARK_MIN = 11; // scenery almost never scores above 8

/** Crosshair marks that never leave the screen are part of the crosshair, not a hit. */
function markerLevels(all, spot) {
  // Only marks centred on the same spot count: a real hitmarker always appears in one place.
  const frames = all.map((f) => ({ t: f.t, x: Math.hypot((f.ox ?? 0) - spot.ox, (f.oy ?? 0) - spot.oy) <= 2.3 ? f.x : 0 }));
  return frames.map((f, i) => {
    const near = [];
    for (let k = i - 1; k >= 0 && f.t - frames[k].t < 2.5; k--) near.push(frames[k].x);
    for (let k = i + 1; k < frames.length && frames[k].t - f.t < 2.5; k++) near.push(frames[k].x);
    near.sort((a, b) => a - b);
    return f.x - (near[Math.floor(near.length * 0.3)] ?? 0);
  });
}

/** Where hitmarkers show up on screen, in patch pixels from the middle. Also where bullets really go. */
function markerSpot(frames, shots) {
  const seen = [];
  let k = 0;
  for (const f of frames) {
    while (k + 1 < shots.length && shots[k + 1].t <= f.t) k++;
    const d = shots.length ? f.t - shots[k].t : -1;
    if (f.x > MARK_MIN && d >= 0 && d < 0.3) seen.push(f);
  }
  let best = { ox: 0, oy: 0, n: 0 }, top = 0;
  for (const c of seen) {
    const near = seen.filter((f) => Math.hypot((f.ox ?? 0) - (c.ox ?? 0), (f.oy ?? 0) - (c.oy ?? 0)) <= 2.3);
    const w = near.reduce((a, f) => a + f.x, 0);
    if (w > top) { top = w; best = { ox: med(near.map((f) => f.ox ?? 0)), oy: med(near.map((f) => f.oy ?? 0)), n: near.length }; }
  }
  return best;
}

/**
 * Damage numbers that popped up: [{ t, v }]. Numbers that were already there, sit still like the
 * rest of the screen furniture, or count down like ammo are left out.
 */
export function damageNumbers(frames) {
  const plain = popups(frames, 'nums'), fine = popups(frames, 'fine');
  // The enlarged look only adds what the plain one did not see.
  return [...plain, ...fine.filter((n) => !plain.some((p) => Math.abs(p.t - n.t) < 0.3))].sort((a, b) => a.t - b.t);
}
/** The same small number, with one digit misread or lost. */
const alike = (a, b) => { const p = String(a), q = String(b); return p.length === q.length ? p.length > 1 && [...p].filter((c, i) => c !== q[i]).length === 1 : Math.abs(p.length - q.length) === 1 && (p.length > q.length ? p.includes(q) : q.includes(p)); };
function popups(frames, kind) {
  const tracks = [];
  // A number that is there on the very first look was there before.
  const fresh = (t) => frames.some((f) => f[kind] && t - f.t > 0 && t - f.t < 0.16);
  for (const f of frames) for (const n of f[kind] ?? []) {
    if (n.y < -0.27 || n.y > 0.14) continue;
    const k = tracks.findLast((q) => (q.v === n.v || (kind === 'fine' && f.t - q.end < 0.12 && alike(q.v, n.v))) && f.t - q.end < 0.35 && f.t > q.end && Math.hypot(n.x - q.x, n.y - q.y) < 0.03 + (f.t - q.end) * 0.9);
    if (k) { k.moved = Math.max(k.moved, Math.hypot(n.x - k.x0, n.y - k.y0)); Object.assign(k, { x: n.x, y: n.y, end: f.t }); k.n++; if (n.v > 9 && (k.v < 10 || n.s > k.s + 0.01)) k.v = n.v; k.s = Math.max(k.s, n.s); } else tracks.push({ v: n.v, t: f.t, end: f.t, x: n.x, y: n.y, x0: n.x, y0: n.y, h: n.h, n: 1, s: n.s, moved: 0 });
  }
  const near = (a, b, d) => Math.hypot(a.x0 - b.x, a.y0 - b.y) < d;
  return tracks.filter((k) => {
    if (k.n < (k.v < 10 ? 4 : 2) || (kind === 'fine' && (k.v < 10 || !fresh(k.t)))) return false;
    if (k.end - k.t > 0.55 && k.moved < 0.006) return false;
    // Something in the same place just before: a rising total is another hit, anything else is not.
    const was = tracks.findLast((q) => q !== k && q.n >= 2 && q.t < k.t && k.t - q.end < 0.4 && near(k, q, 0.05));
    if (was && (was.v >= k.v || String(was.v).length > String(k.v).length)) return false;
    return !tracks.some((q) => q !== k && q.n >= 2 && Math.abs(q.v - k.v) === 1 && Math.hypot(q.x0 - k.x0, q.y0 - k.y0) < 0.02 && Math.abs(q.t - k.t) < 1.5);
  }).map(({ t, v }) => ({ t, v }));
}

/** Gives each number to the shot that caused it: the latest one just before it. */
function shareOut(events, shots) {
  const got = new Map();
  for (const e of events) {
    const before = shots.map((s, i) => [e.t - s.t, i]).filter(([d]) => d > -0.05 && d < 0.8).sort((a, b) => a[0] - b[0]);
    const pick = before.find(([d], n) => n === 0 || d < 0.35 ? !got.has(before[n][1]) : false);
    if (pick) got.set(pick[1], e.v);
  }
  return got;
}

function dedupe(ts, gap) {
  const out = [];
  for (const s of ts.sort((a, b) => a.t - b.t)) if (!out.length || s.t - out.at(-1).t >= gap) out.push(s);
  return out;
}

function shotTimes(raw, threshold) {
  const sound = pickShots(raw.onsets, threshold);
  // The ammo counter went down: that is a shot, whatever the sound says. It goes down on the very frame
  // the bullet leaves, while the sound can run early or late, so the counter gives the moment and the bang only its loudness.
  if (raw.count) {
    const taken = new Set();
    const list = raw.count.shots.map((s) => {
      const bang = raw.onsets.filter((o) => !taken.has(o) && o.p > 0.12 && s.t - o.t > -0.08 && s.t - o.t < 0.16).sort((a, b) => Math.abs(s.t - 0.03 - a.t) - Math.abs(s.t - 0.03 - b.t))[0];
      if (bang) taken.add(bang);
      return { t: s.t - 0.015, l: bang?.l, p: 1 };
    });
    // Where the counter could not be read for a while (a scope, a menu), the sound still counts.
    const blind = (t) => { const f = raw.frames.filter((q) => Math.abs(q.t - t) < 0.4); return f.length > 4 && f.every((q) => q.read === false); };
    if (raw.sound === 'ok' && !raw.count.known) for (const s of sound) if (blind(s.t) && !list.some((q) => Math.abs(q.t - s.t) < 0.06)) list.push(s);
    // Each drop is its own bullet, so two that landed on one moment are set apart, never merged.
    list.sort((a, b) => a.t - b.t);
    for (let i = 1; i < list.length; i++) if (list[i].t - list[i - 1].t < 0.03) list[i].t = list[i - 1].t + 0.04;
    return { from: 'count', list };
  }
  if (raw.usedAmmo) {
    // Reloads and weapon swaps change the number too, but without a bang.
    const bang = (t) => raw.sound !== 'ok' || raw.onsets.some((o) => o.p > 0.25 && o.t - t > -0.2 && o.t - t < 0.06);
    const changes = raw.frames.filter((f) => f.ammo && bang(f.t)).map((f) => ({ t: f.t - 0.02, p: 0.9 }));
    if (changes.length) return { from: 'ammo', list: dedupe(changes, 0.045) };
  }
  if (raw.sound === 'ok') return { from: 'sound', list: sound };
  // No sound: fall back to muzzle flash.
  const f = raw.frames, list = [];
  for (let i = 2; i < f.length - 2; i++) {
    const base = Math.min(f[i - 1].flash, f[i - 2].flash), after = Math.min(f[i + 1].flash, f[i + 2].flash);
    if (f[i].flash - base > 14 + 30 * (threshold - 0.5) && f[i].flash - after > 7 && !f[i].cut) list.push({ t: f[i].t, p: 0.4 });
  }
  return { from: 'flash', list: dedupe(list, 0.07) };
}

const inBox = (b, pad = 0) => Math.abs(b.x) <= b.w / 2 + pad && Math.abs(b.y) <= b.h / 2 + pad;
/** Is the crosshair on the enemy? The space beside the head belongs to the box but not to the body. */
const inside = (b, pad = 0) => {
  if (!inBox(b, pad)) return false;
  if (!b.head) return true;
  return inBox(b.head, pad) || b.head.y + b.head.h * 0.45 < pad;
};
export const onTarget = (b) => inside(b, PAD);
const away = (b) => Math.hypot(Math.max(0, Math.abs(b.x) - b.w / 2), Math.max(0, Math.abs(b.y) - b.h / 2));
/** How far the crosshair is from the enemy, in screen heights. Zero anywhere on them: a body shot is as good as a head shot. */
const gap = (b) => {
  if (onTarget(b)) return 0;
  if (!b.head) return away(b);
  const top = b.head.y + b.head.h * 0.45, end = b.y + b.h / 2;
  return Math.min(away(b.head), away({ x: b.x, w: b.w, y: (top + end) / 2, h: Math.max(0.001, end - top) }));
};
const PAD = 0.006; // about 6 pixels at 1080p, the width of the crosshair itself
const SLOW = new Set(['cs2', 'valorant', 'r6', 'tarkov', 'counter-blox', 'pubg']); // bullets spread when you move or spray
const STRONG = 20; // a hitmarker this clear needs no second one to be believed: scenery never gets past 16

/** edits: Map of shot id -> 'hit' | 'miss' | 'gone', the player's own corrections. */
/** Was an enemy at least this clearly seen near the crosshair within a tenth of a second or so? */
const spotted = (frames, t, least) => frames.some((f) => Math.abs(f.t - t) < 0.13 && f.dets?.some((d) => d.s >= least && Math.hypot(d.x, d.y) < 0.24));

/** Several looks right around the shot, and not even a faint sign of an enemy near the crosshair. */
function nobody(frames, t) {
  const looks = frames.filter((f) => Math.abs(f.t - t) < 0.13 && f.dets && f.ok);
  return looks.length >= 3 && !looks.some((f) => f.dets.some((d) => d.s >= 0.12 && Math.abs(d.x) < d.w / 2 + 0.12 && Math.abs(d.y) < d.h / 2 + 0.12));
}

export function report(input, { game, threshold = 0.55, edits = {}, added = [] }) {
  let raw = input;
  const { from, list } = shotTimes(raw, threshold);
  let all = [...list.map((s) => ({ t: s.t, l: s.l })), ...added.map((t) => ({ t, added: true }))].sort((a, b) => a.t - b.t);

  const spot = markerSpot(raw.frames, all), levels = markerLevels(raw.frames, spot);
  // Hitmarkers give away the exact aiming point, so measure enemies from there.
  if (spot.n >= 6) { const k = MARK_SIDE / MARK; raw = { ...raw, frames: raw.frames.map((f) => (f.target ? { ...f, target: { ...f.target, x: f.target.x - spot.ox * k, y: f.target.y - spot.oy * k, head: f.target.head && { ...f.target.head, x: f.target.head.x - spot.ox * k, y: f.target.head.y - spot.oy * k } } } : f)) }; }
  const { frames } = raw;

  // Did this clip show hitmarkers at all? They must appear with shots, not at random.
  // A marker that is fading out is an old hit, so ask for a fair share of full brightness.
  const lit = levels.filter((v) => v > MARK_MIN).sort((a, b) => a - b);
  const markMin = Math.max(MARK_MIN, (lit[Math.floor(lit.length * 0.8)] ?? 0) * 0.35);
  const isUp = (i) => levels[i] > MARK_MIN;
  let ups = 0, near = 0, run = 0, longest = 0;
  for (let i = 0; i < frames.length; i++) { run = isUp(i) ? run + 1 : 0; longest = Math.max(longest, run); }
  for (let i = 1; i < frames.length; i++) if (isUp(i) && !isUp(i - 1)) { ups++; if (all.some((s) => frames[i].t - s.t > -0.06 && frames[i].t - s.t < 0.35)) near++; }
  // In a long spray almost every moment is "near a shot", so ask for clearly more than luck would give.
  const after = (t) => all.some((s) => t - s.t > -0.06 && t - s.t < 0.35), luck = frames.filter((f) => after(f.t)).length / (frames.length || 1);
  const often = (ups >= 2 || (longest >= 3 && game.marker)) && near / ups > Math.max(0.55, luck + 0.4 * (1 - luck)) && (game.marker || near >= 4) && (lit.at(-1) ?? 0) > STRONG * 0.8;
  const single = levels.some((v, i) => v >= STRONG && (game.marker || after(frames[i].t)) && (levels[i - 1] > MARK_MIN || levels[i + 1] > MARK_MIN || v > STRONG * 1.5));
  const marks = often || single, least = often ? markMin : Math.max(markMin, STRONG);

  // A clear hitmarker with no shot before it: the shot itself was missed by the counter or the sound. A hit is still a hit.
  if (game.marker && all.length) {
    let i = 1;
    while (i < frames.length - 1) {
      if (levels[i] < STRONG || levels[i - 1] >= STRONG || levels[i + 1] <= MARK_MIN) { i++; continue; }
      const t = frames[i].t;
      let j = i;
      while (j + 1 < frames.length && levels[j + 1] > MARK_MIN) j++;
      if (frames[j].t - t < 0.8 && !all.some((s) => t - s.t > -0.06 && t - s.t < 0.35)) all.push({ t: t - 0.03, found: true });
      i = j + 1;
    }
    all.sort((a, b) => a.t - b.t);
  }

  // A lone digit in Fortnite is scenery: its guns do at least 10 damage.
  const popped = damageNumbers(raw.frames).filter((n) => raw.game !== 'fortnite' || n.v >= 10);
  let damage = shareOut(popped, all);
  // A confirmed hit shows how loud the player's gun is. Far quieter sounds are not that gun.
  const loud = Math.min(...[...damage.keys()].map((i) => all[i].l ?? Infinity));
  if (Number.isFinite(loud) && from === 'sound') { all = all.filter((s, i) => s.added || damage.has(i) || !(s.l < loud - 6.5)); damage = shareOut(popped, all); }
  // A new row of your own in the kill feed: the last bullet before it landed.
  const killed = new Map();
  for (const k of raw.kills ?? []) { const n = all.findLastIndex((s) => k.t - s.t > -0.05 && k.t - s.t < (k.slow ? 1.6 : 0.75)); if (n >= 0) killed.set(n, k.t); }
  const seen = all.map((s, n) => {
    const next = all[n + 1]?.t ?? 1e9;
    let target = null, gapT = 0.13, mk = 0, before = 0, lead = 0, on = false, onT = 1, aimed = null;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i], d = f.t - s.t;
      if (f.target && Math.abs(d) < gapT) { gapT = Math.abs(d); target = f.target; }
      // Sound and picture can be a frame or two apart, so accept the shot if either side lines up.
      if (f.target && d > -0.075 && d < 0.055 && inside(f.target, PAD) && Math.abs(d) < onT) { on = true; onT = Math.abs(d); aimed = f.target; }
      if (d < 0 && d > -0.07) before = Math.max(0, levels[i]);
      // A marker that lights up right before the next bang belongs to that next shot.
      if (d >= 0 && d < Math.min(0.24, Math.max(0.05, next - s.t - 0.045))) mk = Math.max(mk, levels[i]);
      if (Math.abs(d) < 0.12 && f.ok) lead += f.dx;
    }
    const marked = marks && mk > (on && often ? least * 0.7 : least) && mk > before * 0.8;
    const dmg = damage.get(n) ?? null;
    return { ...s, target: aimed ?? target, on, lead, dmg, marked: marked || dmg !== null, kill: killed.has(n) };
  });

  // A missing hitmarker or damage number only proves a miss if this clip shows them dependably. Check that against
  // the shots where the crosshair was plainly on an enemy: most of those should have one.
  const withMark = seen.filter((s) => s.marked), onEnemy = seen.filter((s) => s.on);
  const steady = withMark.length >= 3 && (onEnemy.length >= 4 ? onEnemy.filter((s) => s.marked).length >= onEnemy.length * 0.45 : withMark.length >= seen.length * 0.15);
  const method = steady ? (damage.size >= withMark.length / 2 ? 'numbers' : 'marker') : withMark.length ? 'both' : 'aim';

  // Nobody in sight as a shot was fired: a miss, but only once the finder has shown it can see enemies in this clip.
  // It must have spotted them clearly on a good share of the shots, and on most of those with proof of a hit.
  const clear = seen.filter((s) => spotted(raw.frames, s.t, 0.3)), proven = seen.filter((s) => s.marked || s.kill);
  const keen = clear.length >= Math.max(4, seen.length * 0.3) && proven.filter((s) => spotted(raw.frames, s.t, 0.2)).length >= proven.length * 0.7;

  // Most games flash a hitmarker or a damage number on every hit. There, a crosshair on the enemy is not proof: no sign means no hit.
  // The one exception is a player who is on the enemy nearly all the time with hardly a sign of it. Then the signs are probably
  // switched off or can't be read, so the crosshair decides after all.
  const signs = !!game.marker || steady, silent = onEnemy.length >= 5 && onEnemy.length >= seen.length * 0.8 && withMark.length < onEnemy.length * 0.2;
  const sighted = proven.length > 0 || seen.filter((s) => s.target).length >= Math.min(3, seen.length * 0.3);
  // Games without signs: judge by the crosshair, but only where that says something.
  const slow = SLOW.has(raw.game ?? game.id), bullet = [];
  seen.forEach((s, i) => { bullet[i] = i && s.t - seen[i - 1].t < 0.17 ? bullet[i - 1] + 1 : 1; });
  const guess = (s, i) => {
    if (!slow || !s.target) return 'hit';
    if (bullet[i] >= 4 && s.target.h < 0.12) return 'unsure'; // recoil carries these off a far enemy
    if (s.target.h < 0.2 && movingAt(frames, s.t)) return 'miss';
    return 'hit';
  };

  const shots = seen.map((s, i) => {
    let verdict;
    if (s.marked || s.kill) verdict = 'hit';
    else if (steady) verdict = 'miss';
    else if (signs) verdict = silent && s.on ? 'hit' : sighted ? 'miss' : 'unsure';
    else if (s.on) verdict = guess(s, i);
    else verdict = s.target || (keen && nobody(raw.frames, s.t)) ? 'miss' : 'unsure'; // otherwise, never call a shot a miss just because the enemy was not seen
    const id = s.t.toFixed(2);
    const made = verdict;
    if (edits[id]) verdict = edits[id];
    const by = s.dmg !== null ? 'number' : s.marked ? 'marker' : s.kill ? 'kill' : 'aim';
    const head = s.target ? (s.target.head ? inBox(s.target.head, PAD * 0.6) : null) : null;
    return { id, t: s.t, by, kill: s.kill, head, verdict, edited: !!edits[id] && edits[id] !== made, added: !!s.added, target: s.target, on: s.on, lead: s.lead, dmg: verdict === 'hit' ? s.dmg : null };
  }).filter((s) => s.verdict !== 'gone');

  const hits = shots.filter((s) => s.verdict === 'hit').length;
  const unsure = shots.filter((s) => s.verdict === 'unsure').length, judged = shots.length - unsure;
  // A percentage from a handful of shots would mislead, so hold it back until enough are judged.
  // When the ammo number gave the exact shots, half of them is enough.
  const enough = raw.count?.known ? judged >= shots.length * 0.5 : judged >= Math.min(3, shots.length) && judged >= shots.length * 0.4;
  const accuracy = judged && enough ? pct(hits, judged) : null;

  // Bursts: shots less than 0.3 s apart.
  const bursts = [];
  for (const s of shots) { const b = bursts.at(-1); if (b && s.t - b.at(-1).t < 0.3) b.push(s); else bursts.push([s]); }

  const metrics = [
    ...movement(raw, shots, game),
    onBody(shots),
    headshots(shots),
    reaction(frames, shots),
    tracking(frames, shots),
    consistency(shots, bursts),
    placement(frames),
    spray(bursts),
    flicks(frames),
    steadiness(frames, shots),
  ];

  // How far to trust the headline number.
  const doubts = [];
  if (from === 'sound' && raw.clarity < 0.6) doubts.push('Music, voices or other gunfire made some of your shots hard to pick out.');
  if (from === 'flash') doubts.push('This clip has no game sound, so shots were found from muzzle flashes only.');
  if ((method === 'aim' || method === 'both') && !raw.detector) doubts.push('Enemy detection could not load in this browser. Try Chrome or Edge, or mark the shots yourself below.');
  else if (unsure) doubts.push(`${unsure} ${unsure === 1 ? 'shot' : 'shots'} couldn’t be judged because no enemy, hitmarker or kill was visible. ${unsure === 1 ? 'It is' : 'They are'} left out of the percentage.`);
  if (method === 'both' && raw.detector) doubts.push(signs ? 'Hits are counted only where a hitmarker, damage number or kill was seen.' : 'Hitmarkers and damage numbers were only readable on some shots. The others count as hits when your crosshair was on an enemy.');
  if (method === 'aim' && raw.detector) doubts.push(signs ? silent ? 'Your crosshair was on an enemy for most shots, but no hitmarkers or damage numbers could be read. Those shots count as hits. Tap any that are wrong below.' : 'This game shows a hitmarker or damage number on every hit, and none were seen.' : raw.kills?.length && raw.game !== 'fortnite' ? 'This game shows no hitmarkers. Hits come from your kills in the kill feed and from your crosshair being on an enemy.' : 'This game shows no hitmarkers, so a shot counts as a hit when your crosshair was on an enemy.');
  if (judged >= 4 && !hits && method === 'aim') doubts.unshift('Did some of these hit? Tap Miss below to change it. If your crosshair isn’t in the middle of the picture, mark where it is above and measure again.');
  if (shots.length && shots.length < 8) doubts.push('Only a few shots were found. A longer clip gives a steadier number.');
  const trust = !shots.length ? 'none' : doubts.length === 0 ? 'high' : unsure > shots.length * 0.4 || (judged >= 4 && !hits) || doubts.length > 2 || from === 'flash' ? 'low' : 'medium';

  const misses = missPattern(shots);
  return { path: aimPath(frames), kills: shots.filter((s) => s.kill).length, shots, hits, judged, unsure, accuracy, from, method, metrics, bursts, doubts, trust, misses, tips: tips(metrics, misses, accuracy, bursts) };
}

/** What goes into the aim and movement scores. */
export const PARTS = { aim: ['body', 'placement', 'steady', 'flicks', 'steadiness', 'spray'], move: ['abilities', 'builds', 'still', 'moving', 'jumps'] };
/** The four scores out of 100: { total, aim, move, track }. A part the clip could not show is null, and left out of any average. */
export function scores(rep) {
  const m = (k) => rep.metrics.find((q) => q.id === k);
  const mean = (id) => { const got = PARTS[id].map((k) => m(k)?.score ?? null).filter((v) => v !== null); return got.length ? got.reduce((a, b) => a + b, 0) / got.length : null; };
  const aim = mean('aim'), move = mean('move'), total = rep.accuracy;
  // Good aim is above all hitting: total accuracy makes up half of it.
  const both = total === null ? aim : aim === null ? total : (total + aim) / 2;
  return { total, aim: both === null ? null : Math.round(both), move: move === null ? null : Math.round(move), track: m('tracking')?.share ?? null };
}

const blank = (id, name, need) => ({ id, name, score: null, value: null, need });

/** Distance from the crosshair to the nearest enemy through the clip, about ten points a second. */
function aimPath(frames) {
  const out = [];
  let last = -9;
  for (const f of frames) {
    if (f.t - last < 0.095) continue;
    last = f.t;
    out.push({ t: f.t, d: f.target ? Math.min(0.3, gap(f.target)) : null, on: !!f.target && inside(f.target, PAD) });
  }
  return out;
}

/** Head or body, it all counts. */
function onBody(shots) {
  const name = 'On the enemy', need = 'Needs three or more shots with an enemy in view.';
  const seen = shots.filter((s) => s.target && s.verdict !== 'unsure');
  if (seen.length < 3) return blank('body', name, need);
  const good = seen.filter((s) => s.on || s.verdict === 'hit'), v = pct(good.length, seen.length), off = seen.filter((s) => !good.includes(s));
  return { id: 'body', name, big: `${v}`, unit: '/100', score: v, value: `${good.length} of ${seen.length} shots were on the head or body`, at: off.length ? off.reduce((a, b) => (gap(b.target) > gap(a.target) ? b : a)).t : undefined };
}

/** Shown for interest. It has no score, so aiming at the body never costs anything. */
function headshots(shots) {
  const name = 'Headshots', need = 'Needs three or more shots where the enemy’s head is in clear view.';
  const seen = shots.filter((s) => s.head !== null && s.verdict !== 'unsure');
  if (seen.length < 3) return blank('head', name, need);
  const n = seen.filter((s) => s.head).length;
  return { id: 'head', name, big: `${n}`, unit: ` of ${seen.length}`, score: null, value: 'A bonus, not part of your aim score' };
}

/** Are the shots alike? Spread of the aim error from shot to shot, measured in enemy heights so range does not matter. */
function consistency(shots, bursts) {
  const name = 'Consistency', need = 'Needs six or more shots with an enemy in view.';
  const list = shots.filter((s) => s.target && s.verdict !== 'unsure').map((s) => ({ t: s.t, e: s.verdict === 'hit' ? 0 : Math.min(1.5, gap(s.target) / s.target.h) }));
  if (list.length < 6) return blank('steady', name, need);
  const v = list.map((l) => l.e).sort((a, b) => a - b), q = (p) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  const spread = q(0.8) - q(0.2), mid = q(0.5);
  const score = Math.round(clamp(100 - spread * 100));
  return { id: 'steady', name, big: `${score}`, unit: '/100', score, value: spread < 0.01 ? 'Your shots land alike' : spread < 0.3 ? 'Small differences from shot to shot' : 'Big differences from shot to shot', at: list.reduce((a, b) => (Math.abs(b.e - mid) > Math.abs(a.e - mid) ? b : a)).t };
}

function tracking(frames, shots) {
  const name = 'Tracking', need = 'Needs a clip where an enemy stays in view for a second or more.';
  let on = 0, n = 0;
  const times = [];
  for (const f of frames) {
    if (!f.target || !shots.some((s) => f.t - s.t > -0.6 && f.t - s.t < 0.6)) continue;
    n++;
    if (inside(f.target, PAD)) on++; else times.push(f.t);
  }
  if (n < 8) return blank('tracking', name, need);
  const v = pct(on, n);
  return { id: 'tracking', name, big: `${v}`, unit: '/100', share: v, score: clamp(Math.round(v * 1.25)), value: 'for keeping your crosshair on them in fights', at: times[times.length >> 1] };
}

/** How far above (+) or below (-) them the crosshair is. Zero anywhere between head and feet. */
const level = (b) => (b.y - b.h / 2 > 0 ? b.y - b.h / 2 : b.y + b.h / 2 < 0 ? b.y + b.h / 2 : 0);
function placement(frames) {
  const name = 'Crosshair placement', need = 'Needs at least two enemies coming into view.';
  const offs = [];
  let last = -9;
  for (const f of frames) {
    if (!f.target) continue;
    if (f.t - last > 0.7) offs.push({ t: f.t, v: Math.abs(level(f.target)), raw: level(f.target) });
    last = f.t;
  }
  if (offs.length < 2) return blank('placement', name, need);
  const m = med(offs.map((o) => o.v)), dir = med(offs.map((o) => o.raw));
  const worst = offs.reduce((a, b) => (b.v > a.v ? b : a));
  const p = Math.round(m * 100);
  return { id: 'placement', name, score: Math.round(clamp(105 - m * 700)), value: p < 1 ? 'Level with enemies as they appear' : `${p < 4 ? 'A little' : 'Well'} ${dir > 0 ? 'above' : 'below'} enemies as they appear`, dir: dir > 0 ? 'high' : 'low', at: worst.t };
}

function flicks(frames) {
  const name = 'Flicks', need = 'Needs three or more quick aim snaps.';
  const list = [];
  for (let i = 1; i < frames.length - 2; i++) {
    const f = frames[i];
    if (!f.ok) continue;
    const dt = f.t - frames[i - 1].t, sp = Math.hypot(f.dx, f.dy);
    if (sp / dt < 1.1) continue;
    let k = i, gx = 0, gy = 0;
    const ux = f.dx / sp, uy = f.dy / sp;
    while (k < frames.length && frames[k].ok && frames[k].dx * ux + frames[k].dy * uy > 0.004) { gx += frames[k].dx; gy += frames[k].dy; k++; }
    const go = Math.hypot(gx, gy);
    let back = 0;
    for (let j = k; j < frames.length && frames[j].t - frames[k - 1].t < 0.28 && frames[j].ok; j++) back += Math.max(0, -(frames[j].dx * ux + frames[j].dy * uy));
    if (go > 0.09) list.push({ t: f.t, over: back / go });
    i = Math.max(i, k);
  }
  if (list.length < 3) return blank('flicks', name, need);
  const m = list.reduce((s, l) => s + Math.min(1, l.over), 0) / list.length;
  const worst = list.reduce((a, b) => (b.over > a.over ? b : a));
  return { id: 'flicks', name, score: Math.round(clamp(100 - m * 220)), value: `${m < 0.12 ? 'Hardly any' : m < 0.3 ? 'Some' : 'A lot of'} pulling back after ${list.length} snaps`, at: worst.t };
}

function steadiness(frames, shots) {
  const name = 'Steadiness', need = 'Needs more aiming while you shoot.';
  let shake = 0, n = 0, worst = 0, at = null;
  for (let i = 2; i < frames.length - 2; i++) {
    const w = frames.slice(i - 2, i + 3);
    if (!w.every((f) => f.ok) || !shots.some((s) => Math.abs(frames[i].t - s.t) < 0.7)) continue;
    const mx = w.reduce((s, f) => s + f.dx, 0) / 5, my = w.reduce((s, f) => s + f.dy, 0) / 5;
    if (Math.hypot(mx, my) > 0.03) continue; // real turns are not shake
    const e = Math.hypot(frames[i].dx - mx, frames[i].dy - my);
    shake += e; n++;
    if (e > worst) { worst = e; at = frames[i].t; }
  }
  if (n < 12) return blank('steadiness', name, need);
  const v = shake / n;
  return { id: 'steadiness', name, score: Math.round(clamp(108 - v * 4200)), value: v < 0.007 ? 'Very little shake while shooting' : v < 0.014 ? 'Some shake while shooting' : 'A lot of shake while shooting', at };
}

function spray(bursts) {
  const name = 'Spray control', need = 'Needs a few sprays of five shots or more.';
  const long = bursts.map((b) => b.filter((s) => s.verdict !== 'unsure')).filter((b) => b.length >= 5);
  const early = long.flatMap((b) => b.slice(0, 3)), late = long.flatMap((b) => b.slice(3));
  if (late.length < 5) return blank('spray', name, need);
  const h = (a) => (100 * a.filter((s) => s.verdict === 'hit').length) / a.length;
  const e = h(early), l = h(late);
  if (e === 0 && l === 0) return { id: 'spray', name, score: 0, value: 'No hits in long sprays', at: long[0][0].t };
  return { id: 'spray', name, score: Math.round(clamp(l * 0.6 + 40 * Math.min(1.2, l / Math.max(e, 1)))), value: `At first ${Math.round(e / 10)} in 10 shots hit, later ${Math.round(l / 10)} in 10`, drop: e - l, at: long.reduce((a, b) => (b.length > a.length ? b : a))[3].t };
}

function reaction(frames, shots) {
  const name = 'Reaction time', need = 'Needs enemies that come into view before you fire.';
  const list = [];
  let last = -9;
  for (const f of frames) {
    if (!f.target) continue;
    if (f.t - last > 0.9 && f.t - frames[0].t > 0.3) {
      const s = shots.find((q) => q.t >= f.t - 0.02);
      const pre = shots.some((q) => f.t - q.t > 0 && f.t - q.t < 0.6);
      if (s && !pre && s.t - f.t > 0.09 && s.t - f.t < 1.8) list.push({ t: f.t, v: s.t - f.t });
    }
    last = f.t;
  }
  if (!list.length) return blank('reaction', name, need);
  const m = med(list.map((l) => l.v));
  return { id: 'reaction', name, big: `${Math.round(m * 1000)}`, unit: ' ms', score: Math.round(clamp(125 - m * 110)), value: `from seeing an enemy to firing, over ${list.length} ${list.length === 1 ? 'fight' : 'fights'}`, at: list.reduce((a, b) => (b.v > a.v ? b : a)).t };
}

/** Where the misses land compared with the enemy, when there are enough to say. */
function missPattern(shots) {
  const m = shots.filter((s) => s.verdict === 'miss' && s.target);
  if (m.length < 4) return null;
  const side = { left: 0, right: 0, high: 0, low: 0 };
  let behind = 0, moving = 0;
  for (const s of m) {
    const x = -s.target.x / (s.target.w / 2), y = -s.target.y / (s.target.h / 2);
    if (Math.abs(x) >= Math.abs(y)) { side[x < 0 ? 'left' : 'right']++; } else side[y < 0 ? 'high' : 'low']++;
    if (Math.abs(s.lead) > 0.02 && Math.abs(x) > 1) { moving++; if (Math.sign(s.lead) === Math.sign(s.target.x)) behind++; }
  }
  const [where, n] = Object.entries(side).sort((a, b) => b[1] - a[1])[0];
  return { where, share: Math.round((100 * n) / m.length), n: m.length, behind: moving >= 4 && behind / moving > 0.65 };
}

const ADVICE = {
  tracking: ['Tracking', 'Your crosshair keeps slipping off enemies while you fight.', 'Move your crosshair at the enemy’s speed instead of chasing in small jumps. Match their movement with your own strafing, then make small corrections.', 'Ten minutes a day: follow a strafing bot without shooting, and only fire once you have stayed on it for a full second.'],
  placement: ['Crosshair placement', 'You have to drag your aim a long way when an enemy appears.', 'Keep the crosshair at body or head height and on the edge of the next corner, so the enemy walks into it.', 'Play one match where your only goal is to never let the crosshair drop to the floor.'],
  flicks: ['Flicks', 'You swing past the enemy and have to pull back.', 'Snap most of the way, then finish with a small slow move. If you overshoot nearly every time, lower your sensitivity a little.', 'Do 100 slow flicks between two static targets. Speed up only while you keep landing them.'],
  steadiness: ['Steadiness', 'Your aim shakes while you are shooting.', 'Loosen your grip and move from the arm for big turns, wrist for small ones. Stop moving before you fire in tactical games.', 'Hold your crosshair on a single point for 30 seconds while strafing left and right. Repeat five times.'],
  spray: ['Spray control', 'Your first shots land, then the spray drifts off.', 'Pull down smoothly from the third bullet on, or stop and reset after four or five shots at longer range.', 'Spray a full magazine at a wall, then do it again trying to keep every hole inside one spot. Ten magazines before you play.'],
  body: ['Getting on them', 'Too many of your shots are fired beside the enemy.', 'Get the crosshair onto any part of them first, then shoot. The chest is the easiest place to hit.', 'Play one deathmatch where you only fire once the crosshair is touching them.'],
  still: ['Stopping to shoot', 'You are still moving as you fire, and bullets spread when you move in this game.', 'Tap the opposite direction key to stop dead, then shoot.', 'Strafe left, stop, one shot. Strafe right, stop, one shot. Do 50 of each.'],
  moving: ['Moving in fights', 'You stand still in fights, which makes you easy to hit.', 'Strafe left and right while you shoot, and change direction at random.', 'Fight bots without ever letting go of the movement keys.'],
  jumps: ['Jumping more', 'You stay on the ground for most of the fight.', 'Jump as you peek and as they aim at you, and keep your crosshair level in the air.', 'Play five rounds where you jump into every fight.'],
  abilities: ['Using your abilities', 'You had abilities ready and didn’t use them.', 'Use one before you peek: a smoke, a flash or a scan makes the fight easier.', 'Play one match where your goal is to end every round with no abilities left.'],
  builds: ['Building more', 'You had materials but built very little.', 'Put up a wall as soon as you are shot at, then a ramp to get height.', 'Ten minutes in Creative: wall, ramp, floor, turn, and again.'],
  steady: ['Consistency', 'Some shots are right on them and others are far off.', 'Take the same small pause before each shot. Fire when the crosshair is on them, not while it is still moving.', 'Shoot 50 single bullets at a target and only fire once the crosshair has fully stopped.'],
  reaction: ['Reaction time', 'You take a while to fire after an enemy appears.', 'Decide where the enemy will come from before you turn the corner, so you only need to click.', 'Use a reaction drill where targets pop up in random places. Aim for clean first shots, not speed alone.'],
};
const SIDE = {
  left: 'Your misses land to the left of the enemy', right: 'Your misses land to the right of the enemy',
  high: 'Your misses go over the enemy', low: 'Your misses land under the enemy',
};

function tips(metrics, misses, accuracy) {
  const out = metrics.filter((m) => m.score !== null && m.score < 70).sort((a, b) => a.score - b.score).slice(0, 3)
    .map((m) => { const [title, why, fix, drill] = ADVICE[m.id]; return { id: m.id, title, why, proof: /^[a-z]/.test(m.value) ? `${m.big}${m.unit ?? ''} ${m.value}` : m.value, fix, drill, at: m.at }; });
  if (misses && (misses.share >= 50 || misses.behind)) {
    out.splice(Math.min(1, out.length), 0, misses.behind
      ? { id: 'lead', title: 'Shooting behind them', why: 'When enemies move, your shots land where they were a moment ago.', proof: `${misses.n} misses checked`, fix: 'Aim at the front edge of a moving enemy, a little ahead of where they are going.', drill: 'Track a strafing bot by keeping the crosshair on its leading shoulder, never its back.' }
      : { id: 'side', title: `Missing ${misses.where}`, why: `${SIDE[misses.where]}.`, proof: `${Math.round((misses.share * misses.n) / 100)} of ${misses.n} misses`, fix: misses.where === 'high' ? 'Recoil is likely lifting your gun. Pull down a little earlier and harder.' : misses.where === 'low' ? 'Rest your crosshair higher, at head height, and check you are not pulling down too hard.' : 'You are stopping short or drifting past on that side. Slow the last part of the move.', drill: 'Fire single shots and check each one against the shot map before the next.' });
  }
  return out.slice(0, 3);
}
