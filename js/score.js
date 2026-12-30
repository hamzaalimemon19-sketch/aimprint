// Turns raw measurements into shots, percentages and advice. Pure functions.
import { pickShots } from './audio.js';

const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
const pct = (n, d) => (d ? Math.round((100 * n) / d) : null);
const MARK_MIN = 26;

/** Crosshair marks that never leave the screen are part of the crosshair, not a hit. */
function markerLevels(frames) {
  return frames.map((f, i) => {
    const near = [];
    for (let k = i - 1; k >= 0 && f.t - frames[k].t < 2.5; k--) near.push(frames[k].x);
    for (let k = i + 1; k < frames.length && frames[k].t - f.t < 2.5; k++) near.push(frames[k].x);
    near.sort((a, b) => a - b);
    return f.x - (near[Math.floor(near.length * 0.3)] ?? 0);
  });
}

function dedupe(ts, gap) {
  const out = [];
  for (const s of ts.sort((a, b) => a.t - b.t)) if (!out.length || s.t - out.at(-1).t >= gap) out.push(s);
  return out;
}

function shotTimes(raw, threshold) {
  const sound = pickShots(raw.onsets, threshold);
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

const inside = (b, pad) => Math.abs(b.x) <= b.w / 2 + pad && Math.abs(b.y) <= b.h / 2 + pad;

/** edits: Map of shot id -> 'hit' | 'miss' | 'gone', the player's own corrections. */
export function report(raw, { game, threshold = 0.55, edits = {}, added = [] }) {
  const { frames } = raw;
  const levels = markerLevels(frames);
  const { from, list } = shotTimes(raw, threshold);
  const all = [...list.map((s) => ({ t: s.t })), ...added.map((t) => ({ t, added: true }))].sort((a, b) => a.t - b.t);

  // Did this clip show hitmarkers at all? They must appear with shots, not at random.
  // A marker that is fading out is an old hit, so ask for a fair share of full brightness.
  const lit = levels.filter((v) => v > MARK_MIN).sort((a, b) => a - b);
  const markMin = Math.max(MARK_MIN, (lit[Math.floor(lit.length * 0.8)] ?? 0) * 0.35);
  const isUp = (i) => levels[i] > MARK_MIN;
  let ups = 0, near = 0;
  for (let i = 1; i < frames.length; i++) if (isUp(i) && !isUp(i - 1)) { ups++; if (all.some((s) => frames[i].t - s.t > -0.06 && frames[i].t - s.t < 0.35)) near++; }
  const method = ups >= 2 && near / ups > 0.55 && (game.marker || near >= 4) ? 'marker' : 'aim';

  const shots = all.map((s, n) => {
    const next = all[n + 1]?.t ?? 1e9;
    let target = null, gapT = 0.13, mk = 0, before = 0, lead = 0;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i], d = f.t - s.t;
      if (f.target && Math.abs(d) < gapT) { gapT = Math.abs(d); target = f.target; }
      if (d < 0 && d > -0.07) before = Math.max(0, levels[i]);
      if (d >= 0 && d < Math.min(0.24, next - s.t)) mk = Math.max(mk, levels[i]);
      if (Math.abs(d) < 0.12 && f.ok) lead += f.dx;
    }
    let verdict;
    if (method === 'marker') verdict = mk > markMin && mk > before * 0.8 ? 'hit' : 'miss';
    else verdict = target && inside(target, 0.006) ? 'hit' : 'miss';
    const id = s.t.toFixed(2);
    const made = verdict;
    if (edits[id]) verdict = edits[id];
    return { id, t: s.t, verdict, edited: !!edits[id] && edits[id] !== made, added: !!s.added, target, lead };
  }).filter((s) => s.verdict !== 'gone');

  const hits = shots.filter((s) => s.verdict === 'hit').length;
  const accuracy = pct(hits, shots.length);

  // Bursts: shots less than 0.3 s apart.
  const bursts = [];
  for (const s of shots) { const b = bursts.at(-1); if (b && s.t - b.at(-1).t < 0.3) b.push(s); else bursts.push([s]); }

  const metrics = [
    tracking(frames, shots),
    placement(frames),
    flicks(frames),
    steadiness(frames, shots),
    spray(bursts),
    reaction(frames, shots),
  ];

  // How far to trust the headline number.
  const seen = shots.filter((s) => s.target).length / Math.max(1, shots.length);
  const doubts = [];
  if (from === 'sound' && raw.clarity < 0.6) doubts.push('Music, voices or other gunfire made some of your shots hard to pick out.');
  if (from === 'flash') doubts.push('This clip has no game sound, so shots were found from muzzle flashes only.');
  if (method === 'aim' && !raw.detector) doubts.push('Enemy detection could not run in this browser, so hits could not be judged.');
  else if (method === 'aim' && seen < 0.4) doubts.push('Enemies were hard to spot near many of your shots, so some hits may be marked as misses.');
  else if (method === 'aim' && game.marker) doubts.push('No hitmarkers were found, so shots were judged by whether your crosshair was on an enemy.');
  else if (method === 'aim') doubts.push('This game shows no hitmarkers, so a shot counts as a hit when your crosshair was on an enemy.');
  if (shots.length && shots.length < 8) doubts.push('Only a few shots were found. A longer clip gives a steadier number.');
  const trust = !shots.length ? 'none' : doubts.length === 0 ? 'high' : doubts.length === 1 && !(method === 'aim' && seen < 0.4) ? 'medium' : 'low';

  const misses = missPattern(shots);
  return { shots, hits, accuracy, from, method, metrics, bursts, doubts, trust, misses, tips: tips(metrics, misses, accuracy, bursts) };
}

