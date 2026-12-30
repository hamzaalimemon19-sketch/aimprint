// Plays the clip once and measures every frame. Nothing leaves the browser.
// The page only copies small pictures out of the clip; workers do the thinking. Frames wait in
// a short queue, so none are skipped on a slow device: the clip simply pauses until it catches up.
import { findJumps, abilitiesUsed, piecesBuilt, SLOTS, SLOTS_W, SLOTS_H, MATS, MATS_W, MATS_H } from './moves.js';
import { toMono, findOnsets, rateOnsets, clarity } from './audio.js';
import { MOTION_W, MOTION_H, MARK, MARK_SIDE } from './vision.js';
import { solve } from './track.js';
import { NUM_W, NUM_H, NUM_PX, NUM_UP } from './numbers.js';
import { HUD_H, HUD_PX, HUD_LOW, AMMO_W, AMMO_H, FEED, FEED_W, FEED_H, BANNER, BANNER_W, BANNER_H, findCounters, chooseCounter, followCount, patch, newKills, newBanners } from './hud.js';
import { guessGame, knows, knownCounter, readKnown } from './known.js';
import { gameById } from './games.js';

const ZOOM = 0.5, WIDE = 0.95; // side of the two looks around the crosshair, in screen heights
const DET = 416;
const STEP = 1 / 30;
const AHEAD = 7; // the picture on screen runs this many frames late, so its box is already settled

const here = import.meta.url;
const cores = navigator.hardwareConcurrency || 4;
const small = matchMedia('(pointer: coarse)').matches || (navigator.deviceMemory ?? 8) <= 3;

/* ---------- workers ---------- */
function start(url, opts) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL(url, here), opts), late = setTimeout(() => { w.terminate(); reject(new Error('Worker took too long')); }, 45000);
    w.onmessage = ({ data }) => { clearTimeout(late); data.ready ? resolve(w) : (w.terminate(), reject(new Error(data.failed))); };
    w.onerror = (e) => { clearTimeout(late); w.terminate(); reject(new Error(e.message || 'Worker was blocked')); };
  });
}
const addScript = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL(src, here).href; s.onload = ok; s.onerror = () => no(new Error(`Could not load ${src}`)); document.head.append(s); });

function pool(workers) {
  const calls = new Map();
  let id = 0;
  const load = workers.map(() => 0);
  workers.forEach((w, i) => { w.onmessage = ({ data }) => { load[i]--; calls.get(data.id)?.(data); calls.delete(data.id); }; });
  return (msg) => new Promise((resolve) => {
    const i = load.indexOf(Math.min(...load));
    load[i]++;
    calls.set(++id, resolve);
    workers[i].postMessage({ ...msg, id }, Object.values(msg).filter((v) => typeof ImageBitmap === 'function' && v instanceof ImageBitmap));
  });
}

let finderPromise, signalPromise, readerPromise;
/** Loads the enemy finder once. Resolves to null only where it truly cannot run. */
export function loadDetector() {
  finderPromise ??= (async () => {
    try {
      const first = await start('detect-worker.js');
      const more = small || cores < 4 ? [] : await Promise.allSettled([start('detect-worker.js'), ...(cores >= 10 ? [start('detect-worker.js')] : [])]);
      return pool([first, ...more.filter((r) => r.status === 'fulfilled').map((r) => r.value)]);
    } catch (e) { console.warn('Background worker unavailable, using the page instead:', e.message); }
    try {
      await addScript('../vendor/ort.wasm.min.js');
      await addScript('detect-core.js');
      const find = await self.makeEnemyFinder(here, self.ort);
      return async (d) => { const boxes = await find(d.zoom, d.zoomCrop, d.wide, d.wideCrop, d.third); d.zoom.close?.(); d.wide?.close?.(); return { boxes }; };
    } catch (e) { console.warn('Enemy finder unavailable:', e.message); return null; }
  })();
  return finderPromise;
}
function loadSignals() {
  signalPromise ??= start('signals-worker.js', { type: 'module' }).then((w) => { const call = pool([w]); return () => async (m) => (await call(m)).f; })
    .catch(async () => { const { makeSignals } = await import('./signals.js'); return () => { const read = makeSignals(); return async (m) => read(m); }; });
  return signalPromise;
}

