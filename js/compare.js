// Compare two clips: measures both, one after the other, and shows which one did better.
import { analyze, loadDetector, openVideo } from './analyze.js';
import { report, scores } from './score.js';
import { gameById } from './games.js';
import { rankOf, badge, versus } from './ranks.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const ARROW = '<svg class="sight" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 88V14M20 44l30-30 30 30"/></svg>';

const slotHtml = (n) => `<div class="slot" data-n="${n}">
  <label class="drop"><input type="file" accept="video/*,.mp4,.mov,.webm,.mkv">${ARROW}<strong>Drop clip ${n} here</strong><span class="btn">Choose a video</span></label>
  <div class="loaded" hidden><div class="viewer"><video playsinline muted controls preload="auto"></video><canvas aria-hidden="true" hidden></canvas></div>
  <h3>Clip ${n}<small></small></h3>
  <div class="trim"><label for="cut${n}">Start at <b>0:00</b></label><input type="range" id="cut${n}" min="0" max="0" step="0.1" value="0"></div>
  <button type="button" class="quiet wide swap">Use a different clip</button></div>
  <p class="err" role="alert" hidden></p></div>`;

/**
 * lock(true) is called while measuring, so nothing else on the page starts at the same time; it returns false if
 * something is already running. game() gives the picked game, and
 * needGame(button) sends the player off to pick one and returns true if they haven't.
 */
