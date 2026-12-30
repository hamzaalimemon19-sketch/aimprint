import { GAMES, gameById, ruleFor } from './games.js';
import { analyze, loadDetector, findPicture } from './analyze.js';
import { report } from './score.js';
import { startRings } from './rings.js';
import { startEmbers } from './embers.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const precise = (t) => `${clock(t)}.${Math.floor((t % 1) * 10)}`;
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

const video = $('video'), overlay = $('overlay');
startRings($('rings'));
const embers = startEmbers($('embers'));
const WHOLE = { x: 0, y: 0, w: 1, h: 1 };
const S = { game: gameById(store.get('aimprint.game', 'fortnite')), blob: null, url: null, isDemo: false, box: null, rect: WHOLE, aim: { x: 0.5, y: 0.5 }, raw: null, rep: null, edits: {}, added: [], threshold: 0.55, sel: null, run: null, savedId: null };

// The demo clip is a first-person game with hitmarkers, whatever game is picked.
const game = () => (S.isDemo ? { marker: true, numbers: false, view: 'first' } : S.game);

/* ---------- picking a game ---------- */
function drawGames() {
  const q = $('search').value.trim().toLowerCase();
  const list = GAMES.filter((g) => `${g.name} ${g.group}`.toLowerCase().includes(q));
  let group = '';
  $('gameList').innerHTML = list.map((g) => {
    const head = g.group !== group ? `<p>${esc(group = g.group)}</p>` : '';
    const on = g.id === S.game.id;
    return `${head}<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-id="${g.id}">${esc(g.name)}</button>`;
  }).join('') || '<p>No match. Pick “Any other shooter” and it will still work.</p><button type="button" role="radio" aria-checked="false" data-id="other">Any other shooter</button>';
  if (!$('gameList').querySelector('[tabindex="0"]')) $('gameList').querySelector('button')?.setAttribute('tabindex', '0');
  const top = GAMES.slice(0, 4);
  $('tiles').innerHTML = top.map((g) => `<button type="button" class="tile" aria-pressed="${g.id === S.game.id}" data-id="${g.id}">${esc(g.name)}<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 21l8 8 16-18"/></svg></button>`).join('');
  $('rule').textContent = S.isDemo ? '' : ruleFor(S.game);
  const other = !top.includes(S.game);
  $('more').textContent = other ? S.game.name : 'More games';
  $('more').classList.toggle('on', other);
}
function pick(id, focus) {
  S.game = gameById(id);
  store.set('aimprint.game', id);
  drawGames();
  const b = $('gameList').querySelector(`[data-id="${id}"]`);
  if (focus) b?.focus();
  if (S.raw && !S.run) redraw();
}
function openMenu(open, back) {
  $('menu').hidden = !open;
  $('more').setAttribute('aria-expanded', open);
  if (open) { $('search').value = ''; drawGames(); $('search').focus({ preventScroll: true }); } else if (back) $('more').focus();
}
$('more').addEventListener('click', () => openMenu($('menu').hidden));
$('pick').addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('menu').hidden) openMenu(false, true); });
addEventListener('pointerdown', (e) => { if (!$('menu').hidden && !e.target.closest('#menu,#more')) openMenu(false); });
$('tiles').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pick(b.dataset.id); $('tiles').querySelector(`[data-id="${b.dataset.id}"]`).focus(); } });
$('search').addEventListener('input', drawGames);
$('gameList').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pick(b.dataset.id); openMenu(false, true); } });
$('gameList').addEventListener('keydown', (e) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const all = [...$('gameList').querySelectorAll('button')], i = all.indexOf(document.activeElement);
  pick(all[(i + step + all.length) % all.length].dataset.id, true);
});
$('shelf').innerHTML = [...new Set(GAMES.map((g) => g.group))].map((k) => `<div><h3>${esc(k)}</h3><div class="set">${GAMES.filter((g) => g.group === k).map((g) => `<button type="button" data-id="${g.id}">${esc(g.name)}</button>`).join('')}</div></div>`).join('');
$('shelf').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  $('search').value = '';
  pick(b.dataset.id);
  $('check').scrollIntoView();
});

/* ---------- loading a clip ---------- */
const fail = (msg) => { $('err').textContent = msg; $('err').hidden = !msg; };

const AMMO = 'Music in the clip? Mark your ammo number', AIM = 'Crosshair not in the middle? Show me where';

