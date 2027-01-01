import { GAMES, gameById, ruleFor } from './games.js';
import { analyze, loadDetector, openVideo } from './analyze.js';
import { report, scores, PARTS, onTarget } from './score.js';
import { RANKS, rankOf, toNext, badge } from './ranks.js';
import { setupCompare } from './compare.js';
import { setupFinder } from './finder.js';
import { startBackdrop } from './backdrop.js';
import { setupAimTest } from './aimtest.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const precise = (t) => `${clock(t)}.${Math.floor((t % 1) * 10)}`;

const video = $('video'), overlay = $('overlay');
const light = startBackdrop($('world'));
const WHOLE = { x: 0, y: 0, w: 1, h: 1 };
const S = { pick: null, need: null, blob: null, url: null, isDemo: false, box: null, rect: WHOLE, aim: { x: 0.5, y: 0.5 }, raw: null, rep: null, edits: {}, added: [], threshold: 0.55, sel: null, run: null };

// The demo clip is a first-person game with hitmarkers and damage numbers, whatever game is picked.
const DEMO = { name: 'Demo clip', marker: true, numbers: true, view: 'first' };
const picked = () => (S.isDemo ? DEMO : S.pick ? gameById(S.pick) : null);
// What the clip itself shows beats the pick.
const game = () => (S.raw?.game ? gameById(S.raw.game) : picked() ?? gameById('other'));

/* ---------- picking a game ---------- */
// Games that share a logo, and how wide each one is drawn so they all look about the same size.
const LOGO = { fortnite: 'fortnite', cod: 'cod', cs2: 'cs2', valorant: 'valorant', warzone: 'cod', 'cod-mobile': 'cod', apex: 'apex', pubg: 'pubg', r6: 'r6', tarkov: 'tarkov', 'the-finals': 'the-finals', krunker: 'krunker', halo: 'halo', 'free-fire': 'free-fire', battlefield: 'battlefield', overwatch: 'overwatch', 'marvel-rivals': 'marvel-rivals', tf2: 'tf2', 'destiny-2': 'destiny-2',
  ...Object.fromEntries(['rivals-roblox', 'arsenal', 'phantom-forces', 'hypershot', 'frontlines', 'counter-blox'].map((k) => [k, 'roblox'])) };