export function setupCompare(box, { game, needGame, lock }) {
  const $ = (q) => box.querySelector(q);
  $('.pair').innerHTML = slotHtml(1) + slotHtml(2);
  const go = $('.go'), duel = $('.duel'), live = $('.live'), fail = (m) => { $('.pair + .err').textContent = m; $('.pair + .err').hidden = !m; };
  const slots = [...box.querySelectorAll('.slot')].map((el, i) => ({ n: i + 1, el, q: (s) => el.querySelector(s), blob: null, url: null, rect: null, raw: null, key: '' }));
  let ctl = null;

  const ready = () => { go.disabled = !slots.every((s) => s.rect) || !!ctl; go.textContent = ctl ? 'Comparing your clips' : 'Compare my clips'; };
  const clear = () => { duel.hidden = true; fail(''); };
  const wrong = (s, m) => { s.q('.err').textContent = m; s.q('.err').hidden = !m; };

  async function load(s, file) {
    if (!file || ctl) return;
    if (file.type && !file.type.startsWith('video/')) return wrong(s, 'That file isn’t a video. Drop in an MP4, MOV or WebM clip.');
    clear(); wrong(s, '');
    if (s.url) URL.revokeObjectURL(s.url);
    const mine = s.url = URL.createObjectURL(file);
    Object.assign(s, { blob: file, rect: null, raw: null, key: '' });
    ready();
    const video = s.q('video');
    s.q('.drop').hidden = true; s.q('.loaded').hidden = false;
    s.q('h3 small').textContent = file.name ?? '';
    try {
      const rect = await openVideo(video, mine);
      if (s.url !== mine) return; // another clip was picked meanwhile
      s.rect = rect;
      s.q('input[type=range]').max = Math.max(0, video.duration - 2).toFixed(1);
      s.q('input[type=range]').value = 0;
      s.q('.trim b').textContent = '0:00';
      loadDetector();
    } catch {
      if (s.url !== mine) return;
      s.q('.drop').hidden = false; s.q('.loaded').hidden = true;
      wrong(s, 'This browser can’t open that video. Try an MP4 file, or open this page in Chrome or Edge.');
    }
    ready();
  }
  for (const s of slots) {
    const input = s.q('input[type=file]'), cut = s.q('input[type=range]');
    input.addEventListener('change', () => { const f = input.files[0]; input.value = ''; load(s, f); });
    s.q('.swap').addEventListener('click', () => input.click());
    cut.addEventListener('input', () => { s.q('video').currentTime = +cut.value; s.q('.trim b').textContent = clock(+cut.value); clear(); });
    // Dropping here fills this side, not the big box at the top of the page.
    for (const ev of ['dragenter', 'dragover']) s.el.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); s.q('.drop').classList.add('over'); });
    s.el.addEventListener('dragleave', (e) => { if (!s.el.contains(e.relatedTarget)) s.q('.drop').classList.remove('over'); });
    s.el.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); s.q('.drop').classList.remove('over'); load(s, e.dataTransfer?.files?.[0]); });
  }
  $('select').addEventListener('change', clear);

  async function measure(s, signal, part) {
    const video = s.q('video'), screen = s.q('canvas'), pick = game();
    const start = +s.q('input[type=range]').value, end = Math.min(video.duration - 0.02, start + +$('select').value);
    // A clip that hasn't changed since last time keeps its reading.
    const key = `${start}/${end}/${pick.id}`;
    if (!s.raw || s.key !== key) {
      s.raw = null;
      video.controls = false;
      try {
        s.raw = await analyze(video, s.blob, { start, end, game: pick, isDemo: false, rect: s.rect, aim: { x: s.rect.x + s.rect.w / 2, y: s.rect.y + s.rect.h / 2 }, ammoBox: null, screen, signal }, {
          onStage(text) { $('.stage-now').textContent = `Clip ${s.n}: ${text.toLowerCase()}`; },
          onShow(p) { if (p.box !== undefined) screen.hidden = false; part(p.done); },
        });
        s.key = key;
      } finally { video.controls = true; screen.hidden = true; }
    }
    part(1);
    s.game = s.raw.game ? gameById(s.raw.game) : pick;
    s.rep = report(s.raw, { game: s.game ?? gameById('other') });
    return scores(s.rep);
  }

  async function run() {
    if (ctl || needGame(go) || !lock(true)) return;
    ctl = new AbortController();
    clear(); ready();
    live.hidden = false; $('.pair').inert = true; $('select').disabled = true;
    try {
      const got = [];
      for (const s of slots) got.push(await measure(s, ctl.signal, (d) => { const all = (s.n - 1 + d) / 2; $('.live i').style.transform = `scaleX(${all})`; $('.live .now').textContent = `${Math.round(all * 100)}%`; }));
      show(got);
    } catch (e) {
      if (e.name !== 'AbortError') { console.error(e); fail('Something went wrong while reading these clips. Try shorter parts, or save them as MP4 and try again.'); }
    } finally {
      ctl = null;
      live.hidden = true; $('.pair').inert = false; $('select').disabled = false;
      lock(false); ready();
    }
    if (!duel.hidden) { duel.scrollIntoView(); duel.focus({ preventScroll: true }); }
  }
  go.addEventListener('click', run);
  $('.live button').addEventListener('click', () => ctl?.abort());

  const TICK = '<svg class="tick" viewBox="0 0 40 40" aria-hidden="true"><path d="M8 21l8 8 16-18"/></svg><span class="sr">Better</span>';
  const cell = (v, wins, size) => `<td class="${wins ? 'wins' : ''}"><div class="side-score">${badge(rankOf(v), size)}<b>${v ?? '–'}${v === null ? '' : '<small>/100</small>'}</b>${wins ? TICK : ''}</div><span class="rank">${rankOf(v)?.name ?? 'Not shown in this clip'}</span></td>`;

  function show([one, two]) {
    const v = versus(one, two), n = v.best === 'a' ? 1 : 2;
    const apart = v.rows.filter((r) => r.best && r.best !== 'tie').sort((x, y) => Math.abs(y.a - y.b) - Math.abs(x.a - x.b))[0];
    const title = v.best === null ? 'Not enough to compare' : v.best === 'tie' ? 'Too close to call' : `Clip ${n} performs better`;
    const why = v.best === null ? 'One of these clips didn’t show enough shots or enemies. Pick a part with a longer fight.'
      : apart ? `The biggest gap is ${apart.name.toLowerCase()}: ${apart.a} for clip 1 and ${apart.b} for clip 2.` : 'The two clips score almost the same in everything.';
    const hits = (s) => (s.rep.accuracy === null ? 'Not enough shots to judge' : `${s.rep.hits} of ${s.rep.judged} shots hit`);
    const other = slots[0].game?.id !== slots[1].game?.id && slots.every((s) => s.game);
    duel.innerHTML = `<h2>${title}</h2><p>${esc(why)}</p>
      <table><thead><tr><th scope="col">Clip 1<small>${esc(hits(slots[0]))}</small></th><td></td><th scope="col">Clip 2<small>${esc(hits(slots[1]))}</small></th></tr></thead><tbody>
      ${v.a === null ? '' : `<tr class="all">${cell(v.a, v.best === 'a', 84)}<th scope="row">Overall</th>${cell(v.b, v.best === 'b', 84)}</tr>`}
      ${v.rows.map((r) => `<tr>${cell(r.a, r.best === 'a', 48)}<th scope="row">${r.name}</th>${cell(r.b, r.best === 'b', 48)}</tr>`).join('')}
      </tbody></table>
      <p>${v.rows.some((r) => r.best === null) && v.a !== null ? 'Overall is the average of the parts both clips show.' : 'Overall is the average of the four scores.'}${other ? ` These are two different games, ${esc(slots[0].game.name)} and ${esc(slots[1].game.name)}, so it’s a rough comparison.` : ''}</p>`;
    if (v.a === null) duel.querySelector('p:last-child').remove();
    duel.hidden = false;
  }
  ready();
  return { busy: () => !!ctl };
}
