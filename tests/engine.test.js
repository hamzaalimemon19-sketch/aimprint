import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findOnsets, rateOnsets, pickShots } from '../js/audio.js';
import { aimMotion, hitmarker, digitMask, maskChange, MARK, MOTION_W, MOTION_H } from '../js/vision.js';
import { solve, plausible } from '../js/track.js';
import { report, scores, damageNumbers } from '../js/score.js';
import { extras } from '../js/extras.js';
import { toDesk } from '../js/mouse.js';
import { readAim, flicksAt, followsAt } from '../js/clip.js';
import { crosshair, drawCrosshair, COLOURS } from '../js/crosshair.js';
import { GRIP, paceOf, GRIPS, wobble, tooHard, bestGrip } from '../js/grip.js';
import { SENS, sensGame, gameOn, gamesOn, padSettings, padValue, dpiFor, toCm, toSens, written, chart, bandOf, span, match, ROOM, bloxOn, mouseSettings, LENGTHS } from '../js/sens.js';
import { RANKS, rankOf, toNext, badge, versus } from '../js/ranks.js';
import { followCount, chooseCounter, newKills, newBanners, patch as patchFor } from '../js/hud.js';
import { guessGame, knownCounter, readKnown } from '../js/known.js';
import { findJumps, abilitiesUsed, piecesBuilt, threeInARow } from '../js/moves.js';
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

