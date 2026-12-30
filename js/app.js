import { GAMES, gameById, ruleFor } from './games.js';
import { analyze, loadDetector, findPicture } from './analyze.js';
import { report, onTarget } from './score.js';
import { startRings } from './rings.js';
import { pickShots } from './audio.js';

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
const WHOLE = { x: 0, y: 0, w: 1, h: 1 };
const S = { pick: store.get('aimprint.pick', 'auto'), blob: null, url: null, isDemo: false, box: null, rect: WHOLE, aim: { x: 0.5, y: 0.5 }, raw: null, rep: null, edits: {}, added: [], threshold: 0.55, sel: null, run: null };

// The demo clip is a first-person game with hitmarkers, whatever game is picked.
const DEMO = { name: 'Demo clip', marker: true, numbers: false, view: 'first' };
const picked = () => (S.isDemo ? DEMO : S.pick === 'auto' ? null : gameById(S.pick));
// What the clip itself shows beats the pick.
const game = () => (S.raw?.game ? gameById(S.raw.game) : picked() ?? gameById('other'));

/* ---------- picking a game ---------- */
function drawGames() {
  const q = $('search').value.trim().toLowerCase();
  const list = GAMES.filter((g) => `${g.name} ${g.group}`.toLowerCase().includes(q));
  let group = '';
  $('gameList').innerHTML = list.map((g) => {
    const head = g.group !== group ? `<p>${esc(group = g.group)}</p>` : '';
    const on = g.id === S.pick;
    return `${head}<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-id="${g.id}">${esc(g.name)}</button>`;
  }).join('') || '<p>No match. Pick “Any other shooter” and it will still work.</p><button type="button" role="radio" aria-checked="false" data-id="other">Any other shooter</button>';
  if (!$('gameList').querySelector('[tabindex="0"]')) $('gameList').querySelector('button')?.setAttribute('tabindex', '0');
  const top = GAMES.slice(0, 4);
  $('tiles').innerHTML = [{ id: 'auto', name: 'Find my game' }, ...top].map((g) => `<button type="button" class="tile" aria-pressed="${g.id === S.pick}" data-id="${g.id}">${esc(g.name)}<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 21l8 8 16-18"/></svg></button>`).join('');
  $('rule').textContent = S.isDemo ? '' : S.pick === 'auto' ? 'Your game is worked out from the clip.' : ruleFor(gameById(S.pick));
  const other = S.pick !== 'auto' && !top.some((g) => g.id === S.pick);
  $('more').textContent = other ? gameById(S.pick).name : 'More games';
  $('more').classList.toggle('on', other);
}
function pick(id, focus) {
  S.pick = id;
  store.set('aimprint.pick', id);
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
/* ---------- loading a clip ---------- */
const fail = (msg) => { $('err').textContent = msg; $('err').hidden = !msg; };

const AMMO = 'Shots counted wrong? Mark your ammo number', AIM = 'Crosshair not in the middle? Show me where';

async function useClip(blob, isDemo = false) {
  S.run?.abort();
  fail('');
  if (S.url) URL.revokeObjectURL(S.url);
  Object.assign(S, { blob, url: URL.createObjectURL(blob), isDemo, box: null, aimSet: false, rect: WHOLE, aim: { x: 0.5, y: 0.5 }, raw: null, rep: null, edits: {}, added: [], sel: null });
  blank();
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
    $('viewer').hidden = true; $('drop').hidden = false; $('setup').hidden = true; $('tool').classList.remove('has');
    fail('This browser can’t open that video. Try an MP4 file, or open this page in Chrome or Edge.');
    return false;
  } finally { video.onloadeddata = video.onerror = video.onseeked = null; }
  $('drop').hidden = true;
  $('viewer').hidden = false;
  $('setup').hidden = false; $('tool').classList.add('has');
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
  const on = target && onTarget(target);
  const col = verdict === 'miss' ? '#ff7a5c' : verdict || on || !target ? '#8fe0ff' : '#ffffff';
  g.lineCap = 'round'; g.lineJoin = 'round';
  // A dark line under each bright one keeps it readable on any background.
  const ink = (path, w, c) => { g.beginPath(); path(); g.lineWidth = w + 2.5; g.strokeStyle = '#0b0b0b99'; g.stroke(); g.lineWidth = w; g.strokeStyle = c; g.stroke(); };
  ink(() => g.arc(cx, cy, H * (0.042 + pulse * 0.022), 0, 7), 2 + pulse * 2, pulse ? '#ffd9a0' : '#ffffff');
  if (target && fade > 0) {
    const w = Math.max(target.w * H, 12), h = Math.max(target.h * H, 18), x = cx + target.x * H - w / 2, y = cy + target.y * H - h / 2, c = Math.min(w, h) * 0.3;
    g.globalAlpha = fade;
    ink(() => { for (const [a, b, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { g.moveTo(a + c * sx, b); g.lineTo(a, b); g.lineTo(a, b + c * sy); } }, 3, col);
    if (target.head) {
      const q = target.head, r = Math.max(5, (Math.max(q.w, q.h) * H) / 2 + 2);
      ink(() => { const X = cx + q.x * H, Y = cy + q.y * H; g.moveTo(X + r, Y); g.arc(X, Y, r, 0, 7); }, 1.5, col);
    }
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
  blank('Reading your clip');
  const ctl = S.run = new AbortController();
  const start = +$('from').value, end = Math.min(video.duration - 0.02, start + +$('len').value);
  video.controls = false;
  $('live').hidden = false; $('liveBar').style.transform = 'scaleX(0)'; $('liveShots').textContent = '';
  clearOverlay();
  $('go').disabled = true; $('go').textContent = 'Measuring your aim';
  $('setup').inert = true; $('demo').disabled = true;
  $('viewer').scrollIntoView({ block: 'center' });
  try {
    S.raw = S.rep = null;
    $('total').hidden = true;
    S.raw = await analyze(video, S.blob, { start, end, game: picked(), isDemo: S.isDemo, rect: S.rect, aim: S.aim, ammoBox: S.box, screen: $('screen'), signal: ctl.signal }, {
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
    $('total').scrollIntoView();
    $('total').focus({ preventScroll: true });
  } catch (e) {
    if (e.name !== 'AbortError') { console.error(e); fail('Something went wrong while reading this clip. Try a shorter part of it, or save it as MP4 and try again.'); }
  } finally {
    if (S.run === ctl) S.run = null;
    if (!S.rep) blank();
    $('live').hidden = true; $('screen').hidden = true;
    $('setup').inert = false; $('demo').disabled = false;
    $('go').disabled = false; $('go').textContent = S.raw ? 'Measure again' : 'Measure my aim';
    video.controls = true;
    clearOverlay();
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
    return `<circle cx="${(200 + (u / m) * 58).toFixed(1)}" cy="${(170 + (v / m) * 122).toFixed(1)}" r="7" fill="${{ hit: '#1f7fae', miss: '#d8492c', unsure: '#8a8a8a' }[x.verdict]}" stroke="#22303a" stroke-width="2"/>`;
  }).join('');
  const rings = [30, 58, 86, 114, 142].map((r) => `<circle cx="200" cy="170" r="${r}"/>`).join('');
  return `<svg viewBox="0 0 400 340" role="img" aria-label="Where ${s.length} shots landed around the enemy">
    <g fill="none" stroke="#22303a" stroke-opacity=".2" stroke-width="2">${rings}</g>
    <path fill="#22303a" fill-opacity=".86" d="M200 48c17 0 28 13 28 31 0 13-6 24-14 30v7c26 5 44 17 47 40l5 62h-22l-5-44v118H161V174l-5 44h-22l5-62c3-23 21-35 47-40v-7c-8-6-14-17-14-30 0-18 11-31 28-31z"/>${dots}</svg>
    <p class="key"><span><i style="background:#1f7fae"></i>Hit</span><span><i style="background:#d8492c"></i>Miss</span></p>
    <p>${s.length ? `Where your crosshair was, compared with the enemy, on ${s.length} of ${rep.shots.length} shots.` : 'No enemies were spotted close to your shots, so the shot map is empty.'}</p>`;
}

function headline(rep) {
  if (!rep.shots.length && S.raw.count?.known) return ['No shots fired', 'Your ammo never went down in this part of the clip. Pick a part where you shoot.'];
  if (!rep.shots.length) return ['No shots found', 'Make sure you fire in this part of the clip. If there is music over it, mark your ammo number and measure again.'];
  if (rep.accuracy === null) return ['Not enough to go on', 'Most of your shots had no clear hitmarker or enemy near them, so there is no percentage yet. Open Shot-event matching to mark each shot as a hit or a miss, or try a sharper clip.'];
  const weak = rep.tips[0];
  return [`${rep.hits} of ${rep.judged} shots hit`, weak ? `Biggest thing to work on: ${weak.title.toLowerCase()}. ${weak.why}` : 'No clear weak spot in this clip. Try a longer or harder fight to find one.'];
}

/** Where the headline came from, in one plain line. */
function sources(rep) {
  const n = (k) => rep.shots.filter((s) => s.verdict === 'hit' && !s.edited && s.by === k).length;
  const say = [[n('number'), 'from damage numbers'], [n('marker'), 'from hitmarkers'], [n('kill'), S.raw.game === 'fortnite' ? 'from your eliminations and knocks' : 'from your kills in the kill feed'], [n('aim'), 'from your crosshair being on an enemy']].filter(([k]) => k);
  const shots = { count: 'Shots were counted from your ammo number', ammo: 'Shots were counted from your ammo number', sound: 'Shots were counted by sound', flash: 'Shots were counted from muzzle flashes' }[rep.from];
  return `${shots}.${say.length ? ` Hits: ${say.map(([k, t]) => `${k} ${t}`).join(', ')}.` : ''}`;
}

const CW = 560, CH = 250, PL = 46, PR = 12, PT = 14, PB = 56; // the chart's own drawing size
/** Distance from crosshair to head through the clip, with each shot underneath. */
function aimChart(rep) {
  const pts = rep.path, seen = pts.filter((p) => p.d !== null);
  if (seen.length < 8) return '';
  const t0 = S.raw.start, span = S.raw.end - t0, top = Math.max(0.1, Math.min(0.3, Math.ceil(Math.max(...seen.map((p) => p.d)) * 10) / 10));
  const X = (t) => PL + ((t - t0) / span) * (CW - PL - PR), Y = (d) => PT + (1 - Math.min(d, top) / top) * (CH - PT - PB);
  let path = '', last = null;
  for (const p of pts) { if (p.d === null) { last = null; continue; } path += `${last && p.t - last < 0.4 ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.d).toFixed(1)}`; last = p.t; }
  const ticks = [0, top / 2, top], step = [1, 2, 5, 10, 15, 30].find((v) => span / v <= 6) ?? 60;
  const times = []; for (let t = Math.ceil(t0 / step) * step; t <= S.raw.end; t += step) times.push(t);
  const sy = CH - PB + 20;
  const marks = rep.shots.map((q) => { const x = X(q.t).toFixed(1); return q.verdict === 'hit' ? `<circle class="h" cx="${x}" cy="${sy}" r="4.5"/>` : q.verdict === 'miss' ? `<path class="m" d="M${x - 4} ${sy - 4}l8 8M${x - 4} ${sy + 4}l8-8"/>` : `<circle class="q" cx="${x}" cy="${sy}" r="3"/>`; }).join('');
  return `<h3>Your crosshair over time</h3><p>How far it was from the enemy’s head. Lower is better, and gaps are moments with no enemy in view. Tap to see that moment.</p>
    <div class="plot" id="plot"><svg viewBox="0 0 ${CW} ${CH}" role="img" aria-label="Distance from crosshair to the enemy’s head through the clip. Typical distance ${Math.round(seen.map((p) => p.d).sort((a, b) => a - b)[seen.length >> 1] * 100)} percent of the screen.">
      ${ticks.map((v) => `<path class="grid" d="M${PL} ${Y(v)}H${CW - PR}"/><text x="${PL - 8}" y="${Y(v) + 5}" text-anchor="end">${v ? `${+(v * 100).toFixed(1)}%` : 'Head'}</text>`).join('')}
      ${times.map((t) => `<text x="${X(t)}" y="${CH - 6}" text-anchor="middle">${clock(t)}</text>`).join('')}
      <path class="aimline" d="${path}"/>${marks}<path class="cross" id="cross" d="M0 ${PT}V${CH - PB + 28}" hidden/></svg><div class="tip" id="tip" hidden></div></div>
    <p class="key"><span><svg viewBox="0 0 14 14"><path class="aimline" d="M0 7h14"/></svg>Distance to head</span><span><svg viewBox="0 0 14 14"><circle class="h" cx="7" cy="7" r="4.5"/></svg>Hit</span><span><svg viewBox="0 0 14 14"><path class="m" d="M3 3l8 8M3 11l8-8"/></svg>Miss</span></p>`;
}
const chartTime = (e) => { const r = $('plot').getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * CW; return S.raw.start + Math.max(0, Math.min(1, (x - PL) / (CW - PL - PR))) * (S.raw.end - S.raw.start); };

/* ---------- the six boxes ---------- */
const BOXES = ['yolo', 'ocr', 'move', 'audio', 'match', 'dash'];
/** Empties the boxes until there is a clip to talk about. */
function blank(note) {
  $('total').hidden = true;
  $('ready').textContent = note ?? 'Press a box to see what it tracks';
  for (const id of BOXES) $(`data-${id}`).innerHTML = `<p class="empty">${note ? 'Your numbers show up here when the clip has been read.' : S.blob ? 'Press “Measure my aim” to see your numbers here.' : 'Add a clip to see your numbers here.'}</p>`;
}
for (const id of BOXES) $(`box-${id}`).querySelector('button').addEventListener('click', (e) => {
  const open = $(`in-${id}`).hidden;
  $(`in-${id}`).hidden = !open;
  e.currentTarget.setAttribute('aria-expanded', open);
});
/** Rows of big numbers with a plain sentence each. Anything unknown shows a dash and says why. */
const facts = (rows) => `<dl class="facts">${rows.map(([name, big, note]) => `<div><dt>${esc(name)}</dt><dd><strong>${big ?? '–'}</strong>${note ? `<span>${esc(note)}</span>` : ''}</dd></div>`).join('')}</dl>`;
const some = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const middle = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const share = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : null);
const skill = (rep, id) => { const m = rep.metrics.find((q) => q.id === id); return [m.name, m.big ? `${esc(m.big)}${m.unit ? `<small>${esc(m.unit)}</small>` : ''}` : m.score === null ? null : `${m.score}<small>/100</small>`, m.value ?? m.need]; };

function yoloBox(rep) {
  const f = S.raw.frames, seen = f.filter((q) => q.target), span = S.raw.end - S.raw.start;
  let visits = 0; for (let i = 0; i < f.length; i++) if (f[i].target && (!f[i - 1]?.target || f[i - 1].target.id !== f[i].target.id)) visits++;
  const near = rep.shots.filter((s) => s.target).length;
  return facts([
    ['Enemy in view', seen.length ? `${((seen.length / f.length) * span).toFixed(1)}<small>s</small>` : null, seen.length ? `Out of ${Math.round(span)} seconds, in ${some(visits, 'sighting')}` : S.raw.detector ? 'No enemy was spotted in this part of the clip.' : 'Enemy detection could not load in this browser. Try Chrome or Edge.'],
    ['Head located', share(seen.filter((q) => q.target.head).length, seen.length), seen.length ? 'Of the time an enemy was in view' : ''],
    ['Shots with an enemy in sight', rep.shots.length ? `${near}<small> of ${rep.shots.length}</small>` : null, ''],
  ]) + (near ? `<div class="map">${shotMap(rep)}</div>` : '');
}
function ocrBox(rep) {
  const c = S.raw.count?.shots ?? [], left = c.map((s) => s.left).filter((v) => v != null);
  const reloads = left.filter((v, i) => i && v > left[i - 1]).length;
  const popped = rep.shots.filter((s) => s.dmg), banner = S.raw.game === 'fortnite', feed = game().feed || banner;
  return facts([
    ['Shots counted from ammo', S.raw.count?.known ? c.length : c.length || null, S.raw.count?.known && !c.length ? 'Your ammo never went down' : c.length ? `Read clearly ${Math.round(S.raw.count.sure * 100)}% of the time` : 'No ammo number could be followed in this clip. If yours is on screen, use “Mark your ammo number” by your clip and measure again.'],
    ['Ammo', left.length ? `${left[0] + 1}<small> to </small>${left.at(-1)}` : null, left.length ? (reloads ? `With ${some(reloads, 'reload')} on the way` : 'No reload seen') : ''],
    [banner ? 'Eliminated or knocked' : 'Kills in the feed', feed ? S.raw.kills.length : null, banner ? 'Read from the message in the middle of the screen' : feed ? 'Your own kills only' : 'Kills are read in CS2, Valorant and Fortnite.'],
    ['Damage numbers', popped.length || null, popped.length ? `${popped.reduce((a, s) => a + s.dmg, 0)} damage added up` : 'None popped up after your shots.'],
  ]);
}
function moveBox(rep) {
  const d = rep.path.filter((p) => p.d !== null).map((p) => p.d);
  return aimChart(rep) + facts([
    ['Usual distance to the head', d.length > 7 ? `${(middle(d) * 100).toFixed(1)}%` : null, d.length > 7 ? 'Of the screen’s height, while an enemy was in view' : 'Needs an enemy in view for longer.'],
    skill(rep, 'placement'), skill(rep, 'flicks'), skill(rep, 'steadiness'),
  ]);
}
function audioBox(rep) {
  if (S.raw.sound !== 'ok') return facts([['Gunshots heard', null, 'This clip has no game sound, so your shots were found from the picture only.']]);
  const heard = pickShots(S.raw.onsets, S.threshold), c = rep.shots.filter((s) => !s.added);
  const both = c.filter((s) => heard.some((h) => Math.abs(h.t - s.t) < 0.08)).length;
  const gaps = c.slice(1).map((s, i) => s.t - c[i].t).filter((g) => g > 0.03 && g < 0.3), span = S.raw.end - S.raw.start, q = S.raw.clarity;
  const W = 560, bars = S.raw.onsets.map((o) => { const x = (((o.t - S.raw.start) / span) * W).toFixed(1), h = 6 + o.p * 58, on = heard.some((k) => Math.abs(k.t - o.t) < 0.01); return `<path class="${on ? 'bang' : 'noise'}" d="M${x} ${(35 - h / 2).toFixed(1)}v${h.toFixed(1)}"/>`; }).join('');
  return `<div class="sound"><svg viewBox="0 0 ${W} 70" role="img" aria-label="${some(heard.length, 'gunshot')} heard through the clip">${bars}</svg><p class="key"><span><svg viewBox="0 0 14 14"><path class="bang" d="M7 1v12"/></svg>Gunshot</span><span><svg viewBox="0 0 14 14"><path class="noise" d="M7 3v8"/></svg>Other sound</span></p></div>` + facts([
    ['Gunshots heard', heard.length, q >= 0.75 ? 'The sound is clear.' : q >= 0.5 ? 'Some other noise is mixed in.' : 'Music, voices or other guns make this hard to hear.'],
    S.raw.count ? ['Agrees with your ammo', share(both, c.length), `${both} of ${some(c.length, 'shot')} heard at the same moment`] : null,
    ['Fastest fire', gaps.length > 2 ? `${Math.round(60 / middle(gaps) / 10) * 10}<small>/min</small>` : null, gaps.length > 2 ? 'Shots per minute while spraying' : 'Needs a burst of shots.'],
  ].filter(Boolean));
}
function matchBox(rep) {
  const n = (k) => rep.shots.filter((s) => s.verdict === 'hit' && s.by === k && !s.edited).length, miss = rep.shots.filter((s) => s.verdict === 'miss').length;
  const proof = [[n('number'), 'damage number'], [n('marker'), 'hitmarker'], [n('kill'), 'kill'], [n('aim'), 'crosshair on them', 'crosshair on them']].filter(([k]) => k).map(([k, a, b]) => some(k, a, b));
  const span = S.raw.end - S.raw.start, left = (t) => `${(((t - S.raw.start) / span) * 100).toFixed(2)}%`, counted = rep.from === 'count' || rep.from === 'ammo';
  return facts([
    ['Hits', rep.shots.length ? rep.hits : null, proof.length ? `Proof: ${proof.join(', ')}` : rep.shots.length ? '' : 'No shots were found. Make sure you fire in this part of the clip.'],
    ['Misses', rep.shots.length ? miss : null, rep.misses?.where && rep.misses.share >= 40 ? `Most went ${rep.misses.where} of the enemy` : ''],
    ...(rep.unsure ? [['Not sure', rep.unsure, 'Left out of your accuracy']] : []),
    skill(rep, 'spray'),
  ]) + `<h3>Check the shots</h3><p>Tap a time to see that moment. Tap Hit, Miss or Not sure to change it, or × if it wasn’t your shot.</p>
    <div class="line" id="line">${rep.shots.map((s) => `<i class="${s.verdict}" style="left:${left(s.t)}"></i>`).join('')}<u id="head" style="left:${left(S.sel ? +S.sel : S.raw.start)}"></u></div>
    <div class="chips">${rep.shots.map((s) => `<div class="chip ${s.verdict}${S.sel === s.id ? ' sel' : ''}"><button type="button" data-shot="${s.id}">${precise(s.t)}</button><button type="button" class="v" data-flip="${s.id}">${{ hit: s.dmg ? `Hit ${s.dmg}` : s.kill ? 'Kill' : 'Hit', miss: 'Miss', unsure: 'Not sure' }[s.verdict]}</button><button type="button" class="x" data-drop="${s.id}" aria-label="Remove the shot at ${precise(s.t)}">×</button></div>`).join('')}</div>
    ${counted ? '' : `<div class="tune"><label for="sens">Wrong number of shots? Slide until it matches.</label><input type="range" id="sens" min="0.15" max="0.9" step="0.05" value="${(1.05 - S.threshold).toFixed(2)}"><div class="ends"><span>Fewer shots</span><span>More shots</span></div></div>`}
    <div class="acts"><button type="button" class="quiet" id="add">Add a shot at the clip’s current time</button>${Object.keys(S.edits).length || S.added.length ? '<button type="button" class="quiet" id="undo">Undo my changes</button>' : ''}</div>`;
}
function dashBox(rep) {
  const [h, sub] = headline(rep);
  return `<div class="score"><h3>Total accuracy</h3><div class="big">${rep.accuracy === null ? '–' : `${rep.accuracy}<sup>%</sup>`}</div><p class="hits">${esc(h)}</p><p>${esc(sub)}</p></div>
  ${facts(['head', 'reaction', 'tracking', 'steady'].map((id) => skill(rep, id)))}
  ${rep.trust !== 'none' ? `<div class="trust"><b>${WORD[rep.trust]}</b><p>${esc(sources(rep))}</p>${rep.doubts.length ? `<ul>${rep.doubts.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}</div>` : ''}
  ${rep.tips.length ? `<h3>What to improve</h3><div class="fix">${rep.tips.map((t) => `<section><h4>${esc(t.title)}</h4><p>${esc(t.why)} <b>${esc(t.proof)}.</b></p><p><b>Fix it:</b> ${esc(t.fix)}</p><p><b>Practise:</b> ${esc(t.drill)}</p>${t.at != null ? `<button type="button" class="quiet" data-go="${t.at}">See it at ${precise(t.at)}</button>` : ''}</section>`).join('')}</div>` : ''}
  <div class="acts"><button type="button" class="quiet" id="copy">Copy my result</button><button type="button" class="quiet" id="again">Check another clip</button></div>`;
}

function redraw() {
  const rep = S.rep = report(S.raw, { game: game(), threshold: S.threshold, edits: S.edits, added: S.added });
  const keepScroll = document.querySelector('.chips')?.scrollTop ?? 0;
  const draw = { yolo: yoloBox, ocr: ocrBox, move: moveBox, audio: audioBox, match: matchBox, dash: dashBox };
  for (const id of BOXES) $(`data-${id}`).innerHTML = draw[id](rep);
  const [h, sub] = headline(rep);
  $('total').innerHTML = `<h2>Total accuracy</h2><div class="huge">${rep.accuracy === null ? '–' : `${rep.accuracy}%`}</div><p class="tally">${esc(h)}</p><p class="note">${esc(rep.accuracy === null ? sub : S.isDemo ? 'Demo clip' : S.raw.game ? `Read as ${game().name}, from the look of your screen` : game().id === 'other' ? 'Game not recognised. Pick it at the top if a shot looks wrong.' : `Read as ${game().name}`)}</p>`;
  $('total').hidden = false;
  $('ready').textContent = 'Press a box for the details';
  document.querySelector('.chips').scrollTop = keepScroll;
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
  if (e.target.closest('.plot')) return goTo(chartTime(e));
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
    const r = S.rep, text = `My ${S.isDemo ? 'demo clip' : game().name} aim on Aimprint: ${r.accuracy === null ? 'not enough shots to score yet' : `${r.accuracy}% (${r.hits} of ${r.judged} shots)`}.${r.tips[0] ? ` Working on: ${r.tips[0].title.toLowerCase()}.` : ''}`;
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { b.textContent = 'Copy was blocked'; }
    setTimeout(() => { b.textContent = 'Copy my result'; }, 1600);
  }
});
$('results').addEventListener('pointermove', (e) => {
  if (!$('plot')) return;
  const over = !!e.target.closest('.plot');
  $('tip').hidden = !over; $('cross').toggleAttribute('hidden', !over);
  if (!over) return;
  const t = chartTime(e), p = S.rep.path.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
  const shot = S.rep.shots.reduce((a, b) => (Math.abs(b.t - t) < Math.abs((a?.t ?? 1e9) - t) ? b : a), null), near = shot && Math.abs(shot.t - t) < (S.raw.end - S.raw.start) / 90;
  const x = PL + ((t - S.raw.start) / (S.raw.end - S.raw.start)) * (CW - PL - PR);
  $('cross').setAttribute('transform', `translate(${x.toFixed(1)} 0)`);
  $('tip').innerHTML = `<b>${precise(t)}</b>${p.d === null ? 'No enemy in view' : `${(p.d * 100).toFixed(1)}% from the head`}${near ? `<br>Shot: ${{ hit: 'hit', miss: 'miss', unsure: 'not sure' }[shot.verdict]}` : ''}`;
  $('tip').style.cssText = x > CW * 0.7 ? `right:${100 - (x / CW) * 100 + 1.5}%` : `left:${(x / CW) * 100 + 1.5}%`;
});
$('results').addEventListener('pointerleave', () => { if ($('plot')) { $('tip').hidden = true; $('cross').setAttribute('hidden', ''); } });
$('results').addEventListener('change', (e) => { if (e.target.id === 'sens') { S.threshold = 1.05 - +e.target.value; redraw(); $('sens').focus({ preventScroll: true }); } });

drawGames();