function loadReader() {
  readerPromise ??= start('read-worker.js', { type: 'module' }).then((w) => { const call = pool([w]); return async (m) => (await call(m)).out; })
    .catch(async () => { const { makeReader } = await import('./read.js'), read = makeReader(); return async (m) => read(m); });
  return readerPromise;
}

/* ---------- sound ---------- */
async function readAudio(blob, from, to) {
  try {
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const buf = await new Ctx(1, 1, 44100).decodeAudioData(await blob.arrayBuffer());
    const x = toMono(Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c).subarray(Math.floor(from * buf.sampleRate), Math.ceil(to * buf.sampleRate))));
    let peak = 0;
    for (let i = 0; i < x.length; i += 7) peak = Math.max(peak, Math.abs(x[i]));
    if (peak < 0.004) return { onsets: [], state: 'silent', clarity: 0 };
    const onsets = rateOnsets(findOnsets(x, buf.sampleRate)).map((o) => ({ t: o.t + from, p: o.p, rise: o.rise, l: o.level }));
    return { onsets, state: 'ok', clarity: clarity(onsets) };
  } catch (e) {
    console.warn('No readable sound', e);
    return { onsets: [], state: 'none', clarity: 0 };
  }
}

/* ---------- the picture inside the clip ---------- */
/** Finds black bars around the game, so the crosshair is looked for in the right place. */
export async function findPicture(video) {
  const W = 192, H = Math.max(2, Math.round((W * video.videoHeight) / video.videoWidth));
  const g = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true });
  const rows = new Float32Array(H), cols = new Float32Array(W);
  for (const u of [0.15, 0.4, 0.65, 0.85]) {
    await seek(video, video.duration * u);
    g.drawImage(video, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, v = Math.max(d[i], d[i + 1], d[i + 2]) > 26 ? 1 : 0;
      rows[y] += v / W / 4; cols[x] += v / H / 4;
    }
  }
  await seek(video, 0);
  const span = (a) => { let p = 0, q = a.length - 1; while (p < q && a[p] < 0.02) p++; while (q > p && a[q] < 0.02) q--; return [p / a.length, (q + 1) / a.length]; };
  const [x0, x1] = span(cols), [y0, y1] = span(rows);
  const r = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  // A dark scene is not a black bar: real bars come in matching pairs and leave most of the picture.
  const pair = (a, b) => Math.abs(a - b) < 0.03;
  if (r.w < 0.3 || !pair(x0, 1 - x1)) { r.x = 0; r.w = 1; }
  if (r.h < 0.25 || !pair(y0, 1 - y1)) { r.y = 0; r.h = 1; }
  return r;
}
export function seek(video, t) {
  return new Promise((ok) => {
    if (Math.abs(video.currentTime - t) < 0.005 && video.readyState >= 2) return ok();
    video.addEventListener('seeked', ok, { once: true });
    video.currentTime = t;
  });
}

/* ---------- the measuring run ---------- */
/**
 * opt: { start, end, game: the player's pick from games.js, or null to work it out, rect, aim:{x,y}, ammoBox, signal, screen:<canvas> }
 * rect and aim are fractions of the video. onStage(text), onShow({done, box, frame, shotsHeard, onTarget})
 */
