// Plays the clip once and measures every frame. Nothing leaves the browser.
// The page only copies small pictures out of the clip; workers do the thinking. Frames wait in
// a short queue: the clip pauses until it catches up. Every picture comes with its own time, and frames the player skips on a busy
// device are fetched one by one, so the same clip gives the same answer everywhere.
import { findJumps, abilitiesUsed, piecesBuilt, SLOTS, SLOTS_W, SLOTS_H, MATS, MATS_W, MATS_H } from './moves.js';
import { toMono, findOnsets, rateOnsets, clarity } from './audio.js';
import { MOTION_W, MOTION_H, MARK, MARK_SIDE } from './vision.js';
import { solve, plausible } from './track.js';
import { NUM_W, NUM_H, NUM_PX, NUM_UP, FINE } from './numbers.js';
import { HUD_H, HUD_PX, HUD_LOW, AMMO_W, AMMO_H, FEED, FEED_W, FEED_H, BANNER, BANNER_W, BANNER_H, findCounters, chooseCounter, followCount, patch, newKills, newBanners } from './hud.js';
import { guessGame, knows, knownCounter, readKnown } from './known.js';
import { gameById } from './games.js';

const ZOOM = 0.5, WIDE = 0.95; // side of the two looks around the crosshair, in screen heights
const DET = 416;
const STEP = 1 / 30;
const AHEAD = 7; // a picture is shown once this many later frames are measured, so its box is already settled
const EVERY = 900; // milliseconds between pictures. Showing every frame would take the time the measuring needs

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
/** Loads a clip into a video element and returns where the game picture sits in it. Throws if the browser can't play it. */
export async function openVideo(video, url) {
  try {
    await new Promise((ok, no) => {
      video.onloadeddata = ok;
      video.onerror = () => no(new Error('format'));
      video.src = url;
      video.load();
    });
    if (!Number.isFinite(video.duration)) { // recordings from some tools have no length written in them
      await new Promise((ok) => { video.onseeked = ok; video.currentTime = 1e7; });
      await new Promise((ok) => { video.onseeked = ok; video.currentTime = 0; });
    }
    if (!video.videoWidth) throw new Error('format');
  } finally { video.onloadeddata = video.onerror = video.onseeked = null; }
  return findPicture(video).catch(() => ({ x: 0, y: 0, w: 1, h: 1 }));
}
export function seek(video, t) {
  return new Promise((ok) => {
    if (Math.abs(video.currentTime - t) < 0.005 && video.readyState >= 2) return ok();
    video.addEventListener('seeked', ok, { once: true });
    video.currentTime = t;
  });
}

/**
 * The picture on show together with its own time, held still while it is cut up. The video element moves on by itself, so
 * asking it for the time first and the picture after can give two different frames. Null where the browser can't do it.
 */
function hold(video) {
  if (typeof VideoFrame !== 'function') return null;
  try {
    const f = new VideoFrame(video);
    if (f.displayWidth === video.videoWidth && f.displayHeight === video.videoHeight && Math.abs(f.timestamp / 1e6 - video.currentTime) < 0.5) return f;
    f.close();
  } catch { /* protected or not ready */ }
  return null;
}
/** Goes to one moment and says which frame is really there, as { t, pic }. t is null when the browser won't tell. */
async function visit(video, t) {
  let at = null;
  const call = video.requestVideoFrameCallback?.((_, m) => { at = m.mediaTime; });
  await new Promise((ok) => { video.addEventListener('seeked', ok, { once: true }); video.currentTime = t; });
  const pic = hold(video);
  if (!pic) for (let i = 0; i < 20 && call && at === null; i++) await new Promise((ok) => setTimeout(ok, 15));
  if (call) video.cancelVideoFrameCallback(call);
  return { t: pic ? pic.timestamp / 1e6 : at, pic };
}
/** Seconds from one frame of the clip to the next, read off a few frames in a row. */
async function frameGap(video, from, to) {
  const start = Math.min(from + 0.3, Math.max(from, to - 0.2)), seen = [];
  for (let i = 0; i < 14; i++) {
    const { t, pic } = await visit(video, start + i * 0.0055);
    pic?.close();
    if (t === null) return null;
    if (!seen.length || t > seen.at(-1) + 0.002) seen.push(t);
    if (seen.length > 3) break;
  }
  const gaps = seen.slice(1).map((t, i) => t - seen[i]).sort((a, b) => a - b);
  return gaps.length ? Math.min(0.042, gaps[gaps.length >> 1]) : STEP;
}