const logo = (id, alt = '') => (LOGO[id] ? `<img src="logos/${LOGO[id]}.svg" alt="${alt}" decoding="async">` : '');
const READS = {
  fortnite: 'Reads your damage numbers, kills and building',
  cod: 'Reads your hitmarkers, ammo and movement',
  cs2: 'Reads your ammo, crosshair and stops',
  valorant: 'Reads your ammo, kills and abilities',
};
const WALL = ['rivals-roblox', 'apex', 'marvel-rivals', 'overwatch', 'r6', 'pubg', 'the-finals', 'tarkov', 'tf2', 'destiny-2', 'krunker', 'battlefield', 'halo', 'free-fire'];
const tick = '<svg class="tick" viewBox="0 0 40 40" aria-hidden="true"><path d="M8 21l8 8 16-18"/></svg>';
$('tiles').innerHTML = GAMES.slice(0, 4).map((g) => `<button type="button" class="card" data-id="${g.id}">${logo(g.id, esc(g.name))}<span>${READS[g.id]}</span>${tick}</button>`).join('');
$('wall').innerHTML = WALL.map((id) => `<button type="button" data-id="${id}" class="w-${LOGO[id]}">${logo(id, LOGO[id] === 'roblox' ? 'Roblox' : esc(gameById(id).name))}<span>${esc(gameById(id).name)}</span></button>`).join('');
let shown = '';
function drawGames() {
  const q = $('search').value.trim().toLowerCase();
  const list = GAMES.filter((g) => `${g.name} ${g.group}`.toLowerCase().includes(q));
  let group = '';
  $('gameList').innerHTML = list.map((g) => {
    const head = g.group !== group ? `<p>${esc(group = g.group)}</p>` : '';
    const on = g.id === S.pick;
    return `${head}<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-id="${g.id}"><i>${logo(g.id)}</i>${esc(g.name)}</button>`;
  }).join('') || '<p>No match. Pick “Any other shooter” and it will still work.</p><button type="button" role="radio" aria-checked="false" data-id="other">Any other shooter</button>';
  if (!$('gameList').querySelector('[tabindex="0"]')) $('gameList').querySelector('button')?.setAttribute('tabindex', '0');
  for (const b of $('pick').querySelectorAll('.card,.wall button')) b.setAttribute('aria-pressed', b.dataset.id === S.pick);
  if (S.pick !== shown) light(LOGO[shown = S.pick]);
  $('rule').textContent = S.isDemo ? '' : S.pick ? ruleFor(gameById(S.pick)) : 'Pick your game before you measure.';
  const other = S.pick && !READS[S.pick] && !WALL.includes(S.pick);
  $('more').textContent = other ? gameById(S.pick).name : 'More games';
  $('more').classList.toggle('on', !!other);
}
function pick(id, focus) {
  S.pick = id;
  drawGames();
  const b = $('gameList').querySelector(`[data-id="${id}"]`);
  if (focus) b?.focus();
  if (S.raw && !S.run) redraw();
}
/** Nothing is measured until a game is picked. back is the button that was pressed, to return to afterwards. */
function needGame(back) {
  if (S.pick) return false;
  S.need = back;
  $('need').hidden = false;
  $('pick').scrollIntoView({ block: 'center' });
  $('tiles').querySelector('button').focus({ preventScroll: true });
  return true;
}
/** After picking: back to the button they pressed. */
function afterPick() {
  const back = S.need;
  S.need = null; $('need').hidden = true;
  back?.scrollIntoView({ block: 'center' }); back?.focus({ preventScroll: true });
}
function openMenu(open, back) {
  $('menu').hidden = !open;
  $('more').setAttribute('aria-expanded', open);
  if (open) { $('search').value = ''; drawGames(); $('search').focus({ preventScroll: true }); } else if (back) $('more').focus();
}
$('more').addEventListener('click', () => openMenu($('menu').hidden));
$('pick').addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('menu').hidden) openMenu(false, true); });
addEventListener('pointerdown', (e) => { if (!$('menu').hidden && !e.target.closest('#menu,#more')) openMenu(false); });
for (const k of ['tiles', 'wall']) $(k).addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pick(b.dataset.id); afterPick(); } });
// Pointing at a game lights up its logos in the background.
$('pick').addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') light(LOGO[e.target.closest('[data-id]')?.dataset.id ?? S.pick]); });
$('pick').addEventListener('pointerleave', () => light(LOGO[S.pick]));
$('search').addEventListener('input', drawGames);
$('gameList').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pick(b.dataset.id); openMenu(false, true); afterPick(); } });
$('gameList').addEventListener('keydown', (e) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const all = [...$('gameList').querySelectorAll('button')], i = all.indexOf(document.activeElement);
  pick(all[(i + step + all.length) % all.length].dataset.id, true);
});
const openTest = setupAimTest($('test'), {
  onClip: () => { $('tool').scrollIntoView({ block: 'center' }); $('file').focus({ preventScroll: true }); },
  onChange: (best) => { if (best) $('testBtn').textContent = `Beat your ${best.acc}/100 on the aim test`; },
});
$('testBtn').addEventListener('click', openTest);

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
    S.rect = await openVideo(video, S.url);
    S.aim = { x: S.rect.x + S.rect.w / 2, y: S.rect.y + S.rect.h / 2 };
  } catch {
    $('viewer').hidden = true; $('drop').hidden = false; $('setup').hidden = true; $('tool').classList.remove('has');
    fail('This browser can’t open that video. Try an MP4 file, or open this page in Chrome or Edge.');
    return false;
  }
  $('drop').hidden = true;
  $('viewer').hidden = false;
  $('setup').hidden = false; $('tool').classList.add('has');
  video.controls = true;
  $('from').max = Math.max(0, video.duration - 2).toFixed(1);
  $('from').value = 0;
  $('fromOut').textContent = '0:00';
  $('go').disabled = false;
  $('go').textContent = 'Measure my aim';
  $('demo').textContent = 'Use a different clip'; $('testBtn').hidden = true;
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
  if (!f || S.run || versusBox.busy()) return;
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
function drawOverlay(target, verdict) {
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
  // Where the shot goes: a small cross, so the only thing drawn around anything is the mark around the enemy.
  const r = Math.max(4, H * 0.011);
  ink(() => { g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); }, 1.5, '#ffffff');
  if (target) {
    const w = Math.max(target.w * H + 6, 16), h = Math.max(target.h * H + 6, 22), x = cx + target.x * H - w / 2, y = cy + target.y * H - h / 2, c = Math.min(w, h) * 0.3;
    ink(() => { for (const [a, b, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { g.moveTo(a + c * sx, b); g.lineTo(a, b); g.lineTo(a, b + c * sy); } }, 3, col);
  }
}
/** The enemy's place at any moment of a measured clip, sliding evenly between the measured frames. */
function enemyAt(t) {
  const f = S.raw.frames;
  let a = 0, b = f.length - 1;
  if (t < f[0].t - 0.05 || t > f[b].t + 0.05) return null;
  while (b - a > 1) { const m = (a + b) >> 1; f[m].t <= t ? a = m : b = m; }
  const p = f[a].target, q = f[b].target;
  if (!p || !q || p.id !== q.id) return Math.abs(f[a].t - t) < Math.abs(f[b].t - t) ? p : q;
  const u = Math.max(0, Math.min(1, (t - f[a].t) / (f[b].t - f[a].t || 1))), mid = (k) => p[k] + (q[k] - p[k]) * u;
  return { ...p, x: mid('x'), y: mid('y'), w: mid('w'), h: mid('h') };
}
/** While a measured clip plays, the mark stays on the enemy, frame by frame. */
let watching = 0;
function watch() {
  const mine = ++watching;
  const step = (t) => {
    if (mine !== watching || S.run || !S.raw || video.paused) return;
    const shot = S.rep?.shots.findLast((s) => t >= s.t - 0.02 && t - s.t < 0.22), box = enemyAt(t);
    box ? drawOverlay(box, shot && shot.verdict !== 'unsure' ? shot.verdict : null) : clearOverlay();
    again();
  };
  const again = () => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback((_, m) => step(m.mediaTime)) : requestAnimationFrame(() => step(video.currentTime)));
  clearOverlay();
  again();
}