const blank = (id, name, need) => ({ id, name, score: null, value: null, need });

function tracking(frames, shots) {
  const name = 'Tracking', need = 'Needs a clip where an enemy stays in view for a second or more.';
  let on = 0, n = 0;
  const times = [];
  for (const f of frames) {
    if (!f.target || !shots.some((s) => f.t - s.t > -0.6 && f.t - s.t < 0.6)) continue;
    n++;
    if (inside(f.target, 0.008)) on++; else times.push(f.t);
  }
  if (n < 8) return blank('tracking', name, need);
  const v = pct(on, n);
  return { id: 'tracking', name, score: clamp(Math.round(v * 1.25)), value: `${v}% of the fight on target`, at: times[times.length >> 1] };
}

function placement(frames) {
  const name = 'Crosshair placement', need = 'Needs at least two enemies coming into view.';
  const offs = [];
  let last = -9;
  for (const f of frames) {
    if (!f.target) continue;
    if (f.t - last > 0.7) offs.push({ t: f.t, v: Math.abs(f.target.y - f.target.h * 0.36), raw: f.target.y - f.target.h * 0.36 });
    last = f.t;
  }
  if (offs.length < 2) return blank('placement', name, need);
  const m = med(offs.map((o) => o.v)), dir = med(offs.map((o) => o.raw));
  const worst = offs.reduce((a, b) => (b.v > a.v ? b : a));
  const p = Math.round(m * 100);
  return { id: 'placement', name, score: Math.round(clamp(105 - m * 700)), value: `${p}% of the screen ${dir > 0 ? 'above' : 'below'} head height`, dir: dir > 0 ? 'high' : 'low', at: worst.t };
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
  return { id: 'flicks', name, score: Math.round(clamp(100 - m * 220)), value: `${Math.round(m * 100)}% pulled back after ${list.length} snaps`, at: worst.t };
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
  return { id: 'steadiness', name, score: Math.round(clamp(108 - v * 4200)), value: `${(v * 100).toFixed(1)}% of the screen of shake`, at };
}