async function useClip(blob, isDemo = false) {
  S.run?.abort();
  fail('');
  if (S.url) URL.revokeObjectURL(S.url);
  Object.assign(S, { blob, url: URL.createObjectURL(blob), isDemo, box: null, aimSet: false, rect: WHOLE, aim: { x: 0.5, y: 0.5 }, raw: null, rep: null, edits: {}, added: [], sel: null, savedId: null });
  $('results').hidden = true;
  $('ammoLayer').hidden = true;
  $('ammoBox').style.cssText = '';
  $('aimLayer').hidden = true;
  $('ammoBtn').textContent = AMMO; $('aimBtn').textContent = AIM;
  $('go').disabled = true;
  try {
    await new Promise((ok, no) => {
      video.onloadeddata = ok;
      video.onerror = () => no(new Error('format'));
      video.src = S.url;
      video.load();
    });
    if (!Number.isFinite(video.duration)) { // recordings from some tools have no length written in them
      await new Promise((ok) => { video.onseeked = ok; video.currentTime = 1e7; });
      await new Promise((ok) => { video.onseeked = ok; video.currentTime = 0; });
    }
    if (!video.videoWidth) throw new Error('format');
    S.rect = await findPicture(video).catch(() => WHOLE);
    S.aim = { x: S.rect.x + S.rect.w / 2, y: S.rect.y + S.rect.h / 2 };
  } catch {
    $('viewer').hidden = true; $('drop').hidden = false; $('setup').hidden = true; $('gets').hidden = false;
    fail('This browser can’t open that video. Try an MP4 file, or open this page in Chrome or Edge.');
    return false;
  } finally { video.onloadeddata = video.onerror = video.onseeked = null; }
  $('drop').hidden = true;
  $('viewer').hidden = false;
  $('setup').hidden = false; $('gets').hidden = true;
  video.controls = true;
  $('from').max = Math.max(0, video.duration - 2).toFixed(1);
  $('from').value = 0;
  $('fromOut').textContent = '0:00';
  $('go').disabled = false;
  $('go').textContent = 'Measure my aim';
  $('demo').textContent = 'Use a different clip';
  drawGames();
  clearOverlay();
  loadDetector();
  return true;
}
$('file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) useClip(f); });
for (const ev of ['dragenter', 'dragover']) addEventListener(ev, (e) => { e.preventDefault(); $('drop').classList.add('over'); });
for (const ev of ['dragleave', 'drop']) addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'drop' || !e.relatedTarget) $('drop').classList.remove('over'); });
addEventListener('drop', (e) => {
  const f = e.dataTransfer?.files?.[0];
  if (!f || S.run) return;
  if (f.type && !f.type.startsWith('video/')) return fail('That file isn’t a video. Drop in an MP4, MOV or WebM clip.');
  useClip(f);
});
$('from').addEventListener('input', () => { video.currentTime = +$('from').value; $('fromOut').textContent = clock(+$('from').value); });

$('demo').addEventListener('click', async () => {
  if (S.blob) { $('file').click(); return; }
  $('demo').disabled = true;
  $('demo').textContent = 'Loading the demo clip';
  try {
    const r = await fetch(new URL('../demo/demo.mp4', import.meta.url));
    if (!r.ok) throw new Error(r.status);
    if (await useClip(new Blob([await r.arrayBuffer()], { type: 'video/mp4' }), true)) run();
  } catch { fail('The demo clip didn’t load. Check your connection and try again.'); $('demo').textContent = 'Try the demo clip'; }
  $('demo').disabled = false;
});