/* ---------- measuring ---------- */
async function run() {
  if (S.run || !S.blob || versusBox.busy() || finderBox.busy() || (!S.isDemo && needGame($('go')))) return;
  fail('');
  $('ammoLayer').hidden = $('aimLayer').hidden = true;
  $('ammoBtn').textContent = S.box ? 'Ammo number marked. Change it' : AMMO;
  $('aimBtn').textContent = S.aimSet ? 'Crosshair marked. Change it' : AIM;
  blank('Reading your clip');
  const ctl = S.run = new AbortController();
  document.body.classList.add('busy'); $('versus').inert = true;
  const start = +$('from').value, end = Math.min(video.duration - 0.02, start + +$('len').value);
  video.controls = false;
  $('live').hidden = false; $('liveBar').style.transform = 'scaleX(0)'; $('liveShots').textContent = $('livePct').textContent = '';
  clearOverlay();
  $('go').disabled = true; $('go').textContent = 'Measuring your aim';
  $('setup').inert = true; $('demo').disabled = true;
  $('viewer').scrollIntoView({ block: 'center' });
  try {
    S.raw = S.rep = null;
    $('total').hidden = $('improve').hidden = true;
    S.raw = await analyze(video, S.blob, { start, end, game: picked(), isDemo: S.isDemo, rect: S.rect, aim: S.aim, ammoBox: S.box, screen: $('screen'), signal: ctl.signal }, {
      onStage(text) { $('liveStage').textContent = text; },
      onShow(p) {
        $('liveBar').style.transform = `scaleX(${p.done})`;
        if (p.done) $('livePct').textContent = `${Math.round(p.done * 100)}%`;
        const n = `${p.shots} ${p.shots === 1 ? 'shot' : 'shots'}`;
        if (p.shots && $('liveShots').textContent !== n) $('liveShots').textContent = n;
        if (p.box !== undefined) { $('screen').hidden = false; p.box ? drawOverlay(p.box) : clearOverlay(); }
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
    document.body.classList.remove('busy'); $('versus').inert = false;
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

/* ---------- comparing two clips ---------- */
/** Only one clip is measured at a time. from is the part of the page that wants to start, which stays usable. */
const lockFrom = (from) => (on) => {
  if (on && (S.run || versusBox.busy() || finderBox.busy())) return false;
  video.pause();
  document.body.classList.toggle('busy', on);
  for (const id of ['tool', 'versus', 'sens']) if (id !== from) $(id).inert = on;
  return true;
};
const versusBox = setupCompare($('versus'), { game: () => (S.pick ? gameById(S.pick) : null), needGame, lock: lockFrom('versus') });

/* ---------- finding a sensitivity ---------- */
const finderBox = setupFinder($('sens'), {
  logo,
  lock: lockFrom('sens'),
  last: () => (S.rep && !S.isDemo ? { game: S.raw.game === 'warzone' || S.pick === 'warzone' ? 'cod' : S.raw.game ?? S.pick, raw: S.raw, rep: S.rep } : null),
  game: () => { const id = S.raw?.game ?? S.pick; return id === 'warzone' ? 'cod' : id; },
  // The weakest thing the last clip showed, if it was weak at all.
  weak() {
    const got = [['steadiness', 'shaky'], ['steady', 'inconsistent'], ['tracking', 'tracking'], ['flicks', 'flicks']].map(([id, problem]) => ({ problem, score: S.isDemo ? null : S.rep?.metrics.find((m) => m.id === id)?.score ?? null })).filter((q) => q.score !== null && q.score < 70);
    return got.sort((a, b) => a.score - b.score)[0]?.problem ?? null;
  },
});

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
  if (rep.accuracy === null) return ['Not enough to go on', 'Most of your shots had no clear hitmarker or enemy near them, so there is no score yet. Open the dashboard to mark each shot as a hit or a miss, or try a sharper clip.'];
  return [`${rep.hits} of ${rep.judged} shots hit`, ''];
}

/** Where the headline came from, in one plain line. */
function sources(rep) {
  const n = (k) => rep.shots.filter((s) => s.verdict === 'hit' && !s.edited && s.by === k).length;
  const say = [[n('number'), 'from damage numbers'], [n('marker'), 'from hitmarkers'], [n('kill'), S.raw.game === 'fortnite' ? 'from your eliminations and knocks' : 'from your kills in the kill feed'], [n('aim'), 'from your crosshair being on an enemy']].filter(([k]) => k);
  const shots = { count: 'Shots were counted from your ammo number', ammo: 'Shots were counted from your ammo number', sound: 'Shots were counted by sound', flash: 'Shots were counted from muzzle flashes' }[rep.from];
  return `${shots}.${say.length ? ` Hits: ${say.map(([k, t]) => `${k} ${t}`).join(', ')}.` : ''}`;
}

const CW = 560, CH = 250, PL = 62, PR = 12, PT = 14, PB = 56; // the chart's own drawing size
/** Distance from crosshair to enemy through the clip, with each shot underneath. */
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
  return `<h3>Your crosshair over time</h3><p>How far it was from the enemy, head or body. Lower is better, and gaps are moments with no enemy in view. Tap to see that moment.</p>
    <div class="plot" id="plot"><svg viewBox="0 0 ${CW} ${CH}" role="img" aria-label="Distance from crosshair to the enemy through the clip. Typical distance ${Math.round(seen.map((p) => p.d).sort((a, b) => a - b)[seen.length >> 1] * 100)} percent of the screen.">
      ${ticks.map((v) => `<path class="grid" d="M${PL} ${Y(v)}H${CW - PR}"/><text x="${PL - 8}" y="${Y(v) + 5}" text-anchor="end">${v ? `${+(v * 100).toFixed(1)}%` : 'On them'}</text>`).join('')}
      ${times.map((t) => `<text x="${X(t)}" y="${CH - 6}" text-anchor="middle">${clock(t)}</text>`).join('')}
      <path class="aimline" d="${path}"/>${marks}<path class="cross" id="cross" d="M0 ${PT}V${CH - PB + 28}" hidden/></svg><div class="tip" id="tip" hidden></div></div>
    <p class="key"><span><svg viewBox="0 0 14 14"><path class="aimline" d="M0 7h14"/></svg>Distance to the enemy</span><span><svg viewBox="0 0 14 14"><circle class="h" cx="7" cy="7" r="4.5"/></svg>Hit</span><span><svg viewBox="0 0 14 14"><path class="m" d="M3 3l8 8M3 11l8-8"/></svg>Miss</span></p>`;
}
const chartTime = (e) => { const r = $('plot').getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * CW; return S.raw.start + Math.max(0, Math.min(1, (x - PL) / (CW - PL - PR))) * (S.raw.end - S.raw.start); };

/* ---------- the four boxes ---------- */
/** All the ranks in order, with the player's own one lit up. */
const ladder = (mine) => { $('ladder').innerHTML = RANKS.map((r, i) => `<li${r === mine ? ' class="mine" aria-current="true"' : ''}>${badge(r, 56)}<b>${r.name}</b><span>${r.from}${RANKS[i + 1] ? ` to ${RANKS[i + 1].from - 1}` : ' to 100'}</span></li>`).join(''); };
ladder(null);
const BOXES = ['aim', 'move', 'track', 'dash'], SCORED = ['aim', 'move', 'track'];
/** Empties the boxes until there is a clip to talk about. */
function blank(note) {
  $('total').hidden = $('improve').hidden = true;
  ladder(null);
  $('ready').textContent = note ?? 'Press a box to see how it works';
  for (const id of SCORED) $(`pct-${id}`).hidden = true;
  for (const id of BOXES) $(`data-${id}`).innerHTML = `<p class="empty">${note ? 'Your numbers show up here when the clip has been read.' : S.blob ? 'Press “Measure my aim” to see your numbers here.' : 'Add a clip to see your numbers here.'}</p>`;
}
for (const id of BOXES) $(`box-${id}`).querySelector('button').addEventListener('click', (e) => {
  const open = $(`in-${id}`).hidden;
  $(`in-${id}`).hidden = !open;
  e.currentTarget.setAttribute('aria-expanded', open);
});
const outOf = (v) => (v === null ? '–' : `${v}<small>/100</small>`);
/** Rows of big numbers with a plain sentence each. Anything unknown shows a dash and says why. */
const facts = (rows) => `<dl class="facts">${rows.map(([name, big, note]) => `<div><dt>${esc(name)}</dt><dd><strong>${big ?? '–'}</strong>${note ? `<span>${esc(note)}</span>` : ''}</dd></div>`).join('')}</dl>`;
const some = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const middle = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const skill = (rep, id) => { const m = rep.metrics.find((q) => q.id === id); return [m.name, m.big ? `${esc(m.big)}${m.unit ? `<small>${esc(m.unit)}</small>` : ''}` : m.score === null ? null : `${m.score}<small>/100</small>`, m.value ?? m.need]; };

function aimBox(rep) {
  const near = rep.shots.filter((s) => s.target).length;
  const gaps = rep.shots.slice(1).map((s, i) => s.t - rep.shots[i].t).filter((g) => g > 0.03 && g < 0.3);
  return facts([...PARTS.aim.map((id) => skill(rep, id)), skill(rep, 'head'), ...(gaps.length > 2 ? [['Fastest fire', `${Math.round(60 / middle(gaps) / 10) * 10}<small>/min</small>`, 'Shots per minute while spraying']] : []), ['Shots with an enemy in sight', rep.shots.length ? `${near}<small> of ${rep.shots.length}</small>` : null, S.raw.detector ? '' : 'Enemy detection could not load in this browser. Try Chrome or Edge.']])
    + (near ? `<div class="map">${shotMap(rep)}</div>` : '');
}
function moveBox(rep) {
  return (scores(rep).move === null ? '<p class="empty">This clip didn’t show enough of how you move, so there is no score.</p>' : '') + facts(rep.metrics.filter((m) => PARTS.move.includes(m.id)).map((m) => skill(rep, m.id)));
}
function trackBox(rep) {
  const f = S.raw.frames, seen = f.filter((q) => q.target), span = S.raw.end - S.raw.start, d = rep.path.filter((p) => p.d !== null).map((p) => p.d);
  const held = scores(rep).track;
  let visits = 0; for (let i = 0; i < f.length; i++) if (f[i].target && (!f[i - 1]?.target || f[i - 1].target.id !== f[i].target.id)) visits++;
  return aimChart(rep) + facts([
    ['Crosshair on the enemy', held === null ? null : outOf(held), held === null ? skill(rep, 'tracking')[2] : 'Being on them for the whole fight would be 100'],
    ['Usual distance to the enemy', d.length > 7 ? (middle(d) < 0.0005 ? 'On them' : `${(middle(d) * 100).toFixed(1)}%`) : null, d.length > 7 ? (middle(d) < 0.0005 ? 'More than half the time an enemy was in view' : 'Of the screen’s height, while an enemy was in view') : 'Needs an enemy in view for longer.'],
    skill(rep, 'reaction'),
    ['Enemy in view', seen.length ? `${((seen.length / f.length) * span).toFixed(1)}<small>s</small>` : null, seen.length ? `Out of ${Math.round(span)} seconds, in ${some(visits, 'sighting')}` : 'No enemy was spotted in this part of the clip.'],
  ]);
}
function dashBox(rep) {
  const [h, sub] = headline(rep), n = (k) => rep.shots.filter((s) => s.verdict === 'hit' && s.by === k && !s.edited).length, miss = rep.shots.filter((s) => s.verdict === 'miss').length;
  const proof = [[n('number'), 'damage number'], [n('marker'), 'hitmarker'], [n('kill'), 'kill'], [n('aim'), 'crosshair on them', 'crosshair on them']].filter(([k]) => k).map(([k, a, b]) => some(k, a, b));
  const span = S.raw.end - S.raw.start, left = (t) => `${(((t - S.raw.start) / span) * 100).toFixed(2)}%`, counted = rep.from === 'count' || rep.from === 'ammo';
  return `<div class="score"><h3>Total accuracy</h3><div class="big">${outOf(rep.accuracy)}</div><p class="hits">${esc(h)}</p>${sub ? `<p>${esc(sub)}</p>` : ''}</div>
  ${facts([
    ['Hits', rep.shots.length ? rep.hits : null, proof.length ? `Proof: ${proof.join(', ')}` : ''],
    ['Misses', rep.shots.length ? miss : null, rep.misses?.where && rep.misses.share >= 40 ? `Most went ${rep.misses.where} of the enemy` : ''],
    ...(rep.unsure ? [['Not sure', rep.unsure, 'Left out of your score']] : []),
  ])}
  <h3>Check the shots</h3><p>Tap a time to see that moment. Tap Hit, Miss or Not sure to change it, or × if it wasn’t your shot.</p>
  <div class="line" id="line">${rep.shots.map((s) => `<i class="${s.verdict}" style="left:${left(s.t)}"></i>`).join('')}<u id="head" style="left:${left(S.sel ? +S.sel : S.raw.start)}"></u></div>
  <div class="chips">${rep.shots.map((s) => `<div class="chip ${s.verdict}${S.sel === s.id ? ' sel' : ''}"><button type="button" data-shot="${s.id}">${precise(s.t)}</button><button type="button" class="v" data-flip="${s.id}">${{ hit: s.dmg ? `Hit ${s.dmg}` : s.kill ? 'Kill' : 'Hit', miss: 'Miss', unsure: 'Not sure' }[s.verdict]}</button><button type="button" class="x" data-drop="${s.id}" aria-label="Remove the shot at ${precise(s.t)}">×</button></div>`).join('')}</div>
  ${counted ? '' : `<div class="tune"><label for="sens">Wrong number of shots? Slide until it matches.</label><input type="range" id="sens" min="0.15" max="0.9" step="0.05" value="${(1.05 - S.threshold).toFixed(2)}"><div class="ends"><span>Fewer shots</span><span>More shots</span></div></div>`}
  <div class="acts"><button type="button" class="quiet" id="add">Add a shot at the clip’s current time</button>${Object.keys(S.edits).length || S.added.length ? '<button type="button" class="quiet" id="undo">Undo my changes</button>' : ''}</div>
  ${rep.trust !== 'none' ? `<div class="trust"><b>${WORD[rep.trust]}</b><p>${esc(sources(rep))}</p>${rep.doubts.length ? `<ul>${rep.doubts.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}</div>` : ''}
  <div class="acts"><button type="button" class="quiet" id="copy">Copy my result</button><button type="button" class="quiet" id="again">Check another clip</button></div>`;
}

/** What to improve, right under the score: the weakest thing big and first, the others below it. */
function improve(rep) {
  const tip = (t, i) => `<article${i ? '' : ' class="first"'}>${i ? '' : '<p class="top1">Work on this first</p>'}<h3>${esc(t.title)}</h3><p class="why">${esc(t.why)} <b>${esc(t.proof)}.</b></p>
    <div class="how"><div><h4>Fix it</h4><p>${esc(t.fix)}</p></div><div><h4>Practise</h4><p>${esc(t.drill)}</p></div></div>${t.at != null ? `<button type="button" class="see" data-go="${t.at}">See it at ${precise(t.at)}</button>` : ''}</article>`;
  $('improve').hidden = !rep.tips.length && rep.accuracy === null;
  $('improve').innerHTML = `<h2 id="improveName">What to improve</h2>${rep.tips.length ? `<div class="tips">${rep.tips.map(tip).join('')}</div>` : '<p class="none">No clear weak spot in this clip. Try a longer or harder fight to find one.</p>'}`;
}
$('improve').addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) goTo(+b.dataset.go); });

function redraw() {
  const rep = S.rep = report(S.raw, { game: game(), threshold: S.threshold, edits: S.edits, added: S.added });
  const keepScroll = document.querySelector('.chips')?.scrollTop ?? 0;
  const draw = { aim: aimBox, move: moveBox, track: trackBox, dash: dashBox };
  for (const id of BOXES) $(`data-${id}`).innerHTML = draw[id](rep);
  const all = scores(rep), rank = rankOf(all.total);
  for (const id of SCORED) {
    const el = $(`pct-${id}`), r = rankOf(all[id]);
    el.innerHTML = `${badge(r, 60)}<span>${outOf(all[id])}${r ? `<i>${r.name}</i>` : ''}</span>`;
    el.hidden = false;
  }
  ladder(rank);
  const [h, sub] = headline(rep);
  $('total').innerHTML = `<h2>Total accuracy</h2><div class="huge">${outOf(all.total)}</div>${rank ? `<div class="won">${badge(rank, 92)}<b>${rank.name}</b></div>` : ''}<p class="tally">${esc(h)}${rank && toNext(all.total) ? `, ${toNext(all.total)}` : ''}</p><p class="note">${esc(rep.accuracy === null ? sub : S.isDemo ? 'Demo clip' : S.raw.game ? `Read as ${game().name}, from the look of your screen` : game().id === 'other' ? 'Game not recognised. Pick it at the top if a shot looks wrong.' : `Read as ${game().name}`)}</p>`;
  $('total').hidden = false;
  improve(rep);
  if (rep.tips.length) $('total').querySelector('.note').insertAdjacentHTML('beforebegin', '<a class="btn" href="#improve">See what to improve</a>');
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
video.addEventListener('play', () => { if (!S.run && S.raw) watch(); });
video.addEventListener('timeupdate', () => { if (S.raw && !S.run && $('head')) $('head').style.left = `${Math.max(0, Math.min(100, ((video.currentTime - S.raw.start) / (S.raw.end - S.raw.start)) * 100))}%`; });

$('results').addEventListener('click', async (e) => {
  const b = e.target.closest('button'), d = b?.dataset ?? {};
  if (e.target.closest('.plot')) return goTo(chartTime(e));
  const line = e.target.closest('.line');
  if (line) { const r = line.getBoundingClientRect(); return goTo(S.raw.start + ((e.clientX - r.left) / r.width) * (S.raw.end - S.raw.start)); }
  if (!b) return;
  if (d.shot) { S.sel = d.shot; const s = S.rep.shots.find((q) => q.id === d.shot); redraw(); goTo(s.t, s); }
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
    const r = S.rep, text = `My ${S.isDemo ? 'demo clip' : game().name} aim on Aimprint: ${r.accuracy === null ? 'not enough shots to score yet' : `${r.accuracy}/100, ${rankOf(r.accuracy).name} (${r.hits} of ${r.judged} shots hit)`}.${r.tips[0] ? ` Working on: ${r.tips[0].title.toLowerCase()}.` : ''}`;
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
  $('tip').innerHTML = `<b>${precise(t)}</b>${p.d === null ? 'No enemy in view' : `${(p.d * 100).toFixed(1)}% from the enemy`}${near ? `<br>Shot: ${{ hit: 'hit', miss: 'miss', unsure: 'not sure' }[shot.verdict]}` : ''}`;
  $('tip').style.cssText = x > CW * 0.7 ? `right:${100 - (x / CW) * 100 + 1.5}%` : `left:${(x / CW) * 100 + 1.5}%`;
});
$('results').addEventListener('pointerleave', () => { if ($('plot')) { $('tip').hidden = true; $('cross').setAttribute('hidden', ''); } });
$('results').addEventListener('change', (e) => { if (e.target.id === 'sens') { S.threshold = 1.05 - +e.target.value; redraw(); $('sens').focus({ preventScroll: true }); } });

drawGames();