function spray(bursts) {
  const name = 'Spray control', need = 'Needs a few sprays of five shots or more.';
  const long = bursts.filter((b) => b.length >= 5);
  const early = long.flatMap((b) => b.slice(0, 3)), late = long.flatMap((b) => b.slice(3));
  if (late.length < 5) return blank('spray', name, need);
  const h = (a) => (100 * a.filter((s) => s.verdict === 'hit').length) / a.length;
  const e = h(early), l = h(late);
  if (e === 0 && l === 0) return { id: 'spray', name, score: 0, value: 'No hits in long sprays', at: long[0][0].t };
  return { id: 'spray', name, score: Math.round(clamp(l * 0.6 + 40 * Math.min(1.2, l / Math.max(e, 1)))), value: `${Math.round(e)}% hits at first, then ${Math.round(l)}%`, drop: e - l, at: long.reduce((a, b) => (b.length > a.length ? b : a))[3].t };
}

function reaction(frames, shots) {
  const name = 'Time to shoot', need = 'Needs enemies that come into view before you fire.';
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
  if (list.length < 2) return blank('reaction', name, need);
  const m = med(list.map((l) => l.v));
  return { id: 'reaction', name, score: Math.round(clamp(125 - m * 110)), value: `${Math.round(m * 1000)} ms from seeing them to firing`, at: list.reduce((a, b) => (b.v > a.v ? b : a)).t };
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
  placement: ['Crosshair placement', 'You have to drag your aim a long way when an enemy appears.', 'Keep the crosshair at head height and on the edge of the next corner, so the enemy walks into it.', 'Play one match where your only goal is to never let the crosshair drop to the floor.'],
  flicks: ['Flicks', 'You swing past the enemy and have to pull back.', 'Snap most of the way, then finish with a small slow move. If you overshoot nearly every time, lower your sensitivity by about 10%.', 'Do 100 slow flicks between two static targets. Speed up only while you keep landing them.'],
  steadiness: ['Steadiness', 'Your aim shakes while you are shooting.', 'Loosen your grip and move from the arm for big turns, wrist for small ones. Stop moving before you fire in tactical games.', 'Hold your crosshair on a single point for 30 seconds while strafing left and right. Repeat five times.'],
  spray: ['Spray control', 'Your first shots land, then the spray drifts off.', 'Pull down smoothly from the third bullet on, or stop and reset after four or five shots at longer range.', 'Spray a full magazine at a wall, then do it again trying to keep every hole inside one spot. Ten magazines before you play.'],
  reaction: ['Time to shoot', 'You take a while to fire after an enemy appears.', 'Decide where the enemy will come from before you turn the corner, so you only need to click.', 'Use a reaction drill where targets pop up in random places. Aim for clean first shots, not speed alone.'],
};
const SIDE = {
  left: 'Your misses land to the left of the enemy', right: 'Your misses land to the right of the enemy',
  high: 'Your misses go over the enemy', low: 'Your misses land under the enemy',
};

function tips(metrics, misses, accuracy) {
  const out = metrics.filter((m) => m.score !== null && m.score < 70).sort((a, b) => a.score - b.score).slice(0, 3)
    .map((m) => { const [title, why, fix, drill] = ADVICE[m.id]; return { id: m.id, title, why, proof: m.value, fix, drill, at: m.at }; });
  if (misses && (misses.share >= 50 || misses.behind)) {
    out.splice(Math.min(1, out.length), 0, misses.behind
      ? { id: 'lead', title: 'Shooting behind them', why: 'When enemies move, your shots land where they were a moment ago.', proof: `${misses.n} misses checked`, fix: 'Aim at the front edge of a moving enemy, a little ahead of where they are going.', drill: 'Track a strafing bot by keeping the crosshair on its leading shoulder, never its back.' }
      : { id: 'side', title: `Missing ${misses.where}`, why: `${SIDE[misses.where]}.`, proof: `${misses.share}% of ${misses.n} misses`, fix: misses.where === 'high' ? 'Recoil is likely lifting your gun. Pull down a little earlier and harder.' : misses.where === 'low' ? 'Rest your crosshair higher, at head height, and check you are not pulling down too hard.' : 'You are stopping short or drifting past on that side. Slow the last part of the move.', drill: 'Fire single shots and check each one against the shot map before the next.' });
  }
  return out.slice(0, 3);
}
