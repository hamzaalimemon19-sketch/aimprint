// Plays the clip once and records raw measurements. Nothing leaves the browser.
import { toMono, findOnsets, rateOnsets, clarity } from './audio.js';
import { MOTION_W, MOTION_H, MARK, toGray, aimMotion, hitmarker, digitMask, maskChange } from './vision.js';

const ZOOM = 0.36; // side of the close-up around the crosshair, in screen heights
const WIDE = 0.64;
const DET = 320;
const STEP = 1 / 24; // aim to look at this many frames per second of clip

const url = (p) => new URL(p, import.meta.url).href;
let detectorPromise;

/** Loads the person detector once. Resolves to null where it cannot run. */
export function loadDetector() {
  detectorPromise ??= (async () => {
    try {
      const { ObjectDetector } = await import('../vendor/vision_bundle.mjs');
      return await ObjectDetector.createFromOptions(
        { wasmLoaderPath: url('../vendor/vision_wasm_internal.js'), wasmBinaryPath: url('../vendor/vision_wasm_internal.wasm') },
        { baseOptions: { modelAssetPath: url('../models/efficientdet_lite0.tflite'), delegate: 'CPU' }, runningMode: 'IMAGE', scoreThreshold: 0.16, maxResults: 6, categoryAllowlist: ['person'] },
      );
    } catch (e) {
      console.warn('Enemy detector unavailable', e);
      return null;
    }
  })();
  return detectorPromise;
}

async function readAudio(blob, start, end) {
  try {
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const buf = await new Ctx(1, 1, 44100).decodeAudioData(await blob.arrayBuffer());
    const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c).subarray(Math.floor(start * buf.sampleRate), Math.ceil(end * buf.sampleRate)));
    const x = toMono(chans);
    let peak = 0;
    for (let i = 0; i < x.length; i += 7) peak = Math.max(peak, Math.abs(x[i]));
    if (peak < 0.004) return { onsets: [], state: 'silent', clarity: 0 };
    const onsets = rateOnsets(findOnsets(x, buf.sampleRate)).map((o) => ({ t: o.t + start, p: o.p, rise: o.rise }));
    return { onsets, state: 'ok', clarity: clarity(onsets) };
  } catch (e) {
    console.warn('No readable sound', e);
    return { onsets: [], state: 'none', clarity: 0 };
  }
}

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const once = (el, ev) => new Promise((res, rej) => { el.addEventListener(ev, res, { once: true }); el.addEventListener('error', rej, { once: true }); });

/**
 * @param {HTMLVideoElement} video loaded clip
 * @param {Blob} blob the same clip, for its sound
 * @param {{start:number,end:number,view:'first'|'third',ammoBox?:{x,y,w,h},signal?:AbortSignal}} opt
 * @param {(p:{stage:string,done:number,frame?:object,shots?:number})=>void} onProgress
 */
