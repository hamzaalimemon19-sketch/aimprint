import test from 'node:test';
import assert from 'node:assert/strict';
import { findOnsets, rateOnsets, pickShots } from '../js/audio.js';
import { aimMotion, hitmarker, digitMask, maskChange, MARK, MOTION_W, MOTION_H } from '../js/vision.js';
import { solve } from '../js/track.js';
import { report } from '../js/score.js';
import { GAMES, gameById, ruleFor } from '../js/games.js';

let seed = 5;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const RATE = 44100;

function gunfire(times, len) {
  const x = new Float32Array(RATE * len);
  for (let i = 0; i < x.length; i++) x[i] = (rnd() - 0.5) * 0.01;
  for (const t of times) for (let k = 0, o = (t * RATE) | 0; k < 9000 && o + k < x.length; k++) x[o + k] += (rnd() - 0.5) * Math.exp(-k / 1800);
  return x;
}

test('counts single shots and a fast spray', () => {
  const times = [0.5, 1.2, ...Array.from({ length: 10 }, (_, i) => 2 + i * 0.1)];
  const shots = pickShots(rateOnsets(findOnsets(gunfire(times, 4), RATE)), 0.55);
  assert.equal(shots.length, times.length);
  shots.forEach((s, i) => assert.ok(Math.abs(s.t - times[i]) < 0.02));
});

test('quiet noise has no shots', () => assert.equal(findOnsets(gunfire([], 2), RATE).length, 0));

function patch(draw) {
  const p = new Uint8ClampedArray(MARK * MARK * 4);
  for (let y = 0; y < MARK; y++) for (let x = 0; x < MARK; x++) {
    const c = draw(x - (MARK - 1) / 2, y - (MARK - 1) / 2) ?? [90, 80, 70];
    p.set([...c, 255], (y * MARK + x) * 4);
  }
  return p;
}
test('sees X hitmarkers in white and red, not plus crosshairs or walls', () => {
  const X = (col) => patch((x, y) => (Math.abs(Math.abs(x) - Math.abs(y)) < 2 && Math.hypot(x, y) > 9 && Math.hypot(x, y) < 24 ? col : null));
  assert.ok(hitmarker(X([255, 255, 255])).v > 60);
  assert.ok(hitmarker(X([230, 40, 40])).v > 40);
  assert.ok(hitmarker(patch((x, y) => (Math.min(Math.abs(x), Math.abs(y)) < 2 ? [255, 255, 255] : null))).v < 5);
  assert.ok(hitmarker(patch((x) => (x > 4 ? [250, 250, 250] : null))).v < 5);
});

test('finds a hitmarker that sits away from the middle', () => {
  const m = hitmarker(patch((x, y) => { x += 7; y += 4; return Math.abs(Math.abs(x) - Math.abs(y)) < 1.5 && Math.hypot(x, y) > 8 && Math.hypot(x, y) < 20 ? [255, 240, 230] : null; }));
  assert.ok(m.v > 60);
  assert.ok(Math.abs(m.ox + 7) <= 1 && Math.abs(m.oy + 4) <= 1);
});

test('measures which way the aim moved', () => {
  const big = Array.from({ length: 200 * 120 }, () => 0);
  for (let i = 0; i < 260; i++) { const cx = rnd() * 200, cy = rnd() * 120, r = 2 + rnd() * 9, v = rnd() * 255; for (let y = 0; y < 120; y++) for (let x = 0; x < 200; x++) if (Math.hypot(x - cx, y - cy) < r) big[y * 200 + x] = v; }
  const view = (ox, oy) => Uint8Array.from({ length: MOTION_W * MOTION_H }, (_, i) => big[(Math.floor(i / MOTION_W) + oy) * 200 + (i % MOTION_W) + ox]);
  const m = aimMotion(view(30, 20), view(39, 16));
  assert.ok(m.ok);
  assert.ok(Math.abs(m.dx - 9 / MOTION_H) < 0.01 && Math.abs(m.dy + 4 / MOTION_H) < 0.01);
});

test('notices the ammo number changing', () => {
  const img = (f) => { const p = new Uint8ClampedArray(64 * 32 * 4); for (let i = 0; i < 2048; i++) { const v = f(i % 64, i >> 6) ? 255 : 40; p.set([v, v, v, 255], i * 4); } return p; };
  const one = digitMask(img((x) => x > 30 && x < 36)), again = digitMask(img((x) => x > 30 && x < 36)), seven = digitMask(img((x, y) => (x > 20 && x < 40 && y < 8) || (x > 34 && x < 40)));
  assert.equal(maskChange(one, again), 0);
  assert.ok(maskChange(one, seven) > 0.3);
});

const frames = (over) => Array.from({ length: 240 }, (_, i) => ({ t: i / 24, dx: 0, dy: 0, ok: true, cut: false, flash: 50, x: 2, looked: true, target: null, ...over(i / 24) }));
const raw = (f, ts) => ({ frames: f, onsets: ts.map((t) => ({ t, p: 0.95 })), sound: 'ok', clarity: 1, usedAmmo: false, detector: true, start: 0, end: 10 });
const ts = [1, 2, 3, 4, 5, 6, 7, 8];

test('hits come from hitmarkers when the game has them, and edits count', () => {
  const r = raw(frames((t) => ({ x: [1, 2, 3, 4, 5].some((s) => t >= s && t < s + 0.15) ? 120 : 2 })), ts);
  const rep = report(r, { game: gameById('rivals-roblox') });
  assert.equal(rep.method, 'marker');
  assert.equal(rep.accuracy, 63);
  assert.equal(report(r, { game: gameById('rivals-roblox'), edits: { '6.00': 'hit', '7.00': 'gone' } }).accuracy, 86);
});