/* ---------- the measuring run ---------- */
/**
 * opt: { start, end, game: the player's pick from games.js, or null to work it out, rect, aim:{x,y}, ammoBox, signal, screen:<canvas> }
 * rect and aim are fractions of the video. onStage(text), onShow({ done: 0..1, shots, box }), where box is only given when a new picture was drawn (null: nobody in it)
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
  let source = video, whole = null; // source is one frame held still while it is being measured
  const cut = (name, w, h, x, y, sw, sh) => {
    const offs = typeof OffscreenCanvas === 'function';
    const b = boards[name] ??= (() => { const c = offs ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }); return { c, g: c.getContext('2d', { alpha: false }) }; })();
    b.g.fillStyle = '#000';
    if (x < 0 || y < 0 || x + sw > VW || y + sh > VH) b.g.fillRect(0, 0, w, h);
    b.g.imageSmoothingQuality = name === 'fine' ? 'high' : 'low';
    b.g.drawImage(source, x, y, sw, sh, 0, 0, w, h);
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

  const showW = Math.min(720, VW), showH = Math.round((showW * VH) / VW);
  opt.screen.width = showW; opt.screen.height = showH;
  const screen = opt.screen.getContext('2d', { alpha: false });

  const frames = []; // in order; .done once every measurement is in
  let waiting = 0, beat = -99;

  let still = null, lastStill = -EVERY;
  const grab = (t, pic) => {
    // What gets looked at goes by the clip alone, never by how fast this computer is, so the same clip always gets the same score.
    const old = beat, due = (n) => Math.floor(beat / n) !== Math.floor(old / n);
    beat = Math.round((t - from) * 30);
    if (pic) { // turned into plain pixels once, which is quicker than once for every cut
      whole ??= Object.assign(document.createElement('canvas'), { width: VW, height: VH }).getContext('2d', { alpha: false, willReadFrequently: false });
      whole.drawImage(pic, 0, 0, VW, VH);
      pic.close();
      source = whole.canvas;
    }
    const f = { t, dets: null, looked: false, done: false };
    if (!still && performance.now() - lastStill > EVERY) { lastStill = performance.now(); still = { i: frames.length, pic: cut('show', showW, showH, 0, 0, VW, VH) }; }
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
      jobs.push(readScreen({ kind: 'fine', pic: cut('fine', Math.round(NUM_W * FINE), Math.round(NUM_H * FINE), ax - w / 2, ay - h * NUM_UP, w, h) }).then((r) => { f.fine = r ?? []; }));
    }
    f.ammoReads = places.map(() => null);
    places.forEach((p, i) => jobs.push(readScreen({ kind: 'ammo', size: p.size, fixed: p.known, pic: cut('count', AMMO_W, AMMO_H, p.x, p.y, p.w, p.h) }).then((r) => { f.ammoReads[i] = r; })));
    if (game.id === 'fortnite' && !opt.isDemo) jobs.push(readScreen({ kind: 'banner', pic: cut('banner', BANNER_W, BANNER_H, R.x + R.w / 2 - (BANNER.w / 2) * H, R.y + BANNER.up * H, BANNER.w * H, BANNER.h * H) }).then((r) => { f.banner = !!r; }));
    if (game.id === 'fortnite' && !opt.isDemo && due(5)) { jobs.push(readScreen({ kind: 'mats', pic: cut('mats', MATS_W, MATS_H, R.x + R.w - MATS.w * H, R.y + MATS.y * H, MATS.w * H, MATS.h * H) }).then((r) => { f.mats = r ?? []; })); }
    if (game.id === 'valorant' && due(3)) { jobs.push(readScreen({ kind: 'slots', pic: cut('slots', SLOTS_W, SLOTS_H, R.x + R.w / 2 - (SLOTS.w / 2) * H, R.y + SLOTS.y * H, SLOTS.w * H, SLOTS.h * H) }).then((r) => { f.slots = r; })); }
    if (game.feed && due(2)) jobs.push(readScreen({ kind: 'feed', colour: game.feed, pic: cut('feed', FEED_W, FEED_H, R.x + R.w - FEED.x * H, R.y + FEED.y * H, FEED.w * H, FEED.h * H) }).then((r) => { f.feed = r ?? []; }));
    const busy = likely.some((s) => t - s > -0.35 && t - s < 0.3);
    if (find && (busy || due(2))) {
      f.looked = true;
      const turn = beat % 3, wide = turn === 0 || (turn === 1 && !busy);
      jobs.push(find({ zoom: square('zoom', DET, ZOOM), zoomCrop: ZOOM, wide: wide ? square('wide', DET, WIDE) : undefined, wideCrop: WIDE, third })
        .then((r) => { f.dets = r.boxes.filter((b) => plausible(b, third)); }));
    }
    source = video;
    Promise.all(jobs).then(() => { f.done = true; waiting--; }, (e) => { console.warn(e); f.done = true; waiting--; });
  };

  video.muted = true;
  video.pause();
  // Clips with more than 30 frames a second are read at about 30, always from the same frames.
  const native = await frameGap(video, from, to), step = native ? Math.max(1, Math.round(STEP / native)) * native : STEP, half = (native ?? STEP) / 2;
  stop();
  const first = await visit(video, from + (from ? half * 0.8 : 0));
  stop();
  onStage('Watching your aim');

  await new Promise((resolve, reject) => {
    let over = false, last = first.t ?? -1, ended = false, idle = 0, before = -1, settled = 0, paused = false, filling = false;
    let rate = small ? 0.7 : 1, clean = 0, useless = 0;
    const limit = small ? 8 : 16;

    const finish = (err) => {
      if (over) return;
      over = true;
      clearInterval(guard); clearInterval(ticker);
      video.pause(); video.playbackRate = 1;
      video.removeEventListener('ended', atEnd);
      still?.pic.close?.(); still = null;
      err ? reject(err) : resolve();
    };
    const atEnd = () => { ended = true; };
    video.addEventListener('ended', atEnd);
    signal?.addEventListener('abort', () => finish(new DOMException('Stopped', 'AbortError')), { once: true });

    const play = () => { if (!over && !ended && !filling) video.play().catch(() => {}); };
    const next = () => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback((_, m) => take(m.mediaTime)) : requestAnimationFrame(() => take(video.currentTime)));
    /** The player jumped over some frames: stop and fetch them, then carry on a little slower. */
    const fill = async (t) => {
      filling = true;
      video.pause();
      let found = 0, want = last + step;
      while (want < t + half && want < to && !over) {
        const at = await visit(video, want + half * 0.8);
        if (at.t === null || over) { at.pic?.close(); break; }
        // Nothing new there: the clip itself has uneven frames, so go to the one that was seen.
        if (at.t < last + half) { at.pic?.close(); if (want >= t) break; want = t; useless++; continue; }
        if (at.t >= to) { at.pic?.close(); break; }
        last = at.t; found++;
        grab(at.t, at.pic);
        want = last + step;
        while (waiting > limit && !over) await new Promise((ok) => setTimeout(ok, 15));
      }
      if (found > 1) { rate = Math.max(0.35, rate * 0.8); video.playbackRate = rate; clean = 0; }
      filling = false;
      next();
      play();
    };
    const take = (shown) => {
      if (over || ended || filling) return;
      try {
        const pic = hold(video), t = pic ? pic.timestamp / 1e6 : shown, gone = t - last;
        if (t >= to) {
          pic?.close();
          if (native && last + step < to - half && useless < 40) { fill(t).catch(finish); return; }
          ended = true; video.pause(); return;
        }
        if (native && last >= 0 && gone > step + half && useless < 40) { pic?.close(); fill(t).catch(finish); return; }
        if (t >= from - 0.001 && (last < 0 || gone > step - half)) {
          last = t; grab(t, pic);
          if (++clean > 120 && rate < 1 && !small) { clean = 0; rate = Math.min(1, rate * 1.12); video.playbackRate = rate; }
        } else pic?.close();
        // Too much waiting: hold the clip here until the workers catch up.
        if (waiting > limit) { paused = true; video.pause(); }
        next();
      } catch (e) { finish(e); }
    };

    const ticker = setInterval(() => {
      if (over) return;
      while (settled < frames.length && frames[settled].done) settled++;
      if (paused && waiting < limit * 0.4) { paused = false; play(); }
      let box;
      if (still && (settled > still.i + AHEAD || (ended && !waiting))) {
        const a = Math.max(0, still.i - 45);
        box = solve(frames.slice(a, Math.min(settled, still.i + 20)), { third })[still.i - a] ?? null;
        screen.drawImage(still.pic, 0, 0);
        still.pic.close?.(); still = null;
      }
      const t = frames[Math.max(0, settled - 1)]?.t ?? from;
      onShow({ done: ended && !waiting ? 1 : (t - from) / (to - from), box, shots: likely.filter((s) => s <= t).length });
      if (ended && !waiting && !filling) finish();
    }, 60);

    // Browsers stop hidden tabs. Carry on when the player comes back, and never hang.
    const guard = setInterval(() => {
      if (document.hidden || filling) return;
      if (!paused && !ended && video.paused) play();
      idle = last === before && !ended && !paused ? idle + 1 : 0;
      before = last;
      if (idle > 24) { if (frames.length > 10) ended = true; else finish(new Error('The clip would not play')); }
    }, 500);

    video.playbackRate = rate;
    if (first.t !== null) grab(first.t, first.pic); else first.pic?.close();
    next();
    video.play().catch(finish);
  });

  const boxes = solve(frames, { third });
  const reads = places.map((_, i) => frames.map((f) => ({ t: f.t, v: f.ammoReads[i]?.v ?? null, s: f.ammoReads[i]?.s ?? 0 }))), k = places.findIndex((p) => p.known);
  const known = k < 0 ? null : readKnown(places[k], followCount(reads[k]));
  const count = known ? { ...known, which: k } : chooseCounter(reads, sound.onsets, sound.state);
  const kills = game.id === 'fortnite' ? newBanners(frames.filter((f) => f.banner !== undefined).map((f) => ({ t: f.t, on: f.banner }))) : newKills(frames.filter((f) => f.feed).map((f) => ({ t: f.t, rows: f.feed })));
  const jumps = findJumps(frames), abilities = game.id === 'valorant' ? abilitiesUsed(frames.filter((f) => f.slots).map((f) => ({ t: f.t, bars: f.slots }))) : null;
  const builds = game.id === 'fortnite' ? piecesBuilt(frames.filter((f) => f.mats).map((f) => ({ t: f.t, rows: f.mats }))) : null;
  frames.forEach((f, i) => { f.target = boxes[i]; if (count) { f.left = count.counts[i]; f.read = !!f.ammoReads[count.which]; } if (!opt.keep) { delete f.ammoReads; delete f.feed; delete f.banner; delete f.mats; delete f.slots; } delete f.done; });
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