export async function analyze(video, blob, opt, { onStage, onShow }) {
  const { start: from, end: to, signal } = opt;
  const stop = () => { if (signal?.aborted) throw new DOMException('Stopped', 'AbortError'); };
  onStage('Listening for gunshots');
  const [sound, find, newSignals, readScreen] = await Promise.all([readAudio(blob, from, to), loadDetector(), loadSignals(), loadReader()]);
  stop();
  const read = newSignals();

  const VW = video.videoWidth, VH = video.videoHeight;
  const R = { x: opt.rect.x * VW, y: opt.rect.y * VH, w: opt.rect.w * VW, h: opt.rect.h * VH };
  const H = R.h, ax = opt.aim.x * VW, ay = opt.aim.y * VH;
  let game = opt.game ?? gameById('other'), third = game.view === 'third', guess = null;
  const likely = sound.onsets.filter((o) => o.p > 0.3).map((o) => o.t);

  // Reused boards for cutting pictures out of the clip.
  const boards = {};
  const cut = (name, w, h, x, y, sw, sh) => {
    const offs = typeof OffscreenCanvas === 'function';
    const b = boards[name] ??= (() => { const c = offs ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }); return { c, g: c.getContext('2d', { alpha: false }) }; })();
    b.g.fillStyle = '#000';
    if (x < 0 || y < 0 || x + sw > VW || y + sh > VH) b.g.fillRect(0, 0, w, h);
    b.g.drawImage(video, x, y, sw, sh, 0, 0, w, h);
    if (offs) return b.c.transferToImageBitmap();
    const copy = Object.assign(document.createElement('canvas'), { width: w, height: h });
    copy.getContext('2d').drawImage(b.c, 0, 0);
    return copy;
  };
  const square = (name, size, side) => cut(name, size, size, ax - (side * H) / 2, ay - (side * H) / 2, side * H, side * H);

  // Look at the bottom of the screen at a few moments, mostly around shots, to find the ammo counter.
  onStage('Working out your game');
  const places = [], seenLooks = [];
  if (opt.ammoBox) places.push({ x: opt.ammoBox.x * VW, y: opt.ammoBox.y * VH, w: opt.ammoBox.w * VW, h: opt.ammoBox.h * VH, size: null });
  {
    const strip = Math.round((R.w / H) * HUD_PX), looks = seenLooks;
    for (const t of lookTimes(likely, from, to)) {
      await seek(video, t); stop();
      looks.push({ t, bars: false, nums: [], ...(await readScreen({ kind: 'strip', w: strip, pic: cut('strip', strip, HUD_H, R.x, R.y + H * (1 - HUD_LOW), R.w, H * HUD_LOW) })) });
    }
    // The screen layout gives some games away. That beats the player's pick, which may be left over from last time.
    guess = opt.isDemo ? null : guessGame(looks, R.w / H);
    if (guess) game = gameById(guess.id);
    if (guess || opt.game) third = game.view === 'third';
    else if (find) { // nothing to go by: a big figure standing in the same spot all along is the player's own
      const own = [];
      for (const t of lookTimes([], from, to).filter((_, i) => i % 3 === 0)) {
        await seek(video, t); stop();
        const r = await find({ zoom: square('wide', DET, WIDE), zoomCrop: WIDE, wideCrop: WIDE, third: false });
        own.push(r.boxes.some((b) => b.s > 0.35 && b.h > 0.3 && b.y > 0.02 && Math.abs(b.x) < 0.45));
      }
      third = own.filter(Boolean).length > own.length * 0.6;
    }
    const spot = knows(game.id) && !opt.ammoBox ? knownCounter(game.id, looks, R.w / H, patch) : null;
    for (const p of spot && (guess || spot.seen > 2) ? [spot, ...findCounters(looks, small ? 1 : 2)] : findCounters(looks, small ? 2 : 3)) places.push({ x: R.x + p.x * H, y: R.y + (1 - HUD_LOW + p.y) * H, w: p.w * H, h: p.h * H, size: p.size, known: p.known, items: p.items });
  }

  const showW = Math.min(960, VW), showH = Math.round((showW * VH) / VW);
  opt.screen.width = showW; opt.screen.height = showH;
  const screen = opt.screen.getContext('2d', { alpha: false });

  const frames = []; // in order; .done once every measurement is in
  let waiting = 0, looks = 0, lastLook = -9, lastSeen = -9, lastMats = -9, lastSlots = -9;

  const grab = (t) => {
    const f = { t, dets: null, looked: false, done: false, pic: cut('show', showW, showH, 0, 0, VW, VH) };
    frames.push(f);
    waiting++;
    const jobs = [read({
      t,
      view: cut('view', MOTION_W, MOTION_H, R.x, R.y, R.w, R.h),
      mark: square('mark', MARK, MARK_SIDE),
      ammo: opt.ammoBox ? cut('ammo', 64, 32, opt.ammoBox.x * VW, opt.ammoBox.y * VH, opt.ammoBox.w * VW, opt.ammoBox.h * VH) : undefined,
    }).then((m) => Object.assign(f, m))];
    // Damage numbers only matter around a shot: just before it, to know what was already on screen, and a while after.
    if (game.numbers && (!likely.length || likely.some((s) => t - s > -0.25 && t - s < 1.1))) {
      const w = (NUM_W / NUM_PX) * H, h = (NUM_H / NUM_PX) * H;
      jobs.push(readScreen({ kind: 'numbers', pic: cut('nums', NUM_W, NUM_H, ax - w / 2, ay - h * NUM_UP, w, h) }).then((r) => { f.nums = r ?? []; }));
    }
    f.ammoReads = places.map(() => null);
    places.forEach((p, i) => jobs.push(readScreen({ kind: 'ammo', size: p.size, fixed: p.known, pic: cut('count', AMMO_W, AMMO_H, p.x, p.y, p.w, p.h) }).then((r) => { f.ammoReads[i] = r; })));
    if (game.id === 'fortnite' && !opt.isDemo) jobs.push(readScreen({ kind: 'banner', pic: cut('banner', BANNER_W, BANNER_H, R.x + R.w / 2 - (BANNER.w / 2) * H, R.y + BANNER.up * H, BANNER.w * H, BANNER.h * H) }).then((r) => { f.banner = !!r; }));
    if (game.id === 'fortnite' && !opt.isDemo && t - lastMats > 0.14) { lastMats = t; jobs.push(readScreen({ kind: 'mats', pic: cut('mats', MATS_W, MATS_H, R.x + R.w - MATS.w * H, R.y + MATS.y * H, MATS.w * H, MATS.h * H) }).then((r) => { f.mats = r ?? []; })); }
    if (game.id === 'valorant' && t - lastSlots > 0.09) { lastSlots = t; jobs.push(readScreen({ kind: 'slots', pic: cut('slots', SLOTS_W, SLOTS_H, R.x + R.w / 2 - (SLOTS.w / 2) * H, R.y + SLOTS.y * H, SLOTS.w * H, SLOTS.h * H) }).then((r) => { f.slots = r; })); }
    if (game.feed && frames.length % 2) jobs.push(readScreen({ kind: 'feed', colour: game.feed, pic: cut('feed', FEED_W, FEED_H, R.x + R.w - FEED.x * H, R.y + FEED.y * H, FEED.w * H, FEED.h * H) }).then((r) => { f.feed = r ?? []; }));
    const busy = likely.some((s) => t - s > -0.35 && t - s < 0.3);
    if (find && (busy || t - lastSeen < 0.3 || t - lastLook > 0.08)) {
      lastLook = t; f.looked = true;
      const wide = ++looks % 3 === 0 || t - lastSeen > 0.2;
      jobs.push(find({ zoom: square('zoom', DET, ZOOM), zoomCrop: ZOOM, wide: wide ? square('wide', DET, WIDE) : undefined, wideCrop: WIDE, third })
        .then((r) => { f.dets = r.boxes; if (r.boxes.some((b) => b.s > 0.3)) lastSeen = Math.max(lastSeen, t); }));
    }
    Promise.all(jobs).then(() => { f.done = true; waiting--; }, (e) => { console.warn(e); f.done = true; waiting--; });
  };

  video.muted = true;
  video.pause();
  await seek(video, from);
  stop();
  onStage('Watching your aim');

  await new Promise((resolve, reject) => {
    let over = false, last = -1, ended = false, idle = 0, before = -1;
    let shown = -1, solved = 0, boxes = [], settled = 0, clock = null, lastTick = 0, rate = 0.8;
    let box = null, fade = 0, on = 0, faced = 0, paused = false;
    const limit = small ? 8 : 16;

    const finish = (err) => {
      if (over) return;
      over = true;
      clearInterval(guard);
      video.pause(); video.playbackRate = 1;
      video.removeEventListener('ended', atEnd);
      for (const f of frames) { f.pic?.close?.(); f.pic = null; }
      err ? reject(err) : resolve();
    };
    const atEnd = () => { ended = true; };
    video.addEventListener('ended', atEnd);
    signal?.addEventListener('abort', () => finish(new DOMException('Stopped', 'AbortError')), { once: true });

    const next = () => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback((_, m) => take(m.mediaTime)) : requestAnimationFrame(() => take(video.currentTime)));
    const take = (t) => {
      if (over || ended) return;
      try {
        if (t >= to) { ended = true; video.pause(); return; }
        if (t >= from - 0.001 && t - last > STEP * 0.75) { last = t; grab(t); }
        // Too much waiting: hold the clip here until the workers catch up.
        if (waiting > limit) { paused = true; video.pause(); }
        next();
      } catch (e) { finish(e); }
    };

    const paint = (now) => {
      if (over) return;
      const dt = Math.min(0.1, (now - lastTick) / 1000 || 0);
      lastTick = now;
      while (settled < frames.length && frames[settled].done) settled++;
      if (paused && waiting < limit * 0.4 && !ended) { paused = false; video.play().catch(() => {}); }

      // Settle the boxes for the newest stretch of clip.
      if (settled - solved >= 4 || (ended && settled > solved)) {
        const a = Math.max(0, settled - 60), part = solve(frames.slice(a, settled), { third });
        const keep = Math.max(a, shown);
        part.forEach((b, i) => { if (a + i >= keep) boxes[a + i] = b; });
        solved = settled;
      }

      // Play the picture back evenly, a few frames behind the measuring.
      const ready = ended && !waiting ? frames.length - 1 : settled - AHEAD;
      if (ready >= 0) {
        clock ??= frames[0].t;
        const spare = frames[ready].t - clock;
        rate += (Math.max(0.05, Math.min(3, spare * 2.4)) - rate) * 0.06;
        clock = Math.min(frames[ready].t, clock + dt * rate);
        let i = Math.max(0, shown);
        while (i < ready && frames[i + 1].t <= clock) { frames[i].pic?.close?.(); frames[i].pic = null; i++; }
        const f = frames[i];
        if (i !== shown || !f.drawn) {
          if (i !== shown && boxes[i]) { faced++; if (Math.abs(boxes[i].x) <= boxes[i].w / 2 && Math.abs(boxes[i].y) <= boxes[i].h / 2) on++; }
          shown = i; f.drawn = true;
        }
        if (f.pic) screen.drawImage(f.pic, 0, 0);
        // Glide between frames, and fade in and out rather than blink.
        const b = boxes[i];
        fade = Math.max(0, Math.min(1, fade + (b ? dt * 9 : -dt * 6)));
        if (b) {
          const e = !box || box.id !== b.id ? 1 : 1 - Math.exp(-dt * 20), slide = (p, q) => ({ x: mix(p?.x, q.x, e), y: mix(p?.y, q.y, e), w: mix(p?.w, q.w, e), h: mix(p?.h, q.h, e) });
          box = { id: b.id, ...slide(box, b), head: b.head ? slide(box?.head, b.head) : null };
        } else if (!fade) box = null;
        onShow({ done: (f.t - from) / (to - from), t: f.t, box, fade, shots: likely.filter((s) => s <= f.t).length, pulse: likely.reduce((m, s) => (f.t >= s && f.t - s < 0.12 ? Math.max(m, 1 - (f.t - s) / 0.12) : m), 0), onTarget: faced > 5 ? on / faced : null });
        if (ended && !waiting && shown === frames.length - 1) return finish();
        if (ended && !waiting) rate = Math.max(rate, 2.5);
      } else if (ended && !waiting) return finish();
      requestAnimationFrame(paint);
    };

    // Browsers stop hidden tabs. Carry on when the player comes back, and never hang.
    const guard = setInterval(() => {
      if (document.hidden) return;
      if (!paused && !ended && video.paused) video.play().catch(() => {});
      idle = last === before && !ended && !paused ? idle + 1 : 0;
      before = last;
      if (idle > 24) { if (frames.length > 10) ended = true; else finish(new Error('The clip would not play')); }
    }, 500);

    video.playbackRate = small ? 0.7 : 1;
    next();
    requestAnimationFrame(paint);
    video.play().catch(finish);
  });

  const boxes = solve(frames, { third });
  const reads = places.map((_, i) => frames.map((f) => ({ t: f.t, v: f.ammoReads[i]?.v ?? null, s: f.ammoReads[i]?.s ?? 0 }))), k = places.findIndex((p) => p.known);
  const known = k < 0 ? null : readKnown(places[k], followCount(reads[k]));
  const count = known ? { ...known, which: k } : chooseCounter(reads, sound.onsets, sound.state);
  const kills = game.id === 'fortnite' ? newBanners(frames.filter((f) => f.banner !== undefined).map((f) => ({ t: f.t, on: f.banner }))) : newKills(frames.filter((f) => f.feed).map((f) => ({ t: f.t, rows: f.feed })));
  const jumps = findJumps(frames), abilities = game.id === 'valorant' ? abilitiesUsed(frames.filter((f) => f.slots).map((f) => ({ t: f.t, bars: f.slots }))) : null;
  const builds = game.id === 'fortnite' ? piecesBuilt(frames.filter((f) => f.mats).map((f) => ({ t: f.t, rows: f.mats }))) : null;
  frames.forEach((f, i) => { f.target = boxes[i]; if (count) { f.left = count.counts[i]; f.read = !!f.ammoReads[count.which]; } if (!opt.keep) { delete f.dets; delete f.ammoReads; delete f.feed; delete f.banner; delete f.mats; delete f.slots; } delete f.pic; delete f.done; delete f.drawn; });
  return { ...(opt.keep && { reads, places, looked: seenLooks }), frames, onsets: sound.onsets, sound: sound.state, clarity: sound.clarity, usedAmmo: !!opt.ammoBox, count: count && { shots: count.shots, sure: count.sure, matched: count.matched, known: !!count.known }, kills, jumps, abilities, builds, game: guess?.id ?? null, third, detector: !!find, start: from, end: to };
}

/** Moments worth a look for the ammo counter: just before and after bursts, and spread over the clip. */
function lookTimes(likely, from, to) {
  const want = [], len = to - from, most = small ? 13 : 20, even = small ? 6 : 9;
  for (let i = 0; i < even; i++) want.push(from + (len * (i + 0.5)) / even);
  const step = Math.max(1, Math.ceil(likely.length / (most - even)));
  for (let i = 0; i < likely.length; i += step) want.push(likely[i] + 0.12);
  return want.filter((t) => t >= from && t < to - 0.05).sort((a, b) => a - b).filter((t, i, a) => !i || t - a[i - 1] > 0.08).slice(0, most + 2);
}

const mix = (a, b, e) => (a === undefined ? b : a + (b - a) * e);