test('sound running late in the recording does not lose or merge shots', async () => {
  const { readFile } = await import('node:fs/promises');
  const raw = JSON.parse(await readFile(new URL('./demo-raw.json', import.meta.url)));
  const late = { ...raw, onsets: raw.onsets.map((o) => ({ ...o, t: o.t + 0.1 })) };
  const [a, b] = [raw, late].map((r) => report(r, { game: { marker: true } }));
  assert.equal(b.shots.length, a.shots.length);
  assert.ok(Math.abs(a.accuracy - b.accuracy) <= 8);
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

/* ---------- ammo counter and kill feed ---------- */
const follow = (values, fps = 30) => followCount(values.map((v, i) => ({ t: i / fps, v, s: 1 })));
const held = (...pairs) => pairs.flatMap(([v, n]) => Array(n).fill(v));

test('ammo: every drop is one shot, with the right moment', () => {
  const r = follow(held([30, 20], [29, 3], [28, 3], [27, 30]));
  assert.deepEqual(r.shots.map((s) => s.left), [29, 28, 27]);
  assert.ok(Math.abs(r.shots[0].t - 20 / 30) < 0.02);
});
test('ammo: misread frames and unread frames add no shots', () => {
  const v = held([30, 40]); v[7] = 38; v[8] = 3; v[9] = 3; v[20] = null; v[21] = null; v[30] = 80;
  assert.equal(follow(v).shots.length, 0);
});
test('ammo: a reload is not a shot, and counting goes on after it', () => {
  const r = follow(held([3, 20], [2, 10], [1, 20], [30, 30], [29, 3], [28, 20]));
  assert.deepEqual(r.shots.map((s) => s.left), [2, 1, 29, 28]);
});
test('ammo: picks the number that drops with the gunshots, not a clock', () => {
  const frames = 300, gun = [], timer = [];
  for (let i = 0; i < frames; i++) { const t = i / 30; gun.push({ t, v: 30 - (t > 2) - (t > 2.1) - (t > 2.2) - (t > 5), s: 1 }); timer.push({ t, v: 60 - Math.floor(t), s: 1 }); }
  const onsets = [2, 2.1, 2.2, 5, 7.02].map((t) => ({ t, p: 0.8 }));
  const c = chooseCounter([timer, gun], onsets, 'ok');
  assert.equal(c.which, 1);
  assert.equal(c.shots.length, 4);
  assert.equal(chooseCounter([timer], onsets, 'ok'), null);
});
test('kill feed: a flickering row counts once, a second row counts again', () => {
  const looks = [];
  for (let i = 0; i < 90; i++) { const rows = []; if (i > 10 && i % 7) rows.push({ x: 0.34, y: 0.05 }); if (i > 50) rows.push({ x: 0.28, y: 0.11 }); looks.push({ t: i / 15, rows }); }
  assert.equal(newKills(looks).length, 2);
});
test('score: a kill in the feed makes the last shot before it a hit', () => {
  const frames = Array.from({ length: 90 }, (_, i) => ({ t: i / 30, dx: 0, dy: 0, ok: true, x: 0, flash: 0 }));
  const raw = { frames, onsets: [], sound: 'ok', clarity: 1, detector: true, count: { shots: [{ t: 1 }, { t: 1.5 }], sure: 1, matched: 1 }, kills: [{ t: 1.7 }], start: 0, end: 3 };
  const r = report(raw, { game: { marker: false } });
  assert.deepEqual(r.shots.map((s) => s.verdict), ['unsure', 'hit']);
  assert.equal(r.shots[1].by, 'kill');
});
test('score: beside the head is a miss, on the head is a hit and a headshot', () => {
  const at = (x) => ({ x, y: 0.09, w: 0.1, h: 0.22, s: 0.8, head: { x, y: 0, w: 0.03, h: 0.036 } });
  const run = (x) => report({ frames: Array.from({ length: 90 }, (_, i) => ({ t: i / 30, dx: 0, dy: 0, ok: true, x: 0, flash: 0, target: at(x) })), onsets: [], sound: 'ok', clarity: 1, detector: true, count: { shots: [1, 1.4, 1.8].map((t) => ({ t })), sure: 1, matched: 1 }, kills: [], start: 0, end: 3 }, { game: { marker: false } });
  assert.equal(run(0).accuracy, 100);
  assert.equal(run(0).metrics.find((m) => m.id === 'head').big, '3');
  assert.equal(run(0.04).accuracy, 0);
});
test('score: nobody in sight is a miss only once the finder has seen enemies in this clip', () => {
  const seen = { x: 0, y: 0, w: 0.1, h: 0.2, s: 0.8 };
  const clip = (known) => ({ frames: Array.from({ length: 150 }, (_, i) => { const t = i / 30, on = known && t < 2.5; return { t, dx: 0, dy: 0, ok: true, x: 0, flash: 0, target: on ? { ...seen, head: null } : null, dets: on ? [seen] : [] }; }), onsets: [], sound: 'ok', clarity: 1, detector: true, count: { shots: [1, 1.3, 1.6, 1.9, 3.5, 4].map((t) => ({ t })), sure: 1, matched: 1 }, kills: [], start: 0, end: 5 });
  assert.deepEqual(report(clip(true), { game: { marker: false } }).shots.map((s) => s.verdict), ['hit', 'hit', 'hit', 'hit', 'miss', 'miss']);
  assert.ok(report(clip(false), { game: { marker: false } }).shots.every((s) => s.verdict === 'unsure'));
});

/* ---------- knowing the game ---------- */
const at = (v, x, y, h, w = h * 0.9) => ({ v, x: x * 1.778, y: y - 0.7 - h / 2, w, h, s: 1 }); // x, y as fractions of a 16:9 screen
const LOOKS = {
  fortnite: () => ({ bars: true, nums: [at(28, 0.6, 0.86, 0.028)] }),
  valorant: () => ({ bars: false, nums: [at(100, 0.31, 0.945, 0.032), at(6, 0.68, 0.945, 0.032), at(24, 0.71, 0.945, 0.015)] }),
  cs2: () => ({ bars: false, nums: [at(100, 0.08, 0.95, 0.03), at(30, 0.9, 0.95, 0.03)] }),
};
test('the game is recognised from its screen', () => {
  for (const [id, look] of Object.entries(LOOKS)) assert.equal(guessGame(Array.from({ length: 12 }, look), 1.778)?.id, id);
  assert.equal(guessGame(Array.from({ length: 12 }, () => ({ bars: false, nums: [at(5, 0.5, 0.75, 0.03)] })), 1.778), null);
});
test('Fortnite is still recognised when the player is out for most of the clip', () => {
  assert.equal(guessGame(Array.from({ length: 16 }, (_, i) => ({ bars: i < 3, nums: [] })), 1.778)?.id, 'fortnite');
});
test('old Fortnite: the loaded bullets are followed, not the spare ones', () => {
  const looks = Array.from({ length: 10 }, (_, i) => ({ t: i, bars: true, nums: [at(6, 0.455, 0.777, 0.03, 0.015), at(12, 0.487, 0.777, 0.03)] }));
  const spot = knownCounter('fortnite', looks, 1.778, patchFor);
  assert.ok(Math.abs(spot.x + spot.w / 2 - 0.455 * 1.778) < 0.03);
  const got = { shots: [{ t: 3, left: 5 }], seen: 1, sure: 1 };
  assert.equal(readKnown(spot, got).shots.length, 1);
  // The same drop with no spare bullets beside it is a grenade being thrown.
  assert.equal(readKnown({ ...spot, items: spot.items.map((l) => ({ ...l, gun: false })) }, got).shots.length, 0);
});
test('a known game with steady ammo has no shots, whatever the sound says', () => {
  const raw = JSON.parse(readFileSync(new URL('./demo-raw.json', import.meta.url)));
  raw.count = { shots: [], sure: 1, matched: 1, known: true };
  assert.equal(report(raw, { game: gameById('fortnite') }).shots.length, 0);
});
test('ammo spinning down during a reload is not shooting', () => {
  assert.equal(follow([...Array(20).fill(12), 8, 6, 3, null, null, ...Array(30).fill(16)]).shots.length, 0);
  assert.equal(follow([...Array(20).fill(12), ...Array(6).fill(11), ...Array(6).fill(10), ...Array(20).fill(9)]).shots.length, 3);
});
test('an elimination message counts once, when it appears', () => {
  const looks = Array.from({ length: 60 }, (_, i) => ({ t: i / 20, on: i >= 20 && i < 50 && i % 4 !== 1 }));
  assert.deepEqual(newBanners(looks).map((k) => k.t), [1]);
  assert.equal(newBanners([{ t: 1, on: true }, { t: 3, on: true }]).length, 0);
});

/* ---------- movement ---------- */
const still = (n, dy = () => 0, hz = 60) => Array.from({ length: n }, (_, i) => ({ t: i / hz, dx: 0, dy: dy(i / hz), ok: true }));
test('jumps: up fast, slowing, down and a dead stop is a jump; a mouse flick is not', () => {
  const up = (t) => (t > 1 && t < 1.6 ? -(0.4 * (1 - (2 * (t - 1)) / 0.6)) / 60 : 0);
  const got = findJumps(still(180, up));
  assert.equal(got.length, 1);
  assert.ok(Math.abs(got[0].t - 1) < 0.08);
  assert.equal(findJumps(still(180, (t) => (t > 1 && t < 1.15 ? -0.02 : 0))).length, 0);
  assert.equal(findJumps(still(180, (t) => 0.004 * Math.sin(t * 5))).length, 0);
});
test('abilities: a bar going dark is one used; all bars going dark together is a hidden HUD', () => {
  const run = (f) => abilitiesUsed(Array.from({ length: 60 }, (_, i) => ({ t: i / 10, bars: f(i / 10) })));
  assert.deepEqual(run((t) => [170, t > 2 ? 0 : 170, 86]), { ready: 3, used: [{ t: 2.1, key: 'Q' }] });
  assert.equal(run((t) => (t > 2 ? [0, 0, 0] : [170, 170, 170])).used.length, 0);
  assert.equal(run((t) => [Math.abs(t - 2) < 0.01 ? 0 : 170, 0, 0]).used.length, 0);
  assert.equal(run(() => [0, 0, 0]), null);
});
test('building: every 10 of a material gone is a piece; picking up and misreads are not', () => {
  const run = (list) => piecesBuilt(list.map((v, i) => ({ t: i * 0.15, rows: v ? [{ x: 450, y: 114, v }] : [] })));
  const w = (...a) => a.map((v) => [v, 50, 0]);
  assert.equal(run(w(125, 125, 115, 115, 105, 105, 105, 135, 135, 125, 125)).pieces, 3);
  assert.equal(run(w(200, 200, 190, 180, 170, 160, 160, 160)).pieces, 4);
  assert.equal(run(w(125, 125, 12, 125, 125, 25, 125, 125)).pieces, 0);
  assert.equal(run([null, null, null, null, null]), null);
});
test('building: three numbers side by side are found among others', () => {
  const n = (v, x, y = 100) => ({ v, x, y, w: 30, h: 17 });
  assert.deepEqual(threeInARow([n(125, 300), n(136, 360), n(0, 420), n(7, 90, 300)]).map((r) => r.v), [[125, 136, 0]]);
});
test('aim: body shots score as much as headshots', () => {
  const run = (y) => { const target = { x: 0, y, w: 0.1, h: 0.24, s: 0.8, head: { x: 0, y: y - 0.1, w: 0.03, h: 0.036 } };
    return report({ game: 'cs2', frames: Array.from({ length: 150 }, (_, i) => ({ t: i / 30, dx: 0, dy: 0, ok: true, x: 0, flash: 0, target })), onsets: [], sound: 'ok', clarity: 1, detector: true, count: { shots: [1, 1.4, 1.8, 2.2, 2.6, 3, 3.4].map((t) => ({ t })), sure: 1, matched: 1 }, kills: [], start: 0, end: 5 }, { game: gameById('cs2') }).metrics; };
  const head = run(0.1), body = run(0), s = (m, id) => m.find((q) => q.id === id).score;
  for (const id of ['body', 'steady']) assert.equal(s(body, id), s(head, id));
  assert.equal(s(body, 'body'), 100);
  assert.equal(head.find((q) => q.id === 'head').big, '7');
  assert.equal(body.find((q) => q.id === 'head').score, null);
});

test('score: in a game with hitmarkers, a crosshair on the enemy is not a hit without a sign of one', () => {
  const r = report({ ...quick(200, (t) => ({ target: { x: t < 1.6 ? 0 : 0.2, y: 0, w: 0.05, h: 0.12 } })), onsets: every(12) }, { game: { marker: true } });
  assert.equal(r.hits, 0);
});

test('score: one clear hitmarker is one hit, even if the shot itself was not heard', () => {
  const flash = (t) => (t > 1.7 && t < 1.85 ? 45 : 0);
  const at = (extra) => report({ ...quick(200, (t) => ({ x: flash(t), target: { x: 0.2, y: 0, w: 0.05, h: 0.12 } })), onsets: extra }, { game: { marker: true } });
  assert.equal(at(every(12)).hits, 1);
  const far = at(every(12).filter((o) => Math.abs(o.t - 1.7) > 0.4));
  assert.equal(far.hits, 1);
});

test('damage numbers: a small number misread by one digit is still one number, lone digits are not', () => {
  const at = (list) => Array.from({ length: 20 }, (_, i) => ({ t: 1 + i / 30, fine: list[i - 8] ? [{ x: 0.1, y: -0.05 - i * 0.001, h: 0.015, v: list[i - 8], s: 0.95 }] : [] }));
  assert.deepEqual(damageNumbers(at([22, 12, 2])).length, 1);
  assert.deepEqual(damageNumbers(at([4, 4, 4, 4, 4])).length, 0);
});

test('ammo: a reload shown half way is not two shots, and a half-read number does not move a shot', () => {
  const reads = (list) => list.flatMap(([v, n]) => Array(n).fill(v)).map((v, i) => ({ t: i / 30, v, s: 0.95 }));
  assert.equal(followCount(reads([[18, 20], [8, 20], [16, 30]])).shots.length, 0);
  const r = followCount(reads([[16, 12], [15, 9], [1, 12], [13, 10], [12, 12]])).shots.map((s) => Math.round(s.t * 30));
  assert.deepEqual(r, [12, 21, 33, 43]);
});

test('track: icons, the gun and the player’s own character are not enemies', () => {
  assert.equal(plausible({ x: 0.2, y: 0.12, w: 0.06, h: 0.18 }, false), false); // hands, lower right
  assert.equal(plausible({ x: -0.15, y: 0.2, w: 0.2, h: 0.5 }, true), false); // own back in third person
  assert.equal(plausible({ x: 0.02, y: 0.02, w: 0.05, h: 0.15 }, false), true);
  // Stays put on screen while the view turns: painted on, not standing in the world.
  const frames = Array.from({ length: 40 }, (_, i) => ({ t: i / 30, dx: 0.01, dy: 0, ok: true, dets: [{ x: 0.3, y: -0.2, w: 0.04, h: 0.08, s: 0.8 }] }));
  assert.equal(solve(frames, {}).filter(Boolean).length, 0);
});

test('ranks: every score has one, and each starts where it says', () => {
  assert.deepEqual(RANKS.map((r) => r.name), ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Elite', 'Champion', 'Unreal']);
  for (const r of RANKS) { assert.equal(rankOf(r.from), r); if (r.from) assert.notEqual(rankOf(r.from - 1), r); assert.match(badge(r), /^<svg/); }
  assert.equal(rankOf(100).name, 'Unreal');
  assert.equal(rankOf(null), null);
  assert.equal(toNext(68), '2 points to Diamond');
  assert.equal(toNext(100), null);
});

test('compare: the better clip wins, close calls are a tie, and missing parts are left out', () => {
  const v = versus({ total: 60, aim: 70, move: null, track: 40 }, { total: 30, aim: 71, move: 100, track: 20 });
  assert.equal(v.best, 'a');
  assert.deepEqual(v.rows.map((r) => r.best), ['a', 'tie', null, 'a']);
  assert.deepEqual([v.a, v.b], [57, 40]);
  assert.equal(versus({ total: 50, aim: 50, move: 50, track: 50 }, { total: 51, aim: 51, move: 50, track: 50 }).best, 'tie');
  assert.equal(versus({ total: null, aim: null, move: 90, track: null }, { total: 50, aim: 50, move: 10, track: 50 }).best, null);
});

test('scores: the demo clip gives four numbers from 0 to 100', () => {
  const raw = JSON.parse(readFileSync(new URL('./demo-raw.json', import.meta.url)));
  const s = scores(report(raw, { game: { marker: true, numbers: true, view: 'first' } }));
  assert.deepEqual(Object.keys(s), ['total', 'aim', 'move', 'track']);
  for (const v of Object.values(s)) assert.ok(v === null || (Number.isInteger(v) && v >= 0 && v <= 100));
});

test('sensitivity: the numbers agree with known settings', () => {
  const near = (a, b, d = 0.15) => assert.ok(Math.abs(a - b) < d, `${a} is not ${b}`);
  // Medians of listed professionals: eDPI on the left, cm for a full turn on the right.
  near(toCm(sensGame('fortnite'), 800, 6.9), 29.8); near(toCm(sensGame('apex'), 800, 1.4), 37.1); near(toCm(sensGame('valorant'), 800, 0.2725), 59.9);
  // The usual ways to convert from CS2.
  const from = (id) => toSens(sensGame(id), 800, toCm(sensGame('cs2'), 800, 1));
  near(from('valorant'), 0.314, 0.002); near(from('marvel-rivals'), 1.257, 0.002); near(from('overwatch'), 3.333, 0.002); near(from('r6'), 3.84, 0.01); near(from('fortnite'), 3.96, 0.01);
  assert.equal(written(sensGame('fortnite'), 800, 30), '6.9%');
});

test('sensitivity: every set of answers gives something playable that helps with the problem', () => {
  let n = 0;
  for (const { id: game } of SENS) for (const current of ['vlow', 'low', 'medium', 'high', 'unknown']) for (const problem of ['shaky', 'turn', 'inconsistent', 'tracking', 'flicks']) for (const style of ['aggressive', 'defensive', 'balanced', 'sniper', 'entry']) for (const feel of ['smooth', 'fast', 'precise', 'mix']) for (const room of Object.keys(ROOM)) for (const level of ['beginner', 'intermediate', 'advanced', 'pro']) {
    const m = match({ game, current, problem, style, feel, room, level }), limit = Math.max(ROOM[room] * 2, 16);
    assert.ok(m.cm >= 12 && m.cm <= limit + 0.01 && m.cm <= 95, JSON.stringify({ game, current, cm: m.cm }));
    if (m.now && problem === 'turn') assert.ok(m.cm < m.now);
    if (m.now && problem === 'shaky' && m.now * 1.08 < limit) assert.ok(m.cm > m.now);
    n++;
  }
  assert.equal(n, SENS.length * 5 * 5 * 5 * 4 * 3 * 4);
});

test('sensitivity: the quick questions push the right way and never too far', () => {
  const base = { device: 'mouse', game: 'cs2', current: 'unknown', problem: 'tracking', style: 'balanced', feel: 'mix', room: 'large', level: 'intermediate' }, at = (more) => match({ ...base, ...more }).cm;
  for (const slow of [{ flick: 'past' }, { follow: 'ahead' }, { guns: 'far' }, { hand: 'arm' }]) assert.ok(at(slow) > at({}), JSON.stringify(slow));
  for (const fast of [{ flick: 'short' }, { follow: 'behind' }, { guns: 'close' }, { hand: 'wrist' }, { edge: 'often' }]) assert.ok(at(fast) < at({}), JSON.stringify(fast));
  for (const same of [{ flick: 'good' }, { follow: 'unsure' }, { guns: 'all' }, { hand: 'both' }, { edge: 'never' }, { since: 'months' }]) assert.equal(at(same), at({}));
  const all = at({ problem: 'shaky', style: 'sniper', feel: 'precise', flick: 'past', follow: 'ahead', guns: 'far', hand: 'arm' });
  assert.ok(all / at({}) < 1.57 && at({ problem: 'turn', style: 'entry', feel: 'fast', flick: 'short', follow: 'behind', guns: 'close', hand: 'wrist', edge: 'often' }) / at({}) > 0.63);
  const step = (since) => Math.abs(Math.log(match({ ...base, current: 'high', since }).cm / match({ ...base, current: 'high' }).now));
  assert.ok(step('days') > step('months') && step('months') > step('years'));
});

test('sensitivity: professionals move less than beginners', () => {
  const at = (level) => match({ game: 'cs2', current: 'exact', dpi: 800, sens: 2, problem: 'shaky', style: 'sniper', feel: 'precise', room: 'large', level }).cm;
  assert.ok(at('pro') < at('advanced') && at('advanced') < at('beginner'));
});

test('sensitivity: every game speaks its own numbers', () => {
  const at = (id, cm) => written(sensGame(id), 800, cm);
  assert.equal(at('roblox', 68.4), '0.042'); assert.equal(at('the-finals', 41.56), '28'); assert.equal(at('pubg', 22.86), '50'); assert.equal(at('battlefield', 33.7), '34 cm');
  assert.equal(at('tarkov', 30), '0.30'); assert.equal(at('halo', 30), '1.7');
  for (const g of SENS) {
    const rows = chart(g), dpi = dpiFor(g);
    if (g.yaw) assert.ok(Math.abs(toCm(g, dpi, toSens(g, dpi, 33)) - 33) < 1e-9, g.id);
    assert.equal(bandOf(g, g.mid).id, 'medium');
    assert.equal(new Set(rows.map((b) => span(g, dpi, b))).size, 5, g.id);
    assert.ok(g.set.length && g.set.every((name) => typeof name === 'string'));
    // One step of the setting must not be a big jump.
    if (g.yaw) assert.ok(g.mid / toCm(g, dpi, toSens(g, dpi, g.mid) + 10 ** -g.dp) < 1.12, g.id);
  }
});

test('controller: no DPI, real settings, and the right direction', () => {
  assert.deepEqual(gamesOn('mouse').length, SENS.length);
  assert.ok(!gamesOn('pad').some((g) => ['cs2', 'tarkov', 'krunker', 'tf2'].includes(g.id)));
  for (const g of gamesOn('pad')) {
    assert.equal(padValue(g, 1), g.look);
    assert.equal(bandOf(g, 1).id, 'medium', g.id);
    assert.equal(new Set(chart(g).map((b) => span(g, 0, b))).size, 5, g.id);
    for (const problem of ['shaky', 'turn', 'tracking']) for (const feel of ['smooth', 'fast', 'mix']) for (const current of ['vlow', 'low', 'medium', 'high', 'unknown']) for (const drift of ['none', 'little', 'lots', 'unsure']) {
      const a = { device: 'pad', game: g.id, current, problem, style: 'balanced', feel, drift, level: 'intermediate' }, m = match(a), rows = padSettings(g, m.cm, a);
      assert.ok(padValue(g, m.cm) >= g.step && padValue(g, m.cm) <= g.max);
      assert.ok(rows.length >= 2 && rows.every(([k, v]) => k && !/dpi/i.test(k) && v !== undefined && !/NaN|undefined/.test(v)), g.id);
    }
    const at = (problem) => match({ device: 'pad', game: g.id, current: 'unknown', problem, style: 'balanced', feel: 'mix', drift: 'none', level: 'pro' }).cm;
    assert.ok(padValue(g, at('shaky')) < padValue(g, at('turn')), g.id);
  }
  const rows = (drift) => Object.fromEntries(padSettings(gameOn('pad', 'fortnite'), 1, { drift }));
  assert.equal(rows('none')['Right stick deadzone'], '5%'); assert.equal(rows('lots')['Right stick deadzone'], '15%');
  assert.equal(rows('none')['Look horizontal speed'], '45%');
});

const blox = (more) => ({ device: 'mouse', game: 'roblox', sub: 'rivals-roblox', current: 'exact', dpi: 800, sens: 0.05, own: 50, aim: {}, turn: 'skip', problem: 'turn', when: 'both', style: 'balanced', feel: 'mix', room: 'medium', others: 'no', level: 'intermediate', ...more });
const table = (a, dpi = a.dpi ?? 800) => Object.fromEntries(mouseSettings(match(a), a, dpi).map((q) => [q.name, q]));

test('Roblox games: the game’s own sensitivity counts too', () => {
  const m = match(blox()), t = table(blox());
  assert.ok(Math.abs(m.now - 114.9) < 0.1); // 800 DPI, Roblox 0.05, Rivals 50%: half as fast as Roblox alone
  assert.deepEqual([t['Rivals sensitivity'].old, t['Rivals sensitivity'].value, t['Roblox camera sensitivity'].old], ['50%', '50%', '0.05']);
  assert.ok(+t['Roblox camera sensitivity'].value > 0.05);
  // It would have to go past 100%, so it can't be done with that one alone.
  assert.ok(match(blox({ others: 'yes' })).stuck);
  // Otherwise either one makes the same change, and only that one moves.
  const b = { sens: 0.19, own: 30 }, one = table(blox(b)), two = table(blox({ ...b, others: 'yes' }));
  assert.equal(two['Roblox camera sensitivity'].value, '0.19'); assert.equal(one['Rivals sensitivity'].value, '30%');
  const speed = (t) => parseFloat(t['Roblox camera sensitivity'].value) * parseFloat(t['Rivals sensitivity'].value);
  assert.ok(Math.abs(speed(one) / speed(two) - 1) < 0.03);
});

test('Roblox games: Rivals always gets numbers for its own settings', () => {
  for (const current of ['exact', 'low', 'medium', 'unknown']) for (const when of ['hip', 'ads', 'both']) for (const others of ['yes', 'no']) {
    const a = blox({ current, when, others });
    if (current !== 'exact') for (const k of ['dpi', 'sens', 'own', 'aim']) delete a[k];
    const mine = mouseSettings(match(a), a, 800).filter((q) => q.extra);
    assert.deepEqual(mine.map((q) => q.name), ['Rivals sensitivity', 'While aiming', 'While scoped']);
    assert.ok(mine.every((q) => /^\d+%$/.test(q.value)), JSON.stringify(mine));
  }
});

test('every game gets its own settings', () => {
  const games = [...gamesOn('mouse').filter((g) => g.id !== 'roblox'), ...bloxOn('mouse')], text = (v) => typeof v === 'string' && v && !/NaN|undefined|Infinity|null/.test(v);
  for (const g of games) for (const when of ['hip', 'ads', 'both']) {
    const a = { device: 'mouse', game: g.roblox ? 'roblox' : g.id, sub: g.roblox ? g.id : undefined, current: 'medium', problem: 'shaky', when, style: 'balanced', feel: 'mix', level: 'intermediate' }, m = match(a);
    const own = mouseSettings(m, a, 800).filter((q) => q.extra), { rows } = extras(m.g);
    assert.ok(own.length + rows.length >= (g.roblox ? 1 : 2), g.id);
    assert.ok(own.every((q) => q.value === null || /^\d/.test(q.value)), g.id);
    assert.ok(rows.every((r) => r.length === 3 && r.every(text)), g.id);
    if (!g.roblox && !['cs2', 'tf2', 'other', 'halo', 'marvel-rivals'].includes(g.id)) assert.ok(own.length && own.every((q) => q.value), g.id);
  }
  for (const g of [...gamesOn('pad'), ...bloxOn('pad')]) assert.ok(extras(g).rows.every((r) => r.every(text)));
});

test('settings that stand on their own follow the DPI', () => {
  const base = { device: 'mouse', game: 'tarkov', problem: 'tracking', when: 'both', style: 'balanced', feel: 'mix', level: 'pro' };
  const at = (a, dpi) => +mouseSettings(match(a), a, dpi).find((q) => q.name === 'Aiming sensitivity').value;
  assert.ok(Math.abs(at({ ...base, current: 'medium' }, 400) / at({ ...base, current: 'medium' }, 800) - 2) < 0.1);
  const mine = { ...base, current: 'exact', dpi: 800, sens: 0.3, aim: { ads: 0.4 } };
  assert.ok(Math.abs(at(mine, 400) / at(mine, 800) - 2) < 0.1);
});

test('Roblox games: a turn made with the mouse beats a scale nobody knows', () => {
  for (const g of bloxOn('mouse')) for (const own of g.own ? [0.3, 10, 50] : [undefined]) for (const others of ['yes', 'no']) {
    const a = blox({ sub: g.id, sens: 0.2, own, turn: 'cm', cm: 20, problem: 'shaky', others }), m = match(a), t = table(a), now = (name) => parseFloat(t[name].value) / parseFloat(t[name].old);
    assert.equal(m.now, 20); assert.ok(m.cm > 20 && !m.guess, g.id);
    const total = now('Roblox camera sensitivity') * (g.own ? now(g.own.name) : 1);
    assert.ok(Math.abs(total / (20 / m.cm) - 1) < 0.07, `${g.id} ${own} ${total}`);
  }
  // Without one, a rough length stands in, and with neither it says it is guessing.
  assert.equal(match(blox({ sub: 'hypershot', own: 10, turn: 'board' })).now, LENGTHS.board);
  assert.ok(match(blox({ sub: 'hypershot', own: 10 })).guess);
  assert.equal(match(blox({ game: 'other', sub: undefined, own: undefined, sens: 12, turn: 'cm', cm: 20 })).now, 20);
});

test('sensitivity: the aiming setting changes when aiming is what goes wrong', () => {
  const val = (more) => table(blox({ game: 'valorant', sub: undefined, own: undefined, sens: 0.3, aim: { scope: 1 }, problem: 'shaky', level: 'beginner', ...more }));
  const main = 'Sensitivity: aim', scope = 'Scoped sensitivity multiplier';
  assert.ok(+val({ when: 'ads' })[scope].value < 1); assert.equal(+val({ when: 'both' })[scope].value, 1);
  assert.ok(+val({ when: 'both' })[main].value < +val({ when: 'ads' })[main].value);
  // Every game, every way to answer: always something to type, never nonsense.
  for (const g of [...gamesOn('mouse').map((q) => ({ game: q.id })), ...bloxOn('mouse').map((q) => ({ game: 'roblox', sub: q.id }))]) for (const current of ['exact', 'low', 'unknown']) for (const problem of ['shaky', 'turn', 'flicks', 'tracking']) for (const when of ['hip', 'ads', 'both']) for (const others of ['yes', 'no']) {
    const a = blox({ ...g, current, problem, when, others, aim: { ads: 0.8, scope: 0.7 }, sens: 0.3, own: g.sub ? 40 : undefined, turn: 'paper' });
    if (current !== 'exact') for (const k of ['dpi', 'sens', 'own', 'aim']) delete a[k];
    const rows = mouseSettings(match(a), a, 800);
    assert.ok(rows.length >= 2 && rows.every((q) => q.name && (q.value === null || /^\d/.test(q.value)) && !/NaN|undefined|Infinity/.test(q.old + q.value)), JSON.stringify([a, rows]));
  }
});

test('sensitivity: slides made with the mouse', () => {
  assert.ok(Math.abs(toDesk(8000, 800) - 25.4) < 1e-9);
  // Rivals has a scale, so a slide a little off the numbers doesn't change anything, and one far off does.
  assert.ok(Math.abs(match(blox({ sens: 0.1, own: 100, turn: 'cm', cm: 33 })).now - 28.7) < 0.1);
  assert.equal(match(blox({ sens: 0.1, own: 100, turn: 'cm', cm: 45 })).now, 45);
});

test('grip: finds the softest hold that is steady', () => {
  // A hand that drifts slowly off the dot is not shaking. One that wobbles eight times a second is.
  const hand = (shake) => Array.from({ length: 270 }, (_, i) => [i / 60, 20 * Math.sin(i / 90) + shake * Math.sin((i / 60) * 50), 8 + shake * Math.cos((i / 60) * 47)]);
  assert.ok(wobble(hand(0)) < 0.5); assert.ok(Math.abs(wobble(hand(3)) - 3) < 0.6); assert.ok(wobble(hand(6)) > 1.8 * wobble(hand(3)));
  assert.equal(wobble(hand(3).slice(0, 10)), null);
  assert.ok(!tooHard([2, 3])); assert.ok(tooHard([3, 2, 2.6])); assert.ok(!tooHard([3, 2.2, 2]));
  assert.deepEqual(bestGrip([4, 2.1, 2, 3]), { grip: 2, same: false });
  assert.deepEqual(bestGrip([2, 2.1, 2.05, 2.1]), { grip: 2, same: true });
  assert.equal(bestGrip([5, 4, 3, 2]).grip, GRIPS.length);
  assert.ok(paceOf('valorant').speed < paceOf('fortnite').speed); assert.match(GRIP('valorant', 'Valorant'), /In Valorant .* slowly/); assert.match(GRIP('fortnite', 'Fortnite'), /In Fortnite .* fast/);
});

test('crosshair: every game gets one, and it follows the answers', () => {
  const all = [...gamesOn('mouse').map((q) => gameOn('mouse', q.id)), ...bloxOn('mouse').map((q) => gameOn('mouse', q.id)), ...gamesOn('pad').map((q) => gameOn('pad', q.id))];
  for (const g of all) for (const problem of ['shaky', 'turn', 'inconsistent', 'tracking', 'flicks']) for (const colour of [undefined, ...COLOURS.map((c) => c[0])]) {
    const c = crosshair(g, { problem, colour });
    assert.ok(c.shape.name && (c.where || c.note || c.can === 'maybe') && c.rows.every((r) => r.length === 2 && r.every((v) => typeof v === 'string' && v)), g.id);
    assert.ok(!/NaN|undefined/.test(drawCrosshair(c) + c.code));
  }
  const val = (a) => crosshair(gameOn('mouse', 'valorant'), a).code;
  assert.equal(val({ problem: 'turn' }), '0;P;c;5;h;0;0t;2;0l;2;0o;1;0a;1;0m;0;0f;0;1b;0');
  assert.equal(val({ problem: 'shaky' }), '0;P;c;0;o;1;0t;1;0l;4;0o;2;0a;1;0m;0;0f;0;1b;0');
  assert.equal(val({ shape: 'dot', colour: 'green' }), '0;P;c;1;o;1;d;1;z;3;0b;0;1b;0');
  assert.equal(crosshair(gameOn('mouse', 'fortnite'), {}).rows.length, 0);
  const cs = crosshair(gameOn('mouse', 'cs2'), { problem: 'flicks', shape: 'zywoo', colour: 'pink' });
  assert.equal(cs.best, 'donk'); assert.equal(cs.shape.id, 'zywoo'); assert.equal(cs.steps.length, 3);
  assert.equal(cs.code, 'cl_crosshairstyle 4; cl_crosshair_length 3; cl_crosshair_thickness 2; cl_crosshair_gap 2; cl_crosshairdot 0; cl_crosshair_drawoutline 0; cl_crosshaircolor 5; cl_crosshaircolor_r 255; cl_crosshaircolor_g 64; cl_crosshaircolor_b 255');
  // A code only for the Marvel Rivals crosshair that has one, and every recommendation is in its own list.
  const mr = (shape) => crosshair(gameOn('mouse', 'marvel-rivals'), { shape });
  assert.ok(mr('dot').code && mr('dot').steps); assert.equal(mr('thin').code, null); assert.equal(mr('thin').steps, null);
  for (const g of all) for (const a of [{ problem: 'flicks' }, { guns: 'close' }, { guns: 'far' }, { follow: 'behind' }, {}]) { const c = crosshair(g, a); assert.ok(c.list.some((q) => q.id === c.best), g.id); }
});

const look = (f) => ({ ...f, looked: true, dets: [f.target] });
// A pretend player: every second an enemy stands 0.3 to one side, and the turn towards them ends at land (1 is right on them).
const flicker = (lands) => lands.flatMap((land, n) => { const way = n % 2 ? -1 : 1; let left = 0.3 * way; return Array.from({ length: 30 }, (_, i) => { const dx = i >= 10 && i < 14 ? (0.3 * way * land) / 4 : 0; left -= dx; return look({ t: n + i / 30, ok: true, dx, dy: 0, target: { id: n, x: left, y: 0, w: 0.06, h: 0.15 } }); }); });
// Enemies run to the right at 0.4 a second and the crosshair keeps up, off by lag all the time.
const runner = (lag) => [0, 1, 2, 3].flatMap((n) => Array.from({ length: 30 }, (_, i) => look({ t: n * 2 + i / 30, ok: true, dx: 0.4 / 30, dy: 0, target: { id: n, x: lag, y: 0, w: 0.06, h: 0.15 } })));
const nothing = { metrics: [], shots: [] };

test('clip: tells which way flicks and following go wrong', () => {
  const flick = (...lands) => readAim(flicker(lands), nothing).flick;
  assert.deepEqual(flicksAt(flicker([1, 1.4, 0.6])).map((q) => q.end), ['good', 'past', 'short']);
  assert.equal(flick(1.4, 1.3, 1.5, 1, 1.4).id, 'past'); assert.match(flick(1.4, 1.3, 1.5, 1, 1.4).text, /went past the enemy on 4 of 5/);
  assert.equal(flick(0.6, 0.7, 1, 0.6, 1).id, 'short'); assert.equal(flick(1, 1, 1, 1, 1.4).id, 'good');
  assert.deepEqual(flicksAt(flicker([2.5, 0.3])), []); // meant for something else
  assert.deepEqual(flicksAt(flicker([1.4, 1.4]).map((f) => ({ ...f, dets: [] }))), []); // the enemy's place was only worked out
  const late = (land) => flicker([land]).map((f, i) => (i < 12 ? { ...f, target: null, dets: [] } : i > 16 ? look({ ...f, target: { ...f.target, x: 0 } }) : f)); // comes into view during the turn
  assert.deepEqual([flicksAt(late(1.4))[0].end, flicksAt(late(0.6))[0].end], ['past', 'short']);
  assert.equal(flick(1.4, 1.4), null); assert.equal(flick(1.4, 0.6, 1.4, 0.6, 1.4, 0.6), null); // too few, or both ways
  const follow = (lag) => readAim(runner(lag), nothing).follow?.id;
  assert.equal(followsAt(runner(0)).length > 60, true);
  assert.equal(follow(0.06), 'behind'); assert.equal(follow(-0.06), 'ahead'); assert.equal(follow(0.01), 'good');
  assert.equal(readAim(runner(0.06).slice(0, 30), nothing).follow, null);
  assert.equal(readAim(runner(0.06), nothing).problem.id, 'tracking'); assert.equal(readAim(flicker([1.4, 1.4, 1.4, 1.4]), nothing).problem.id, 'flicks');
  assert.deepEqual(Object.values(readAim([{ t: 0, ok: false, dx: 0, dy: 0 }], nothing)).slice(0, 4), [null, null, null, null]);
});

test('sensitivity: what a clip shows moves the result the right way', () => {
  const at = (more) => match(blox({ game: 'valorant', sub: undefined, own: undefined, sens: 0.3, problem: 'flicks', ...more }));
  const past = at({ flick: 'past', saw: { flick: 'You went past the enemy on 6 of 9 flicks.' } }), short = at({ flick: 'short', saw: { flick: 'x' } });
  assert.ok(past.cm > past.now && short.cm < short.now);
  assert.ok(past.cm >= at({ flick: 'past' }).cm);
  const said = past.reasons.find((q) => /6 of 9/.test(q.text)); assert.equal(said.way, 'Slower');
  assert.ok(!past.reasons.some((q) => /both ends/.test(q.text)));
});
