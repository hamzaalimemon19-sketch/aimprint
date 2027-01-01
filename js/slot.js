// A box to drop one clip into, with a preview and a place to start. Used to compare two clips and to find a sensitivity.
import { analyze, loadDetector, openVideo } from './analyze.js';
import { gameById } from './games.js';

const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const ARROW = '<svg class="sight" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 88V14M20 44l30-30 30 30"/></svg>';

/** n makes the ids unique. */
export const slotHtml = (n, name, drop) => `<div class="slot" data-n="${n}">
  <label class="drop"><input type="file" accept="video/*,.mp4,.mov,.webm,.mkv">${ARROW}<strong>${drop}</strong><span class="btn">Choose a video</span></label>
  <div class="loaded" hidden><div class="viewer"><video playsinline muted controls preload="auto"></video><canvas aria-hidden="true" hidden></canvas></div>
  <h3>${name}<small></small></h3>
  <div class="trim"><label for="cut${n}">Start at <b>0:00</b></label><input type="range" id="cut${n}" min="0" max="0" step="0.1" value="0"></div>
  <button type="button" class="quiet wide swap">Use a different clip</button></div>
  <p class="err" role="alert" hidden></p></div>`;

/**
 * Brings slotHtml to life. busy() says whether clips may not be changed now, changed() is called after every change.
 * In the answer: rect is set once a clip is ready, read() measures it, and raw is the last reading.
 */
export function makeSlot(el, { busy, changed }) {
  const q = (s) => el.querySelector(s), input = q('input[type=file]'), cut = q('input[type=range]'), video = q('video');
  const s = { n: +el.dataset.n, el, q, blob: null, url: null, rect: null, raw: null, key: '', game: null };
  const wrong = (m) => { q('.err').textContent = m; q('.err').hidden = !m; };

  async function load(file) {
    if (!file || busy()) return;
    if (file.type && !file.type.startsWith('video/')) return wrong('That file isn’t a video. Drop in an MP4, MOV or WebM clip.');
    wrong('');
    if (s.url) URL.revokeObjectURL(s.url);
    const mine = s.url = URL.createObjectURL(file);
    Object.assign(s, { blob: file, rect: null, raw: null, key: '' });
    changed();
    q('.drop').hidden = true; q('.loaded').hidden = false;
    q('h3 small').textContent = file.name ?? '';
    try {
      const rect = await openVideo(video, mine);
      if (s.url !== mine) return; // another clip was picked meanwhile
      s.rect = rect;
      cut.max = Math.max(0, video.duration - 2).toFixed(1);
      cut.value = 0;
      q('.trim b').textContent = '0:00';
      loadDetector();
    } catch {
      if (s.url !== mine) return;
      q('.drop').hidden = false; q('.loaded').hidden = true;
      wrong('This browser can’t open that video. Try an MP4 file, or open this page in Chrome or Edge.');
    }
    changed();
  }
  input.addEventListener('change', () => { const f = input.files[0]; input.value = ''; load(f); });
  q('.swap').addEventListener('click', () => input.click());
  cut.addEventListener('input', () => { video.currentTime = +cut.value; q('.trim b').textContent = clock(+cut.value); changed(); });
  // Dropping here fills this box, not the big one at the top of the page.
  for (const ev of ['dragenter', 'dragover']) el.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); q('.drop').classList.add('over'); });
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) q('.drop').classList.remove('over'); });
  el.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); q('.drop').classList.remove('over'); load(e.dataTransfer?.files?.[0]); });

  /** Lets go of the clip once this box is gone. */
  s.free = () => { if (s.url) { URL.revokeObjectURL(s.url); s.url = null; } };
  /** Measures seconds of the clip as one of pick, a game from games.js. */
  s.read = async (pick, seconds, signal, { onStage, part }) => {
    const screen = q('canvas'), start = +cut.value, end = Math.min(video.duration - 0.02, start + seconds);
    // A clip that hasn't changed since last time keeps its reading.
    const key = `${start}/${end}/${pick.id}`;
    if (!s.raw || s.key !== key) {
      s.raw = null;
      video.controls = false;
      try {
        s.raw = await analyze(video, s.blob, { start, end, game: pick, isDemo: false, rect: s.rect, aim: { x: s.rect.x + s.rect.w / 2, y: s.rect.y + s.rect.h / 2 }, ammoBox: null, screen, signal }, {
          onStage, onShow(p) { if (p.box !== undefined) screen.hidden = false; part(p.done); },
        });
        s.key = key;
      } finally { video.controls = true; screen.hidden = true; }
    }
    part(1);
    s.game = s.raw.game ? gameById(s.raw.game) : pick;
    return s.raw;
  };
  return s;
}