export async function analyze(video, blob, opt, onProgress) {
  const { start, end, signal } = opt;
  const stop = () => { if (signal?.aborted) throw new DOMException('Stopped', 'AbortError'); };
  onProgress({ stage: 'Listening for gunshots', done: 0 });
  const [sound, detector] = await Promise.all([readAudio(blob, start, end), loadDetector()]);
  stop();

  const W = video.videoWidth, H = video.videoHeight;
  const motion = canvas(MOTION_W, MOTION_H).getContext('2d', { willReadFrequently: true });
  const mark = canvas(MARK, MARK).getContext('2d', { willReadFrequently: true });
  const det = canvas(DET, DET);
  const detCtx = det.getContext('2d', { alpha: false });
  const ammo = opt.ammoBox && canvas(64, 32).getContext('2d', { willReadFrequently: true });
  const likely = sound.onsets.filter((o) => o.p > 0.3).map((o) => o.t);

  const frames = [];
  let prev = null, lastDet = -1, lastSeen = -9, mask = null, wideTurn = false;
  let cost = 0.012, detCost = 0.07, lock = null;

  // Weak detections only count next to an enemy that was already seen a moment ago.
  const believable = (b, t) => b.s >= 0.34 || (lock && t - lock.t < 0.4 && Math.hypot(b.x - lock.x, b.y - lock.y) < 0.07 && b.h < lock.h * 1.6 && b.h > lock.h * 0.5);

  const look = (crop, t) => {
    const S = crop * H, t0 = performance.now();
    detCtx.drawImage(video, W / 2 - S / 2, H / 2 - S / 2, S, S, 0, 0, DET, DET);
    const found = detector.detect(det).detections;
    detCost += ((performance.now() - t0) / 1000 - detCost) * 0.2;
    const out = [];
    for (const f of found) {
      const b = f.boundingBox, k = crop / DET;
      const x0 = b.originX, y0 = b.originY, x1 = x0 + b.width, y1 = y0 + b.height;
      const box = { x: (x0 + x1) / 2 * k - crop / 2, y: (y0 + y1) / 2 * k - crop / 2, w: b.width * k, h: b.height * k, s: f.categories[0].score };
      const right = x1 > DET - 6, bottom = y1 > DET - 6, left = x0 < 6;
      // The player's own arms and gun reach in from the bottom corners.
      if (bottom && (right || left) && (box.y > 0.02 || b.height > DET * 0.6)) continue;
      if (right && box.y > crop * 0.16) continue;
      if (y0 < 6 && (right || left) && b.height > DET * 0.45) continue; // a wall edge, not a person
      if (b.width > DET * 0.75 || box.w > box.h * 1.7) continue;
      // In third-person games the player's own character stands just left of or under the crosshair.
      if (opt.view === 'third' && b.height > DET * 0.42 && (left || bottom)) continue;
      if (believable(box, t)) out.push(box);
    }
    return out;
  };

  const measure = (t) => {
    const t0 = performance.now();
    motion.drawImage(video, 0, 0, MOTION_W, MOTION_H);
    const rgba = motion.getImageData(0, 0, MOTION_W, MOTION_H).data;
    const gray = toGray(rgba);
    let flash = 0;
    for (let y = 34; y < 58; y++) for (let x = 62; x < 104; x++) flash += gray[y * MOTION_W + x];
    const f = { t, dx: 0, dy: 0, ok: false, cut: false, flash: flash / (24 * 42), x: 0, looked: false, target: null };
    if (prev && t - frames.at(-1).t < 0.2) Object.assign(f, aimMotion(prev, gray));
    if (lock && f.ok) { lock.x -= f.dx; lock.y -= f.dy; }
    prev = gray;

    const S = 0.11 * H;
    mark.drawImage(video, W / 2 - S / 2, H / 2 - S / 2, S, S, 0, 0, MARK, MARK);
    f.x = hitmarker(mark.getImageData(0, 0, MARK, MARK).data);

    if (ammo) {
      const b = opt.ammoBox;
      ammo.drawImage(video, b.x * W, b.y * H, b.w * W, b.h * H, 0, 0, 64, 32);
      const m = digitMask(ammo.getImageData(0, 0, 64, 32).data);
      if (m.fill_ > 0.02 && m.fill_ < 0.6) {
        if (mask && maskChange(mask, m) > 0.3) f.ammo = true;
        mask = m;
      } else mask = null; // gun put away or menu open
    }
    cost += ((performance.now() - t0) / 1000 - cost) * 0.1;

    const nearShot = likely.some((s) => Math.abs(s - t) < 0.07);
    if (detector && (nearShot || t - lastDet >= 0.09)) {
      f.looked = true;
      lastDet = t;
      let seen = look(ZOOM, t);
      if (!seen.length && (nearShot || t - lastSeen > 0.25)) {
        wideTurn = !wideTurn;
        if (wideTurn || nearShot) seen = look(WIDE, t);
      }
      if (seen.length) {
        lastSeen = t;
        // Follow whoever is closest to the crosshair, measured from the edge of their body.
        const gap = (b) => Math.hypot(Math.max(0, Math.abs(b.x) - b.w / 2), Math.max(0, Math.abs(b.y) - b.h / 2)) + Math.hypot(b.x, b.y) * 0.05;
        f.target = seen.sort((a, b) => gap(a) - gap(b))[0];
        lock = { ...f.target, t };
      }
    }
    frames.push(f);
    return f;
  };

  // Play the clip and measure frames as they are shown, slowing down if this device needs it.
  video.muted = true;
  video.pause();
  if (Math.abs(video.currentTime - start) > 0.01) { video.currentTime = start; await once(video, 'seeked'); }
  stop();
  const pace = (t) => {
    const busy = likely.some((s) => s - t > -0.2 && s - t < 0.35);
    return Math.max(0.1, Math.min(2, 0.75 / (cost / STEP + (detector ? detCost * (busy ? 26 : 12) : 0))));
  };
  video.playbackRate = pace(start);

  await new Promise((resolve, reject) => {
    let settled = false, last = -1, watchdog, tick = 0;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearInterval(watchdog);
      video.pause();
      video.playbackRate = 1;
      err ? reject(err) : resolve();
    };
    const handle = (t) => {
      if (settled) return;
      try {
        stop();
        if (t >= end) return finish();
        if (t >= start && t - last > STEP * 0.7) {
          last = t;
          const f = measure(t);
          onProgress({ stage: 'Watching your aim', done: (t - start) / (end - start), frame: f });
          if (++tick % 3 === 0) { const r = pace(t); if (Math.abs(r / video.playbackRate - 1) > 0.15) video.playbackRate = r; }
        }
        next();
      } catch (e) { finish(e); }
    };
    const next = () => (video.requestVideoFrameCallback
      ? video.requestVideoFrameCallback((_, m) => handle(m.mediaTime))
      : requestAnimationFrame(() => handle(video.currentTime)));
    video.addEventListener('ended', () => finish(), { once: true });
    signal?.addEventListener('abort', () => finish(new DOMException('Stopped', 'AbortError')), { once: true });
    // Browsers pause hidden tabs; carry on when the player comes back.
    watchdog = setInterval(() => { if (!settled && video.paused && !video.ended && !document.hidden) video.play().catch(() => {}); }, 700);
    next();
    video.play().catch(finish);
  });

  bridge(frames);
  return { frames, onsets: sound.onsets, sound: sound.state, clarity: sound.clarity, usedAmmo: !!ammo, detector: !!detector, start, end, aspect: W / H };
}

/** Fill short gaps between two sightings of the same enemy. */
function bridge(frames) {
  let a = -1;
  for (let i = 0; i < frames.length; i++) {
    if (!frames[i].target) continue;
    const p = frames[a]?.target, q = frames[i].target;
    if (p && i - a > 1 && frames[i].t - frames[a].t < 0.45 && Math.hypot(p.x - q.x, p.y - q.y) < 0.2 && q.h / p.h < 1.8 && p.h / q.h < 1.8 && !frames.slice(a, i + 1).some((f) => f.cut)) {
      for (let k = a + 1; k < i; k++) {
        const u = (frames[k].t - frames[a].t) / (frames[i].t - frames[a].t), mix = (m) => p[m] + (q[m] - p[m]) * u;
        frames[k].target = { x: mix('x'), y: mix('y'), w: mix('w'), h: mix('h'), s: 0, guess: true };
      }
    }
    a = i;
  }
}