test('hits come from crosshair position when there are no hitmarkers', () => {
  const rep = report(raw(frames((t) => ({ target: { x: t < 4.5 ? 0.01 : 0.2, y: 0, w: 0.06, h: 0.15, s: 0.8 } })), ts), { game: gameById('cs2') });
  assert.equal(rep.method, 'aim');
  assert.equal(rep.accuracy, 50);
  assert.equal(rep.misses.where, 'left');
});

test('an empty clip gives no score rather than a made-up one', () => {
  const rep = report(raw(frames(() => ({})), []), { game: gameById('fortnite') });
  assert.equal(rep.accuracy, null);
  assert.equal(rep.tips.length, 0);
  assert.ok(rep.metrics.every((m) => m.score === null));
});

test('every game has a rule for what counts as a hit', () => {
  assert.match(ruleFor(gameById('fortnite')), /damage number/);
  assert.match(ruleFor(gameById('cs2')), /crosshair/);
});

test('every game id is unique', () => assert.equal(new Set(GAMES.map((g) => g.id)).size, GAMES.length));

test('the demo clip is read within five points of its true accuracy', async () => {
  const { readFile } = await import('node:fs/promises');
  const load = async (f) => JSON.parse(await readFile(new URL(f, import.meta.url)));
  const truth = (await load('./demo-truth.json')).shots, rep = report(await load('./demo-raw.json'), { game: { marker: true } });
  assert.equal(rep.shots.length, truth.length);
  assert.ok(Math.abs(rep.accuracy - (100 * truth.filter((s) => s.hit).length) / truth.length) <= 5);
});

const quick = (n, make) => ({ frames: Array.from({ length: n }, (_, i) => ({ t: i / 30, dx: 0, dy: 0, ok: true, flash: 0, x: 0, target: null, ...make(i / 30) })), sound: 'ok', clarity: 1, detector: true, usedAmmo: false, start: 0, end: n / 30 });
const every = (n) => Array.from({ length: n }, (_, i) => ({ t: 1 + i * 0.3, p: 0.95 }));

test('shots with nothing to judge them by are left out, never counted as misses', () => {
  const r = report({ ...quick(200, () => ({})), onsets: every(10) }, { game: { marker: true } });
  assert.equal(r.shots.length, 10);
  assert.equal(r.accuracy, null);
  assert.ok(r.shots.every((s) => s.verdict === 'unsure'));
  const id = Object.fromEntries(r.shots.map((s) => [s.id, 'hit']));
  assert.equal(report({ ...quick(200, () => ({})), onsets: every(10) }, { game: { marker: true }, edits: id }).accuracy, 100);
});

test('a couple of stray marks do not turn shots on the enemy into misses', () => {
  const flash = (t) => (Math.abs(t - 1.05) < 0.03 || Math.abs(t - 1.35) < 0.03 ? 60 : 0);
  const r = report({ ...quick(200, (t) => ({ x: flash(t), target: { x: 0, y: 0, w: 0.05, h: 0.12 } })), onsets: every(12) }, { game: { marker: true } });
  assert.equal(r.accuracy, 100);
});

test('damage numbers after a shot make it a hit; ammo and fixed numbers do not', () => {
  const nums = (t) => {
    const list = [{ x: 0.1, y: -0.16, h: 0.03, v: 61, s: 0.99 }, { x: 0, y: 0.1, h: 0.03, v: 30 - Math.floor(t / 0.3), s: 0.99 }];
    for (const [at, v] of [[1.06, 48], [1.66, 33], [2.26, 48]]) if (t > at && t < at + 0.4) list.push({ x: 0.03, y: -0.05 - (t - at) * 0.15, h: 0.03, v, s: 0.99 });
    return list;
  };
  const r = report({ ...quick(200, (t) => ({ nums: nums(t) })), onsets: every(6) }, { game: { marker: true } });
  assert.deepEqual(r.shots.map((s) => s.dmg), [48, null, 33, null, 48, null]);
  assert.equal(r.method, 'numbers');
  assert.equal(r.accuracy, 50);
});

test('the enemy box is steadier than what the detector reports', () => {
  let n = 7;
  const rnd = () => { n = (n * 16807) % 2147483647; return n / 2147483647 - 0.5; };
  const path = (i) => 0.1 * Math.sin(i / 20);
  const frames = Array.from({ length: 120 }, (_, i) => ({ t: i / 30, dx: 0, dy: 0, ok: true, dets: i % 9 === 4 ? [] : [{ x: path(i) + rnd() * 0.02, y: rnd() * 0.02, w: 0.05 + rnd() * 0.02, h: 0.14 + rnd() * 0.03, s: 0.6 + rnd() * 0.4 }] }));
  const out = solve(frames);
  assert.ok(out.every(Boolean), 'no blinking');
  const shake = (a) => a.slice(1, -1).reduce((s, _, i) => s + Math.abs(a[i + 2] - 2 * a[i + 1] + a[i]), 0) / (a.length - 2);
  const raw = frames.filter((f) => f.dets.length).map((f) => f.dets[0].x);
  assert.ok(shake(out.map((b) => b.x)) < shake(raw) / 4);
  assert.ok(out.every((b, i) => Math.abs(b.x - path(i)) < 0.012), 'does not lag behind');
});