/* ---------- marking the ammo counter ---------- */
$('ammoBtn').addEventListener('click', () => {
  video.pause();
  if (!$('aimLayer').hidden) $('aimBtn').click();
  const open = $('ammoLayer').hidden;
  $('ammoLayer').hidden = !open;
  video.controls = !open;
  $('ammoBtn').textContent = open ? 'Done marking' : S.box ? 'Ammo number marked. Change it' : AMMO;
  if (open && innerWidth <= 860) $('viewer').scrollIntoView({ block: 'center' });
});
{
  let a = null;
  const at = (e) => { const r = $('ammoLayer').getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
  $('ammoLayer').addEventListener('pointerdown', (e) => { a = at(e); $('ammoLayer').setPointerCapture(e.pointerId); });
  $('ammoLayer').addEventListener('pointermove', (e) => {
    if (!a) return;
    const b = at(e), x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(a[0] - b[0]), h = Math.abs(a[1] - b[1]);
    $('ammoBox').style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`;
    // The player may letterbox the clip, so convert from the element to the picture itself.
    const p = picture();
    S.box = w > 0.008 && h > 0.008 ? { x: (x * p.W - p.x) / p.w, y: (y * p.H - p.y) / p.h, w: (w * p.W) / p.w, h: (h * p.H) / p.h } : null;
  });
  $('ammoLayer').addEventListener('pointerup', () => { a = null; });
}
$('aimBtn').addEventListener('click', () => {
  video.pause();
  if (!$('ammoLayer').hidden) $('ammoBtn').click();
  const open = $('aimLayer').hidden;
  $('aimLayer').hidden = !open;
  video.controls = !open;
  $('aimBtn').textContent = open ? 'Done' : S.aimSet ? 'Crosshair marked. Change it' : AIM;
  open ? drawOverlay(null) : clearOverlay();
  if (open && innerWidth <= 860) $('viewer').scrollIntoView({ block: 'center' });
});
$('aimLayer').addEventListener('pointerdown', (e) => {
  const r = $('aimLayer').getBoundingClientRect(), p = picture();
  const x = (e.clientX - r.left - p.x) / p.w, y = (e.clientY - r.top - p.y) / p.h;
  if (x < 0.05 || x > 0.95 || y < 0.05 || y > 0.95) return;
  S.aim = { x, y }; S.aimSet = true;
  drawOverlay(null);
});
/** Where the picture sits inside the player, in CSS pixels. */
function picture() {
  const W = video.clientWidth, H = video.clientHeight, k = Math.min(W / video.videoWidth, H / video.videoHeight);
  const w = video.videoWidth * k, h = video.videoHeight * k;
  return { W, H, w, h, x: (W - w) / 2, y: (H - h) / 2 };
}

/* ---------- overlay on the clip ---------- */
function clearOverlay() { overlay.getContext('2d').clearRect(0, 0, overlay.width, overlay.height); }
function drawOverlay(target, verdict, { fade = 1, pulse = 0 } = {}) {
  const p = picture(), d = Math.min(2, devicePixelRatio || 1);
  if (overlay.width !== Math.round(p.W * d) || overlay.height !== Math.round(p.H * d)) { overlay.width = Math.round(p.W * d); overlay.height = Math.round(p.H * d); }
  const g = overlay.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, p.W, p.H);
  const H = p.h * S.rect.h, cx = p.x + p.w * S.aim.x, cy = p.y + p.h * S.aim.y;
  const on = target && Math.abs(target.x) <= target.w / 2 && Math.abs(target.y) <= target.h / 2;
  const col = verdict === 'miss' ? '#ff7a5c' : verdict || on || !target ? '#8fe0ff' : '#ffffff';
  g.lineCap = 'round'; g.lineJoin = 'round';
  // A dark line under each bright one keeps it readable on any background.
  const ink = (path, w, c) => { g.beginPath(); path(); g.lineWidth = w + 2.5; g.strokeStyle = '#0b0b0b99'; g.stroke(); g.lineWidth = w; g.strokeStyle = c; g.stroke(); };
  ink(() => g.arc(cx, cy, H * (0.042 + pulse * 0.022), 0, 7), 2 + pulse * 2, pulse ? '#ee3f1f' : '#ffffff');
  if (target && fade > 0) {
    const w = Math.max(target.w * H, 12), h = Math.max(target.h * H, 18), x = cx + target.x * H - w / 2, y = cy + target.y * H - h / 2, c = Math.min(w, h) * 0.3;
    g.globalAlpha = fade;
    ink(() => { for (const [a, b, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { g.moveTo(a + c * sx, b); g.lineTo(a, b); g.lineTo(a, b + c * sy); } }, 3, col);
    g.globalAlpha = 1;
  }
}

/* ---------- measuring ---------- */
async function run() {
  if (S.run || !S.blob) return;
  fail('');
  $('ammoLayer').hidden = $('aimLayer').hidden = true;
  $('ammoBtn').textContent = S.box ? 'Ammo number marked. Change it' : AMMO;
  $('aimBtn').textContent = S.aimSet ? 'Crosshair marked. Change it' : AIM;
  $('results').hidden = true;
  const ctl = S.run = new AbortController();
  const start = +$('from').value, end = Math.min(video.duration - 0.02, start + +$('len').value);
  video.controls = false;
  $('live').hidden = false; $('liveBar').style.transform = 'scaleX(0)'; $('liveShots').textContent = '';
  clearOverlay();
  $('go').disabled = true; $('go').textContent = 'Measuring your aim';
  $('setup').inert = true; $('demo').disabled = true;
  embers.pause(); // leave the whole processor to the clip
  if (innerWidth <= 860) $('viewer').scrollIntoView({ block: 'center' });
  try {
    S.raw = await analyze(video, S.blob, { start, end, view: game().view, numbers: game().numbers, rect: S.rect, aim: S.aim, ammoBox: S.box, screen: $('screen'), signal: ctl.signal }, {
      onStage(text) { $('liveStage').textContent = text; },
      onShow(p) {
        $('screen').hidden = false;
        $('liveBar').style.transform = `scaleX(${p.done})`;
        const n = `${p.shots} ${p.shots === 1 ? 'shot' : 'shots'}`;
        if (p.shots && $('liveShots').textContent !== n) $('liveShots').textContent = n;
        drawOverlay(p.box, null, p);
      },
    });
    Object.assign(S, { edits: {}, added: [], threshold: 0.55, sel: null });
    $('live').hidden = true; // before scrolling, so the page does not shift afterwards
    redraw();
    $('results').scrollIntoView();
    $('results').querySelector('h2')?.focus({ preventScroll: true });
  } catch (e) {
    if (e.name !== 'AbortError') { console.error(e); fail('Something went wrong while reading this clip. Try a shorter part of it, or save it as MP4 and try again.'); }
  } finally {
    if (S.run === ctl) S.run = null;
    $('live').hidden = true; $('screen').hidden = true;
    $('setup').inert = false; $('demo').disabled = false;
    $('go').disabled = false; $('go').textContent = S.raw ? 'Measure again' : 'Measure my aim';
    video.controls = true;
    clearOverlay();
    embers.resume();
  }
}
$('go').addEventListener('click', run);
$('cancel').addEventListener('click', () => S.run?.abort());

/* ---------- results ---------- */
const WORD = { high: 'Clear reading', medium: 'Fair reading', low: 'Rough reading' };

function shotMap(rep) {
  const s = rep.shots.filter((x) => x.target);
  // Dots are placed where the crosshair sat on the enemy's body as each shot was fired.
  const dots = s.map((x) => {
    let u = -x.target.x / (x.target.w / 2), v = -x.target.y / (x.target.h / 2);
    const m = Math.max(Math.abs(u) / 3.1, Math.abs(v) / 1.28, 1);
    return `<circle cx="${(200 + (u / m) * 58).toFixed(1)}" cy="${(170 + (v / m) * 122).toFixed(1)}" r="7" fill="${{ hit: '#1386b8', miss: '#ee3f1f', unsure: '#8a8a8a' }[x.verdict]}" stroke="#180d0b" stroke-width="2"/>`;
  }).join('');
  const rings = [30, 58, 86, 114, 142].map((r) => `<circle cx="200" cy="170" r="${r}"/>`).join('');
  return `<svg viewBox="0 0 400 340" role="img" aria-label="Where ${s.length} shots landed around the enemy">
    <g fill="none" stroke="#180d0b" stroke-opacity=".2" stroke-width="2">${rings}</g>
    <path fill="#180d0b" fill-opacity=".86" d="M200 48c17 0 28 13 28 31 0 13-6 24-14 30v7c26 5 44 17 47 40l5 62h-22l-5-44v118H161V174l-5 44h-22l5-62c3-23 21-35 47-40v-7c-8-6-14-17-14-30 0-18 11-31 28-31z"/>${dots}</svg>
    <p class="key"><span><i style="background:#1386b8"></i>Hit</span><span><i style="background:#ee3f1f"></i>Miss</span></p>
    <p>${s.length ? `Where your crosshair was, compared with the enemy, on ${s.length} of ${rep.shots.length} shots.` : 'No enemies were spotted close to your shots, so the shot map is empty.'}</p>`;
}

function headline(rep) {
  if (!rep.shots.length) return ['No shots found', 'Make sure you fire in this part of the clip. If there is music over it, mark your ammo number and measure again.'];
  if (rep.accuracy === null) return ['Not enough to go on', 'Most of your shots had no clear hitmarker or enemy near them, so there is no percentage yet. Tap each shot below to mark it as a hit or a miss, or try a sharper clip.'];
  const weak = rep.tips[0];
  return [`${rep.hits} of ${rep.judged} shots hit`, weak ? `Biggest thing to work on: ${weak.title.toLowerCase()}. ${weak.why}` : 'No clear weak spot in this clip. Try a longer or harder fight to find one.'];
}

function redraw() {
  const rep = S.rep = report(S.raw, { game: game(), threshold: S.threshold, edits: S.edits, added: S.added });
  const [h, sub] = headline(rep);
  const span = S.raw.end - S.raw.start;
  const left = (t) => `${(((t - S.raw.start) / span) * 100).toFixed(2)}%`;
  const keepScroll = document.querySelector('.chips')?.scrollTop ?? 0;
  $('results').innerHTML = `<div class="sheet">
  <nav class="jump" aria-label="Your results">${[['score', 'Score'], rep.tips.length && ['fixes', 'What to improve'], ['skills', 'Your skills'], ['shots', 'Check the shots']].filter(Boolean).map(([id, t]) => `<a href="#${id}">${t}</a>`).join('')}</nav>
  <div class="top" id="score"><div class="score">
    <div class="big">${rep.accuracy === null ? '–' : `${rep.accuracy}<sup>%</sup>`}</div>
    <h2 tabindex="-1">${esc(h)}</h2>
    <p class="sub">${esc(sub)}</p>
    ${rep.trust !== 'none' ? `<div class="trust"><b>${WORD[rep.trust]}</b>${rep.doubts.length ? `<ul>${rep.doubts.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : `Shots came through clearly and ${{ numbers: 'hits were read from your damage numbers', marker: 'hits were read from your hitmarkers' }[rep.method] ?? 'enemies were easy to spot'}.`}</div>` : ''}
    <div class="acts"><button type="button" class="quiet" id="copy">Copy my result</button><button type="button" class="quiet" id="again">Check another clip</button></div>
  </div><div class="map">${shotMap(rep)}</div></div>
  ${rep.tips.length ? `<h2 class="fixhead" id="fixes">What to improve</h2><div class="fix">${rep.tips.map((t) => `<article><h3>${esc(t.title)}</h3><p>${esc(t.why)}</p><p class="proof">${esc(t.proof)}</p><div><b>Fix it</b><p>${esc(t.fix)}</p></div><div><b>Practise</b><p>${esc(t.drill)}</p></div>${t.at != null ? `<button type="button" class="quiet" data-go="${t.at}">See it at ${precise(t.at)}</button>` : ''}</article>`).join('')}</div>` : ''}
  <div class="block" id="skills"><h2>Your skills</h2><p>Scored from 0 to 100 on Aimprint’s own scale. Blank ones need more to go on.</p>
    <div class="skills">${rep.metrics.map((m) => `<div class="skill"><b>${esc(m.name)}</b><strong>${m.score ?? '–'}</strong><span class="bar"><i style="width:${m.score ?? 0}%;${m.score !== null && m.score < 50 ? 'background:var(--miss)' : ''}"></i></span><small>${esc(m.value ?? m.need)}</small></div>`).join('')}</div></div>
  <div class="block shots" id="shots"><h2>Check the shots</h2><p>Tap a time to see that moment. Tap Hit, Miss or Not sure to change it, or × if it wasn’t your shot.</p>
    <div class="line" id="line">${rep.shots.map((s) => `<i class="${s.verdict}" style="left:${left(s.t)}"></i>`).join('')}<u id="head" style="left:${left(S.sel ? +S.sel : S.raw.start)}"></u></div>
    <div class="chips">${rep.shots.map((s) => `<div class="chip ${s.verdict}${S.sel === s.id ? ' sel' : ''}"><button type="button" data-shot="${s.id}">${precise(s.t)}</button><button type="button" class="v" data-flip="${s.id}">${{ hit: s.dmg ? `Hit ${s.dmg}` : 'Hit', miss: 'Miss', unsure: 'Not sure' }[s.verdict]}</button><button type="button" class="x" data-drop="${s.id}" aria-label="Remove the shot at ${precise(s.t)}">×</button></div>`).join('')}</div>
    <div class="tune">${rep.from === 'ammo' ? '<span></span>' : `<div><label for="sens">Wrong number of shots? Slide until it matches.</label><input type="range" id="sens" min="0.15" max="0.9" step="0.05" value="${(1.05 - S.threshold).toFixed(2)}"><div class="ends"><span>Fewer shots</span><span>More shots</span></div></div>`}
      <div class="acts"><button type="button" class="quiet" id="add">Add a shot at the clip’s current time</button>${Object.keys(S.edits).length || S.added.length ? '<button type="button" class="quiet" id="undo">Undo my changes</button>' : ''}</div></div>
  </div></div>`;
  $('results').hidden = false;
  document.querySelector('.chips').scrollTop = keepScroll;
  remember(rep);
}

function goTo(t, shot) {
  video.pause();
  video.currentTime = t;
  $('viewer').scrollIntoView({ block: 'center' });
  const s = shot ?? S.rep.shots.find((q) => Math.abs(q.t - t) < 0.06);
  const f = S.raw.frames.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
  video.addEventListener('seeked', () => drawOverlay(s ? s.target : f.target, s?.verdict), { once: true });
}
video.addEventListener('play', () => { if (!S.run) clearOverlay(); });
video.addEventListener('timeupdate', () => { if (S.raw && !S.run && $('head')) $('head').style.left = `${Math.max(0, Math.min(100, ((video.currentTime - S.raw.start) / (S.raw.end - S.raw.start)) * 100))}%`; });

$('results').addEventListener('click', async (e) => {
  const b = e.target.closest('button'), d = b?.dataset ?? {};
  const line = e.target.closest('.line');
  if (line) { const r = line.getBoundingClientRect(); return goTo(S.raw.start + ((e.clientX - r.left) / r.width) * (S.raw.end - S.raw.start)); }
  if (!b) return;
  if (d.go) goTo(+d.go);
  else if (d.shot) { S.sel = d.shot; const s = S.rep.shots.find((q) => q.id === d.shot); redraw(); goTo(s.t, s); }
  else if (d.flip) { S.edits[d.flip] = S.rep.shots.find((q) => q.id === d.flip).verdict === 'hit' ? 'miss' : 'hit'; redraw(); $('results').querySelector(`[data-flip="${d.flip}"]`)?.focus({ preventScroll: true }); }
  else if (d.drop) { S.edits[d.drop] = 'gone'; redraw(); }
  else if (b.id === 'add') {
    const t = Math.max(S.raw.start, Math.min(S.raw.end, video.currentTime));
    if (!S.rep.shots.some((s) => Math.abs(s.t - t) < 0.04)) S.added.push(t);
    S.sel = t.toFixed(2);
    redraw();
  } else if (b.id === 'undo') { S.edits = {}; S.added = []; redraw(); }
  else if (b.id === 'again') { $('check').scrollIntoView(); $('file').click(); }
  else if (b.id === 'copy') {
    const r = S.rep, text = `My ${S.isDemo ? 'demo clip' : S.game.name} aim on Aimprint: ${r.accuracy === null ? 'not enough shots to score yet' : `${r.accuracy}% (${r.hits} of ${r.judged} shots)`}.${r.tips[0] ? ` Working on: ${r.tips[0].title.toLowerCase()}.` : ''}`;
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { b.textContent = 'Copy was blocked'; }
    setTimeout(() => { b.textContent = 'Copy my result'; }, 1600);
  }
});
$('results').addEventListener('change', (e) => { if (e.target.id === 'sens') { S.threshold = 1.05 - +e.target.value; redraw(); $('sens').focus({ preventScroll: true }); } });

/* ---------- past clips, kept in this browser only ---------- */
function remember(rep) {
  if (S.isDemo || rep.accuracy === null) return;
  const all = store.get('aimprint.past', []);
  S.savedId ??= Date.now();
  const item = { id: S.savedId, game: S.game.name, acc: rep.accuracy, shots: rep.judged };
  const i = all.findIndex((p) => p.id === S.savedId);
  if (i < 0) all.unshift(item); else all[i] = item;
  store.set('aimprint.past', all.slice(0, 20));
  drawPast();
}
function drawPast() {
  const all = store.get('aimprint.past', []);
  $('past').hidden = !all.length;
  $('pastList').innerHTML = all.map((p) => `<article><strong>${+p.acc}%</strong>${esc(p.game)}<br><small>${+p.shots} shots, ${esc(new Date(+p.id).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }))}</small></article>`).join('');
}
$('clearPast').addEventListener('click', () => { store.set('aimprint.past', []); drawPast(); });

drawGames();
drawPast();
