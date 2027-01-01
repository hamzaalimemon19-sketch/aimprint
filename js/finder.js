// The sensitivity finder: one question at a time, then a result to play with.
import { ROOM, sensGame, pickOf, gameOn, gamesOn, bloxOn, dpiFor, toCm, toSens, written, chart, bandOf, span, padValue, padText, padSettings, mouseSettings, match, typeOf } from './sens.js';
import { extras } from './extras.js';
import { canFollow, toDesk, follow } from './mouse.js';
import { crosshair, drawCrosshair, smallCrosshair, COLOURS } from './crosshair.js';
import { slotHtml, makeSlot } from './slot.js';
import { readAim } from './clip.js';
import { report } from './score.js';
import { GAMES } from './games.js';
import { GRIP, TICK, gripTest, gripText, meter } from './grip.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const LINK = 'https://hamzaalimemon19-sketch.github.io/aimprint/#sens';
const KEY = 'aimprint.sens';
const saved = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return ['mouse', 'pad'].includes(a?.device) && gamesOn(a.device).some((g) => g.id === a.game) && a.level && match(a).cm > 0 ? a : null; } catch { return null; } };
const save = (a) => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* private mode */ } };

// The fifth playstyle goes by what the game is about.
const FIRST = { fortnite: ['Builder', 'You build and edit in every fight'], overwatch: ['Flanker', 'You come in from behind'], 'marvel-rivals': ['Flanker', 'You come in from behind'], tf2: ['Flanker', 'You come in from behind'] };
const RUSHER = ['Rusher', 'You’re the first one in'], ENTRY = ['Entry fragger', 'You’re the first one through the door'];
const MOUSE = '<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M30 5c-11 0-17 7-17 17v16c0 10 7 17 17 17s17-7 17-17V22c0-10-6-17-17-17zM30 5v20M13 25h34"/></svg>';
const STICKS = '<svg viewBox="0 0 80 60" aria-hidden="true"><path d="M22 11h36c9 0 13 6 15 16l4 18c1 7-7 10-12 5l-8-9H23l-8 9c-5 5-13 2-12-5l4-18c2-10 6-16 15-16zM19 24h10M24 19v10M56 19v.1M62 25v.1M50 25v.1"/><circle cx="33" cy="34" r="4"/><circle cx="47" cy="34" r="4"/></svg>';
const at = (a) => gameOn(a.device, pickOf(a)), mouse = (a) => a.device !== 'pad', shaky = (a) => mouse(a) && a.problem === 'shaky';
// on: when the question is worth asking, from the answers before it.
const QUESTIONS = [
  { id: 'device', ask: 'What do you play on?', options: () => [['mouse', 'Mouse and keyboard', 'You get a mouse DPI and a sensitivity'], ['pad', 'Controller', 'You get a stick sensitivity and a deadzone']] },
  { id: 'game', ask: 'Which game is it for?', options: (a) => gamesOn(a.device).map((g) => [g.id, g.name]) },
  { id: 'sub', ask: 'Which Roblox game?', on: (a) => a.game === 'roblox', options: (a) => bloxOn(a.device).map((g) => [g.id, g.name]) },
  { id: 'clip', ask: 'Do you have a clip of you playing?', options: () => [['skip', 'I don’t have a clip', 'You answer a few more questions instead']] },
  { id: 'current', ask: 'What are your settings now?', on: (a) => !mouse(a) || !!at(a).yaw || !!at(a).open, options: (a) => {
    const g = at(a), rows = chart(g), high = { ...rows[3], to: 0 }, byTurn = !g.yaw || !!g.own;
    const words = { vlow: 'Far below the default', low: 'Below the default', medium: 'Around the default', high: 'Above the default' };
    const swipe = { vlow: 'More than one swipe to turn round', low: 'One long swipe to turn round', medium: 'A normal swipe to turn round', high: 'A short swipe to turn round' };
    const note = (k) => { const band = k === 'high' ? high : rows.find((b) => b.id === k); return g.def ? words[k] : g.pad ? span(g, 0, k === 'high' && g.tops ? { id: 'high', to: 0 } : band) : byTurn ? swipe[k] : `${span(g, dpiFor(g), band)} at ${dpiFor(g)} DPI`; };
    return [['vlow', 'Very low', note('vlow')], ['low', 'Low', note('low')], ['medium', 'Medium', note('medium')], ['high', 'High', note('high')], ['unknown', 'I don’t know', 'That’s fine too']];
  } },
  { id: 'turn', ask: 'How far does your mouse go to spin all the way round?', on: (a) => mouse(a) && (at(a).roblox || at(a).open ? a.current === 'exact' : !at(a).yaw), options: () => [['card', 'A flick of the wrist'], ['paper', 'A short swipe'], ['sheet', 'Half my mouse pad'], ['board', 'Nearly my whole mouse pad'], ['more', 'More than one swipe'], ['skip', 'I don’t know']] },
  { id: 'problem', ask: 'What’s your biggest problem?', options: (a) => [['shaky', 'My aim feels shaky', mouse(a) && canFollow() ? 'My hand shakes. Next we find the right grip for you' : 'My hands shake'], ['turn', 'I can’t turn around fast enough'], ['inconsistent', 'My aim is inconsistent'], ['tracking', 'I struggle with tracking enemies'], ['flicks', 'I struggle with flick shots']] },
  { id: 'grip', ask: 'Let’s find the right grip for your hand', on: (a) => shaky(a) && canFollow(), options: () => [['skip', 'Skip this']] },
  { id: 'when', ask: (a) => (a.told?.includes('problem') ? 'When does your aim go wrong most?' : 'When does that happen?'), on: (a) => mouse(a) && !!at(a).aim?.some((q) => q.normal || q.same || a.aim?.[q.id]), options: () => [['hip', 'When I’m not aiming down sights'], ['ads', 'When I aim down sights or scope in'], ['both', 'Both']] },
  { id: 'style', ask: 'What’s your playstyle?', options: (a) => [['aggressive', 'Aggressive', 'You go looking for fights'], ['defensive', 'Defensive', 'You hold a spot and wait'], ['balanced', 'Balanced', 'A bit of both'], ['sniper', 'Sniper or precision', 'You pick people off from far away'], ['entry', ...(FIRST[a.game] ?? (['cs2', 'valorant', 'r6', 'bloxstrike', 'counter-blox', 'operation-one', 'one-tap'].includes(pickOf(a)) ? ENTRY : RUSHER))]] },
  { id: 'feel', ask: 'How do you prefer your aim?', options: () => [['smooth', 'Smooth and controlled'], ['fast', 'Fast and responsive'], ['precise', 'Precise and stable'], ['mix', 'A mix of everything']] },
  { id: 'drift', on: (a) => !mouse(a), ask: 'Does your aim move when you let go of the stick?', options: () => [['none', 'No, it stays still'], ['little', 'A little'], ['lots', 'Yes, a lot'], ['unsure', 'I don’t know', 'You can test it at the end']] },
  { id: 'room', on: mouse, ask: 'How much room does your mouse have?', options: () => [['small', 'Not much', 'About as wide as a sheet of paper'], ['medium', 'A normal mouse mat', 'About 40 cm across'], ['large', 'Lots', 'A desk-sized mat']] },
  { id: 'others', ask: 'Do you play other Roblox shooters too?', on: (a) => mouse(a) && match(a).both, options: (a) => [['yes', 'Yes', `Your Roblox camera sensitivity stays, so they don’t change. Only the one inside ${at(a).id === 'roblox-other' ? 'this game' : at(a).name} does`], ['no', 'No, just this one', 'Your Roblox camera sensitivity changes, because it’s the finer one']] },
  { id: 'level', ask: 'What’s your experience level?', options: () => [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced'], ['pro', 'Professional']] },
  // The quick ones. By now there is a result already, so these can be skipped.
  { id: 'flick', quick: true, ask: 'When you flick to an enemy, what happens?', options: () => [['past', 'I go past them'], ['short', 'I stop before them'], ['good', 'I land on them'], ['unsure', 'I don’t know']] },
  { id: 'follow', quick: true, ask: 'When an enemy runs past, where is your crosshair?', options: () => [['behind', 'Behind them'], ['ahead', 'In front of them'], ['good', 'On them'], ['unsure', 'I don’t know']] },
  { id: 'guns', quick: true, ask: 'Which guns do you use most?', options: () => [['close', 'Shotguns and SMGs'], ['rifle', 'Rifles'], ['far', 'Snipers'], ['all', 'A bit of everything']] },
  { id: 'hand', quick: true, on: mouse, ask: 'What moves when you aim?', options: () => [['wrist', 'Just my wrist'], ['arm', 'My whole arm'], ['both', 'Both']] },
  { id: 'edge', quick: true, on: mouse, ask: 'Do you run out of mouse pad in a fight?', options: () => [['often', 'Yes, a lot'], ['some', 'Sometimes'], ['never', 'Never']] },
  { id: 'since', quick: true, on: (a) => a.current && a.current !== 'unknown', ask: 'How long have you used your settings?', options: () => [['days', 'A few days'], ['months', 'Weeks or months'], ['years', 'A year or more']] },
];

/* The scale runs from slow on the left to fast on the right, evenly in how it feels. */
const place = (g, cm) => { const [slow, fast] = g?.pad ? [2.1, 0.45] : [95, 14]; return (100 * Math.log(slow / Math.max(fast, Math.min(slow, cm)))) / Math.log(slow / fast); };
const TICKS = Array.from({ length: 41 }, (_, i) => `<i${i % 5 ? '' : ' class="big"'}></i>`).join('');
const scale = (inner) => `<div class="scale"><div class="ticks" aria-hidden="true">${TICKS}</div>${inner}<div class="ends" aria-hidden="true"><span>Slower</span><span>Faster</span></div></div>`;

/** Where the controller numbers come from and how to use them. */
const padHelp = (g, slow) => `<p>${g.def ? `Guides don’t agree on a number for ${g.id === 'other' ? 'every game' : esc(g.name)}, so go by the default. Put the sensitivity back to default, then set it to ${written(g, 0, slow)} of that. If the default is 10, that’s ${(padValue(g, slow) / 10).toFixed(1)}.` : 'You find these in the game’s controller settings. They start from player guides, not from the makers of the game.'} ${g.note ? esc(g.note.replace('SCALE', Math.max(1, Math.round(g.old / slow)))) : ''}</p>
  <p><b>Check it:</b> push the stick all the way and try to stop right on a door or a pole behind you. If you keep going past it, go one step lower.</p>`;
/** Where to type the mouse settings, and how to check them. */
const mouseHelp = (g, a, m, turn) => `<p>Set the DPI in your mouse’s own app, like Logitech G HUB or Razer Synapse. ${g.roblox ? `For the camera sensitivity, press Esc in Roblox, open Settings and type it next to Camera Sensitivity.${g.own || g.aim ? ` The others are in the settings inside ${g.id === 'roblox-other' ? 'your game' : esc(g.name)}, and their names can be a little different there.` : ''}` : ''}</p>
  <p><b>Check it:</b> ${canFollow() ? 'try it with your mouse in the box below, and feel how far one full turn is.' : `one full turn takes about ${turn} cm of mouse.`} Make the same slide in ${/other/.test(g.id) ? 'your game' : esc(g.name)}, and you should spin all the way round once. ${m.guess ? 'You didn’t say how far your mouse goes for a full turn, and this game’s scale isn’t known, so this is a guess. Answer again and do the slides to get it right.' : a.turn === 'cm' && !m.exact ? 'This is worked out from your three slides.' : g.rough ? 'This game’s scale was measured by players and isn’t official, so if you turn too far, go a little lower.' : 'If you turn too far, go a little lower.'}</p>`;
const STICK_TEST = `<article class="box"><div class="in stick"><h3>Test your stick</h3><p class="how">Connect your controller to this device and press any button on it.</p>
  <svg class="view" viewBox="-110 -110 220 220" aria-hidden="true"><circle r="100"/><circle class="zone" r="0"/><circle class="dot" r="9"/></svg><button type="button" class="go" disabled>Measure my drift</button><p class="turned" role="status"></p></div></article>`;
/** Shows the right stick live, and measures how far from the middle it rests. */
function stickTest(box, g) {
  const $ = (q) => box.querySelector(q), dot = $('.dot'), out = $('.turned'), go = $('.go');
  let far = null, until = 0, seen = false;
  const tick = () => {
    if (!box.isConnected) return;
    requestAnimationFrame(tick);
    const p = [...(navigator.getGamepads?.() ?? [])].find((q) => q?.connected && q.axes.length >= 4);
    if (!!p !== seen) { seen = !!p; $('.how').textContent = seen ? 'This is your right stick. Move it around, then let go and measure.' : 'Connect your controller to this device and press any button on it.'; if (far === null) go.disabled = !seen; }
    if (!p) return;
    const [x, y] = [p.axes[2], p.axes[3]];
    dot.setAttribute('cx', x * 100); dot.setAttribute('cy', y * 100);
    if (far === null) return;
    far = Math.max(far, Math.hypot(x, y));
    if (performance.now() < until) return;
    const off = far * 100, need = Math.ceil(off) + 2;
    $('.zone').setAttribute('r', Math.min(100, need));
    out.textContent = off > 40 ? 'The stick was being pushed. Let go of it and measure again.' : `Your stick rests ${off.toFixed(1)} away from the middle, out of 100. A deadzone of about ${g.id === 'destiny-2' ? (need / 100).toFixed(2) : need} is enough${g.dead && !Array.isArray(g.dead[0]) ? ', so use that instead of the one above' : ' in games that use numbers'}.`;
    far = null; go.disabled = false;
  };
  go.addEventListener('click', () => { far = 0; until = performance.now() + 2000; go.disabled = true; out.textContent = 'Let go of the stick'; });
  tick();
}

/**
 * logo(id) draws a game's logo, game() gives the game picked on the page or null, and
 * weak() gives the problem the last measured clip showed ('shaky', 'tracking', ...) or null,
 * last() gives { game, raw, rep } of that clip or null, and lock(true) is called while a clip is measured here; it returns false if
 * something else is already running.
 */
export function setupFinder(box, { logo, game, weak, last, lock }) {
  const $ = (q) => box.querySelector(q), start = $('.begin'), quiz = $('.quiz'), result = $('.match'), again = $('.last');
  let a = {}, step = 0, ctl = null;
  // What a clip already answered isn't asked again.
  const list = () => QUESTIONS.filter((q, i) => (!q.on || (i > 1 && a.game && q.on(a))) && !a.told?.includes(q.id));

  const show = (which) => { start.hidden = which !== 'start'; quiz.hidden = which !== 'quiz'; result.hidden = which !== 'result'; again.hidden = !saved(); };
  const begin = () => {
    a = {}; step = 0;
    quiz.innerHTML = `<div class="top"><button type="button" class="quiet back">Back</button><p class="step"></p><button type="button" class="quiet leave">Close</button></div>
      <div class="q"></div>${scale('<b class="pin me" aria-hidden="true"></b>')}`;
    $('.back').addEventListener('click', () => { ctl?.abort(); step--; ask(); });
    $('.leave').addEventListener('click', () => { ctl?.abort(); show('start'); $('.begin .go').focus(); });
    show('quiz'); ask();
    box.scrollIntoView();
  };

  let reel = null, kept = null; // kept: the last clip measured here, so Back doesn't lose it
  function ask() {
    reel?.free(); reel = null;
    const all = list(), q = all[step], hint = q.id === 'problem' ? weak() : null, clip = game() ? sensGame(game()) : {}, had = a[q.id] ?? (q.id === 'game' ? (clip.roblox ? 'roblox' : clip.id) : q.id === 'sub' ? clip.id : null);
    $('.step').textContent = `Question ${step + 1} of ${all.length}`;
    $('.back').style.visibility = step ? '' : 'hidden';
    const g = step > 1 ? at(a) : null, form = q.id === 'current' ? numbers(g) : q.id === 'turn' && canFollow() ? SPIN(!a.dpi) : q.id === 'grip' ? GRIP(g.id, /other/.test(g.id) ? 'your game' : esc(g.name)) : q.id === 'clip' ? CLIP() : '';
    $('.q').innerHTML = `<h3 tabindex="-1">${typeof q.ask === 'function' ? q.ask(a) : q.ask}</h3>${form ? `${form}${q.id === 'grip' || q.id === 'clip' ? '' : `<p class="or">${q.id === 'turn' ? 'Can’t do it right now? Pick the closest.' : 'Don’t know them? Pick the closest.'}</p>`}` : ''}<div class="options ${q.id}">${q.options(a).map(([id, name, note]) => `<button type="button" data-id="${id}" aria-pressed="${id === had}">${q.id === 'game' && id !== 'other' ? `${logo(id === 'roblox' ? 'arsenal' : id, esc(name))}${['destiny-2', 'tf2', 'krunker'].includes(id) ? `<small aria-hidden="true">${esc(name)}</small>` : ''}` : `<span>${esc(name)}${note ? `<small>${esc(note)}</small>` : ''}${id === hint ? '<small class="seen">Your last clip shows this</small>' : ''}</span>${q.id === 'device' ? (id === 'pad' ? STICKS : MOUSE) : ''}`}</button>`).join('')}</div>`;
    if (q.quick) $('.q').insertAdjacentHTML('beforeend', '<button type="button" class="quiet enough">Skip the rest and show my result</button>');
    $('.q h3').focus({ preventScroll: true });
    if (q.id === 'clip') clipTest($('.reel')); else if (q.id === 'grip') gripTest($('.grip'), g.id, (n) => answer('grip', n)); else if ($('.spin')) spinTest($('.spin'));
    // Questions differ in height, so keep the top of the new one on screen.
    const { top } = quiz.getBoundingClientRect();
    if (step && (top < 0 || top > innerHeight * 0.35)) quiz.scrollIntoView();
    pin();
  }
  /** The marker on the scale moves a little with every answer. */
  function pin() { const p = $('.quiz .me'); if (step > 1) p.style.left = `${place(at(a), match(a).cm)}%`; p.style.opacity = step > 1 ? 1 : 0; }

  const finish = () => { save(a); reveal(); };
  function answer(id, value) {
    const drop = (...keys) => { for (const k of keys) delete a[k]; };
    if (id === 'device' && a.device !== value) a = {};
    if (id === 'game' && a.game !== value) drop('sub');
    // A clip is of one game, so another game starts without it.
    if ((id === 'clip' && value === 'skip') || (['game', 'sub'].includes(id) && a[id] !== value)) drop(...(a.told ?? []), 'told', 'saw', 'clip');
    if (['game', 'sub'].includes(id) && a[id] !== value) drop('current', 'dpi', 'sens', 'own', 'aim', 'turn', 'cm', 'when', 'others');
    if (id === 'current' && value !== 'exact') drop('turn', 'cm', 'others');
    a[id] = value;
    if (id === 'current' && value !== 'exact') drop('dpi', 'sens', 'own', 'aim');
    if (id === 'turn' && value !== 'cm') drop('cm');
    if (++step < list().length) return ask();
    finish();
  }
  /** The boxes for the numbers they play on now: every setting this game has. */
  function numbers(g) {
    if (!(g.yaw || g.open || (g.pad && !g.def))) return '';
    const field = (id, name, hint, value, free) => `<label><span>${esc(name)}${free ? ' <small>optional</small>' : ''}</span><input name="${id}" inputmode="decimal" autocomplete="off" placeholder="${hint ?? ''}" value="${value ?? ''}"></label>`;
    return `<form class="exact" novalidate>${g.pad ? field('sens', g.set[0][0], g.look, a.sens) : field('dpi', 'Mouse DPI', dpiFor(g), a.dpi) + field('sens', g.roblox ? 'Roblox camera sensitivity' : g.open ? g.set[0] : `${g.name} sensitivity`, g.yaw ? toSens(g, dpiFor(g), g.mid).toFixed(g.dp) : '', a.sens)
      + (g.own ? field('own', g.own.name, g.own.one, a.own, g.own.maybe) : '') + (g.aim ?? []).map((q) => field(q.id, q.name, q.normal, a.aim?.[q.id], true)).join('')}<button class="btn">Use ${g.pad ? 'this' : 'these'}</button><p class="err" role="alert" hidden></p></form>`;
  }
  /** A clip of the player: it's measured here, and what it shows answers the questions about their aim. */
  const CLIP = () => `<div class="reel"><p>Drop it in and the site watches how you aim, so the result goes by what really happens. Up to a minute of it is checked, so start at a part with a few fights. Your clip never leaves your device.</p>
    ${last()?.game === pickOf(a) ? '<button type="button" class="btn same-clip">Use the clip I measured above</button>' : ''}
    ${slotHtml('s', 'Your clip', 'Drop your clip here')}
    <button type="button" class="btn check" hidden>Check my aim</button>
    <div class="live" hidden><b class="stage-now" role="status">Getting ready</b><span class="bar"><i></i></span><span class="now"></span><button type="button" class="quiet stop">Stop</button></div>
    <p class="err fault" role="alert" hidden></p><div class="shows" tabindex="-1" hidden></div></div>`;
  const ASKS = { problem: 'Biggest problem', flick: 'Your flicks', follow: 'Moving enemies', guns: 'Your fights' };
  const RANGE = { close: 'Up close', rifle: 'In between', far: 'Far away', all: 'All of these' };
  function clipTest(el) {
    const q = (x) => el.querySelector(x), check = q('.check'), live = q('.live'), shows = q('.shows'), fault = (m) => { q('.fault').textContent = m; q('.fault').hidden = !m; };
    const slot = makeSlot(q('.slot'), { busy: () => !!ctl, changed() { check.hidden = !slot?.rect; shows.hidden = true; fault(''); } });
    reel = slot;
    const pick = () => GAMES.find((g) => g.id === pickOf(a)) ?? GAMES.find((g) => g.id === 'other');
    const found = (raw, rep) => {
      const r = readAim(raw.frames, rep), got = Object.keys(ASKS).filter((id) => r[id]), left = got.length < 4, now = (id) => (a.told?.includes(id) ? a[id] : r[id].id);
      const choice = (id) => `<select data-ask="${id}" aria-label="${ASKS[id]}">${QUESTIONS.find((x) => x.id === id).options(a).filter(([v]) => v !== 'unsure').map(([v, name]) => `<option value="${v}"${v === now(id) ? ' selected' : ''}>${esc(id === 'guns' ? RANGE[v] : name)}</option>`).join('')}</select>`;
      shows.innerHTML = got.length ? `<h4>This is what your clip shows</h4><ul>${got.map((id) => `<li><div><b>${ASKS[id]}</b><span>${esc(r[id].text)}</span></div>${choice(id)}</li>`).join('')}</ul><p>Is something wrong? Change it here.${left ? ' The clip didn’t show enough to tell the rest, so you’ll be asked about that.' : ''}</p><button type="button" class="btn use">Use this</button>`
        : '<h4>This clip doesn’t show enough</h4><p>The site needs to see a few flicks, or enemies running past while you aim at them. Try a longer part with more fights, or answer the questions yourself.</p><button type="button" class="btn use">Answer the questions</button>';
      shows.hidden = false; check.hidden = true;
      q('.use').addEventListener('click', () => {
        if (!got.length) return answer('clip', 'skip');
        for (const k of a.told ?? []) delete a[k];
        a.told = got; a.saw = {};
        for (const id of got) { const v = q(`[data-ask=${id}]`).value; a[id] = v; if (v === r[id].id) a.saw[id] = r[id].text; }
        answer('clip', 'seen');
      });
      shows.scrollIntoView({ block: 'nearest' }); shows.focus({ preventScroll: true });
    };
    q('.same-clip')?.addEventListener('click', () => { kept = last(); found(kept.raw, kept.rep); });
    q('.stop').addEventListener('click', () => ctl?.abort());
    check.addEventListener('click', async () => {
      if (ctl || !slot.rect) return;
      if (!lock(true)) return fault('Another clip is being measured right now. Wait until it’s done.');
      const mine = ctl = new AbortController(), part = (d) => { q('.live i').style.transform = `scaleX(${d})`; q('.live .now').textContent = `${Math.round(d * 100)}%`; };
      fault(''); shows.hidden = true; check.hidden = true; live.hidden = false; q('.slot').inert = true; part(0);
      let raw = null;
      try { raw = await slot.read(pick(), 60, mine.signal, { onStage(text) { q('.stage-now').textContent = text; }, part }); }
      catch (e) { if (e.name !== 'AbortError') { console.error(e); fault('Something went wrong while reading this clip. Try another part of it, or save it as MP4 and try again.'); } }
      finally { if (ctl === mine) ctl = null; lock(false); live.hidden = true; q('.slot').inert = false; check.hidden = false; }
      if (!raw || !el.isConnected) return;
      kept = { game: pickOf(a), raw, rep: report(raw, { game: slot.game }) };
      found(raw, kept.rep);
    });
    if (a.clip === 'seen' && kept?.game === pickOf(a)) found(kept.raw, kept.rep);
  }
  /** The player makes the slide that spins them round in their game, three times, and the mouse tells how far that is. */
  const SPIN = (askDpi) => `<div class="spin"><p>Go into your game and spin all the way round once, to feel how far your mouse goes. Then make the same slide here, three times.</p>
    ${askDpi ? `<label><span>Mouse DPI</span><input inputmode="numeric" autocomplete="off" placeholder="800"></label>` : ''}
    <button type="button" class="slide"><b>Click here, then slide</b><i aria-hidden="true"></i></button><p class="said" role="status"></p>
    <div class="acts" hidden><button type="button" class="btn use">Use this</button><button type="button" class="quiet redo">Do it again</button></div></div>`;
  function spinTest(el) {
    const q = (x) => el.querySelector(x), area = q('.slide'), text = q('.slide b'), bar = q('.slide i'), said = q('.said'), acts = q('.acts'), field = q('input');
    let got = [], sum = 0, hold = null, raw = true;
    const dpi = () => a.dpi ?? +field.value.trim(), typed = () => dpi() >= 100 && dpi() <= 36000;
    const middle = () => [...got].sort((x, y) => x - y)[1];
    const next = () => { sum = 0; bar.style.transform = 'scaleX(0)'; text.textContent = `Slide ${got.length + 1} of 3. Spin round once, then click`; };
    const finish = () => {
      const cm = middle(), apart = Math.max(...got) / Math.min(...got);
      acts.hidden = false; area.hidden = true;
      said.textContent = `Your mouse goes about ${Math.round(cm)} cm for one spin. ${apart > 1.35 ? 'Your three slides were quite different, so doing it again would help. ' : ''}${raw ? '' : 'This browser changes your mouse speed itself, so this is only rough. Chrome or Edge on Windows or Mac is more exact.'}`;
      q('.use').focus({ preventScroll: true });
    };
    area.addEventListener('click', async () => {
      if (hold || document.pointerLockElement) return;
      if (!typed()) { said.textContent = 'Type your mouse DPI first, a number from 100 to 36000. Most mice use 400, 800 or 1600.'; field.focus(); return; }
      said.textContent = ''; got = [];
      try {
        hold = await follow(area, {
          move(dx) { sum += dx; bar.style.transform = `scaleX(${1 - Math.exp(-toDesk(Math.abs(sum), dpi()) / 40)})`; },
          click() {
            const cm = toDesk(Math.abs(sum), dpi());
            if (cm < 4 || cm > 300) { said.textContent = cm < 4 ? 'That was too short. Slide as far as you do to spin round once in your game, then click.' : 'That was too far. Slide just far enough to spin round once, then click.'; return next(); }
            got.push(cm); said.textContent = '';
            if (got.length < 3) next(); else hold.stop();
          },
          end() { hold = null; area.classList.remove('on'); if (got.length === 3) finish(); else { text.textContent = 'Click here, then slide'; bar.style.transform = 'scaleX(0)'; } },
        });
        raw = hold.raw;
        area.classList.add('on'); next();
      } catch { hold = null; said.textContent = 'This browser won’t let the page follow your mouse. Pick the closest one below instead.'; }
    });
    q('.redo').addEventListener('click', () => { got = []; acts.hidden = true; area.hidden = false; said.textContent = ''; area.click(); });
    q('.use').addEventListener('click', () => { a.cm = +middle().toFixed(1); a.dpi = dpi(); answer('turn', 'cm'); });
  }
  quiz.addEventListener('click', (e) => { const b = e.target.closest('.options button'); if (b) answer(list()[step].id, b.dataset.id); else if (e.target.closest('.enough')) finish(); });
  quiz.addEventListener('submit', (e) => {
    e.preventDefault();
    const box = e.target, raw = (n) => box.elements[n]?.value.trim().replace(',', '.').replace('%', '') ?? '', num = (n) => +raw(n), g = at(a), err = box.querySelector('.err');
    const stop = (name, text) => { err.textContent = text; err.hidden = false; box.elements[name].focus(); };
    const dpi = g.pad ? 800 : num('dpi'), sens = num('sens'), mine = raw('own') ? num('own') : null;
    if (!(dpi >= 100 && dpi <= 36000)) return stop('dpi', 'Type your mouse DPI, a number from 100 to 36000. Most mice use 400, 800 or 1600.');
    if (!(sens > 0)) return stop('sens', `Type your ${g.roblox ? 'Roblox' : g.open ? 'game’s' : g.name} sensitivity as a number.`);
    if (g.own && (mine === null ? !g.own.maybe : !(mine > 0))) return stop('own', `Type your ${g.own.name} as a number. It’s in the settings inside the game.`);
    const odd = (g.aim ?? []).find((q) => raw(q.id) && !(num(q.id) > 0));
    if (odd) return stop(odd.id, `Type ${odd.name} as a number, or leave it empty.`);
    if (g.pad && (sens > g.max || toCm(g, dpi, sens) > 12)) return stop('sens', `That doesn’t look right. A normal ${g.name} setting is about ${padText(g, g.look)}.`);
    const cm = g.yaw && !g.pad && (!mine || g.own.one) ? toCm(g, dpi, sens) / (mine ? mine / g.own.one : 1) : 40;
    if (!g.pad && (cm < 3 || cm > 600)) return stop('sens', `Those don’t go together. At ${dpi} DPI, a normal ${g.roblox ? 'Roblox' : g.name} setting is about ${written(g, dpi, g.mid * (mine ? g.own.one / mine : 1))}.`);
    Object.assign(a, { dpi, sens });
    if (mine) a.own = mine; else delete a.own;
    a.aim = Object.fromEntries((g.aim ?? []).filter((q) => raw(q.id)).map((q) => [q.id, num(q.id)]));
    answer('current', 'exact');
  });

  function reveal(dpi = null) {
    const stay = dpi !== null, m = match(a), g = m.g, pad = g.pad, open = /other/.test(g.id), main = g.roblox ? 'Roblox camera sensitivity' : g.open ? g.set[0] : `${g.name} sensitivity`, type = typeOf(g, m.cm), room = ROOM[a.room] ?? 40, turn = Math.round(m.cm), before = m.exact ? 'Now' : 'Now, roughly';
    dpi ??= a.dpi ?? dpiFor(g);
    const ratio = m.now ? m.cm / m.now : 1, change = !m.now ? '' : Math.abs(ratio - 1) < 0.03 ? 'You’re already on the right setting. Keep it.' : `That’s ${ratio > 1.25 || ratio < 0.8 ? 'a lot' : 'a bit'} ${ratio > 1 ? 'slower' : 'faster'} than what you play on now.`;
    const pros = g.pros && [place(g, g.pros[1]), place(g, g.pros[0])], mine = pad ? padSettings(g, m.cm, a) : null, short = (t) => t.split(',')[0];
    result.innerHTML = `
      <h2 tabindex="-1">${open ? 'Your settings' : `Your ${esc(g.name)} settings`}</h2>
      <div class="duo${pad ? ' sticks' : ''}">${pad ? mine.slice(0, 2).map(([name, v]) => `<div><span>${esc(short(name))}</span><b>${v}</b></div>`).join('') : `<div><span>Mouse DPI</span><b class="big-dpi"></b></div><div><span>${g.yaw ? esc(main) : 'Mouse for a full turn'}</span><b class="number"></b></div>`}</div>
      <section class="inside"></section>
      ${Object.keys(a.saw ?? {}).length ? `<section class="inside saw"><h3>What your clip showed</h3><ul>${Object.values(a.saw).filter((t, i, all) => all.indexOf(t) === i).map((t) => `<li>${esc(t)}</li>`).join('')}</ul></section>` : ''}
      <section class="inside cross"></section>
      ${shaky(a) && a.grip > 0 ? `<section class="inside hold"><h3>Your grip</h3>${TICK}<p class="grip-name">${gripText(a.grip)}</p>${meter(a.grip)}<p>Hold your mouse like this and your hand shakes least. If your hand starts to hurt or get tired, loosen it.</p></section>` : ''}
      <p class="name">${type.name}</p>
      <p class="say">${type.text}</p>${change ? `<p class="say">${change}</p>` : ''}
      <div class="dial">
        ${m.both || m.stuck ? `<div class="dpi which"><span id="which">${m.stuck ? `${esc(g.own.name)} can’t be set close enough${g.own.max ? `, it would have to go past ${g.own.max}${g.own.unit}` : ''}. So your Roblox camera sensitivity changes.` : 'Which one do you want to change?'}</span>${m.both ? `<div role="group" aria-labelledby="which"><button type="button" data-keep="no" aria-pressed="${!g.inside}">Camera sensitivity</button><button type="button" data-keep="yes" aria-pressed="${!!g.inside}">${esc(g.own.name)}</button></div>` : ''}</div>` : ''}
        ${pad ? '' : `<div class="dpi speeds"><span id="dpiName">Mouse on a different DPI?</span><div role="group" aria-labelledby="dpiName">${[400, 800, 1600, 3200].map((d) => `<button type="button" data-dpi="${d}">${d}</button>`).join('')}</div><input inputmode="numeric" autocomplete="off" aria-label="Another DPI" value="${dpi}"></div>`}
        ${scale(`<div class="marks" aria-hidden="true"></div>${pros ? `<div class="pros" style="left:${pros[0]}%;width:${pros[1] - pros[0]}%"></div>` : ''}${m.now ? `<b class="pin now" style="left:${place(g, m.now)}%"></b>` : ''}<b class="pin me" style="left:${place(g, m.now ?? g.mid)}%"></b>`)}
        <div class="key"><span><i class="k-me"></i>Your match${pad ? '' : `, ${turn} cm for a full turn`}</span>${m.now ? `<span><i class="k-now"></i>${before}${pad ? '' : `, ${Math.round(m.now)} cm`}</span>` : ''}${pros ? `<span><i class="k-pros"></i>Where half of ${esc(g.name)} pros play</span>` : ''}</div>
      </div>
      <div class="boxes">
        <article class="box"><div class="in"><h3>${a.current === 'exact' && !pad ? 'Your settings, fixed' : 'Type these in'}</h3><dl class="games-list type-in"></dl>
          ${pad ? padHelp(g, m.cm) : mouseHelp(g, a, m, turn)}</div></article>
        <article class="box"><div class="in"><h3>${open ? 'Sensitivity' : esc(g.name)} chart</h3><p class="at"></p><dl class="games-list chart"></dl></div></article>
        ${pad ? STICK_TEST : `<article class="box"><div class="in"><h3>Feel the difference</h3><p class="feel"></p>
          <svg class="view" viewBox="-110 -110 220 220" aria-hidden="true"><circle r="100"/><path class="was" d="M0 0L-22-92A95 95 0 0 1 22-92z"/><path class="is" d="M0 0L-22-92A95 95 0 0 1 22-92z"/><circle class="you" r="13"/></svg>
          ${canFollow() ? '<button type="button" class="go turn">Try it with your mouse</button>' : `<label class="mat"><input type="range" min="0" max="${room}" step="0.5" value="${(m.cm / 4).toFixed(1)}" aria-label="Mouse movement in centimetres"></label>`}<p class="turned" role="status"></p></div></article>`}
        <article class="box"><div class="in"><h3>Why this one fits you</h3><ul class="why">${m.reasons.map((r) => `<li><b>${esc(r.title)}</b><em>${r.way}</em><span>${esc(r.text)}</span></li>`).join('')}</ul></div></article>
        <article class="box"><div class="in"><h3>Test it against two others</h3><p>Nobody can know your perfect number from questions alone, so prove it. Play a few rounds on each of these and keep the one that feels best.</p>
          <dl class="three"></dl><button type="button" class="go try">Compare a clip of each</button><p>Record one clip on your old setting and one on the new one. The site shows which scores better.</p></div></article>
        <article class="box"><div class="in"><h3>The same aim in other games</h3><p class="same"></p><dl class="games-list others"></dl></div></article>
      </div>
      <div class="acts"><button type="button" class="quiet copy">Copy my result</button><button type="button" class="quiet redo">Answer again</button></div>`;

    const row = ([name, value, on]) => `<div${on ? ' class="mine"' : ''}><dt>${esc(name)}</dt><dd>${value}</dd></div>`;
    const fill = () => {
      const value = written(g, dpi, m.cm);
      if (!pad) { $('.number').textContent = g.inside ? a.sens : value; $('.big-dpi').textContent = dpi; }
      // Everything else the game has, as big as the rest: these are the ones people look for.
      const more = pad ? [] : mouseSettings(m, a, dpi).filter((q) => q.extra);
      const said = (q) => (q.value === null ? (q.maybe ? 'Only if your game has it' : 'Start with what the game gives you') : !q.old ? (q.moved ? 'Changed because your aim goes wrong here' : a.current === 'exact' ? 'You left it empty, so this is a normal setting' : 'A normal setting') : parseFloat(q.old) === parseFloat(q.value) ? 'Stays the same' : `It was ${q.old}`);
      const also = extras(g), rows = [...(mine ?? []).slice(2).map(([name, v]) => [name, v, '']), ...also.rows];
      $('.inside').innerHTML = `<h3>Settings inside ${open ? 'your game' : esc(g.name)}</h3>${also.where ? `<p>${open ? 'Look in' : 'Find them in'} ${esc(also.where)}.</p>` : also.maybe && !more.length ? '<p>Set these if your game has them.</p>' : ''}
        ${more.length ? `<dl class="own">${more.map((q) => `<div><dt>${esc(q.name)}</dt><dd${q.value === null ? ' class="keep"' : ''}>${q.value ?? 'Default'}</dd><dd class="note">${said(q)}</dd></div>`).join('')}</dl><h4>Set these too${also.maybe ? ', if your game has them' : ''}</h4>` : ''}
        <dl class="also">${rows.map(([name, v, why]) => `<div><dt>${esc(name)}${why ? `<small>${esc(why)}</small>` : ''}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
      $('.type-in').innerHTML = (mine ?? mouseSettings(m, a, dpi).map((q) => [q.name, q.value === null ? 'Default' : q.old && parseFloat(q.old) !== parseFloat(q.value) ? `<s>${q.old}</s> <i>to</i> ${q.value}` : q.value])).map((q) => row(q)).join('');
      if ($('.feel')) $('.feel').textContent = canFollow() ? `The circle turns with your real mouse, like your game will. Red is your new setting${m.now ? ' and grey is your old one' : ''}. Your mouse has to be on ${dpi} DPI for this.` : 'Slide the mouse across your mat and watch how far you turn.';
      const band = bandOf(g, m.cm).id;
      $('.chart').innerHTML = chart(g).map((b) => row([b.name, span(g, dpi, b), b.id === band])).join('');
      // The scale speaks the game's own numbers.
      $('.match .marks').innerHTML = (pad ? [1.75, 1.35, 1, 0.75, 0.56] : [80, 60, 45, 34, 25.500, 19]).map((cm) => `<span style="left:${place(g, cm)}%">${written(g, dpi, cm)}</span>`).join('');
      $('.three').innerHTML = [['Slower', 1.12, -1], ['Your match', 1, 0], ['Faster', 1 / 1.12, 1]].map(([name, k, up]) => row([name, pad ? padText(g, Math.max(g.step, Math.min(g.max, padValue(g, m.cm) + up * Math.max(g.step, Math.round((padValue(g, m.cm) * 0.1) / g.step) * g.step)))) : written(g, dpi, m.cm * k), !up])).join('');
      $('.at').textContent = pad ? (g.def ? 'How far to go from the game’s default.' : `What counts as low and high in ${g.name} on controller.`) : g.yaw ? `What counts as low and high in ${open ? 'your game' : g.name}, with your mouse on ${dpi} DPI${a.own > 0 ? ` and ${g.inside ? `your camera sensitivity on ${a.sens}` : `${g.own.name} on ${a.own}${g.own.unit ?? ''}`}` : ''}.` : 'How far the mouse moves for one full turn.';
      $('.same').textContent = pad ? 'The same step from normal in each game. Controllers have no exact way to convert, so test these.' : `A full turn takes the same ${turn} cm in all of them, at ${dpi} DPI.`;
      $('.others').innerHTML = gamesOn(a.device).filter((q) => q.id !== 'other' && q.id !== g.id && !q.def && !(g.roblox && q.id === 'roblox')).map((q) => `<div><dt>${esc(q.name)}</dt><dd>${written(q, dpi, m.cm)}</dd></div>`).join('');
      for (const b of result.querySelectorAll('[data-dpi]')) b.setAttribute('aria-pressed', +b.dataset.dpi === dpi);
    };
    const cross = () => {
      const c = crosshair(g, a), name = open ? 'your game' : esc(g.name);
      if (c.can === 'none') { $('.cross').innerHTML = `<h3>Your crosshair</h3><p>${esc(c.note)}</p>`; return; }
      const free = c.can !== 'colour', title = !free ? `Use ${c.colour[1].toLowerCase()}` : c.shape.pro ? `${esc(c.shape.name)}’s crosshair` : c.shape.name;
      $('.cross').innerHTML = `<h3>Your crosshair</h3><div class="aimed"><div>${drawCrosshair(c)}<div class="tints" role="group" aria-label="Crosshair colour">${COLOURS.map(([id, label, hex]) => `<button type="button" data-tint="${id}" aria-pressed="${id === c.colour[0]}" aria-label="${label}" title="${label}"><i style="background:${hex}"></i></button>`).join('')}</div></div>
        <div><h4>${title}</h4><p>${free ? c.shape.why : `${c.note ? `${esc(c.note)} ` : ''}In ${name} you can only change the colour, not the shape. A bright one that isn’t on your map is easiest to see.`}</p>
          ${free ? `<div class="shapes" role="group" aria-label="Crosshair">${c.list.map((q) => `<button type="button" data-shape="${q.id}" aria-pressed="${q.id === c.shape.id}">${smallCrosshair(q, q.id === c.shape.id ? c.colour[2] : COLOURS.find((t) => t[0] === (a.colour ?? q.colour))[2])}<b>${esc(q.name)}</b>${q.id === c.best ? '<small>Best for you</small>' : ''}</button>`).join('')}</div>` : ''}
          ${c.code ? `<button type="button" class="btn paste">Add crosshair</button><div class="put" role="status" hidden><p><b class="done">Copied. Now put it in ${name}:</b></p><ol>${c.steps.map((t) => `<li>${t}</li>`).join('')}</ol><code>${esc(c.code)}</code></div>` : ''}</div></div>
        <p>${c.code ? 'Or set it yourself' : 'Set it'} in ${c.where ? esc(c.where) : `the settings of ${name}, if it has a crosshair menu`}.</p><dl class="also">${c.rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
    };
    $('.cross').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-tint]');
      if (b) { a.colour = b.dataset.tint; save(a); cross(); $(`[data-tint=${a.colour}]`).focus({ preventScroll: true }); return; }
      const q = e.target.closest('[data-shape]');
      if (q) { a.shape = q.dataset.shape; delete a.colour; save(a); cross(); $(`[data-shape=${a.shape}]`).focus({ preventScroll: true }); return; }
      if (!e.target.closest('.paste')) return;
      const text = $('.put code'), said = $('.put .done');
      $('.put').hidden = false;
      try { await navigator.clipboard.writeText(text.textContent); } catch { said.textContent = `Copy the text below, then put it in ${open ? 'your game' : g.name}:`; getSelection().selectAllChildren(text); }
    });
    const field = $('.speeds input');
    $('.speeds')?.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { dpi = +b.dataset.dpi; field.value = dpi; fill(); } });
    field?.addEventListener('input', () => { const v = +field.value; if (v >= 100 && v <= 36000) { dpi = v; fill(); } });
    field?.addEventListener('blur', () => { field.value = dpi; });

    $('.which')?.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; a.others = b.dataset.keep; save(a); reveal(dpi); $(`[data-keep=${a.others}]`).focus({ preventScroll: true }); });

    if (pad) stickTest($('.stick'), g);
    const slide = $('.mat input'), trial = $('.turn'), spin = (moved) => {
      const by = (cm) => (moved / cm) * 360, all = Math.round(Math.abs(by(m.cm)));
      $('.is').style.transform = `rotate(${by(m.cm)}deg)`;
      $('.was').style.transform = `rotate(${by(m.now ?? m.cm)}deg)`;
      $('.turned').textContent = `${slide ? `${moved} cm turns you ${all}°` : all >= 360 ? 'You’re all the way round' : `You turned ${all}°`}${m.now ? `. ${m.exact ? 'Before' : 'Before, roughly'} ${Math.round(Math.abs(by(m.now)))}°` : ''}`;
    };
    slide?.addEventListener('input', () => spin(+slide.value));
    let hold = null;
    trial?.addEventListener('click', async () => {
      if (hold || document.pointerLockElement) return;
      let sum = 0;
      try {
        hold = await follow(trial, { move(dx) { sum += dx; spin(toDesk(sum, dpi)); }, click() { hold.stop(); }, end() { hold = null; trial.textContent = 'Try it again'; } });
        trial.textContent = 'Move your mouse. Click to stop'; spin(0);
      } catch { hold = null; $('.turned').textContent = 'This browser won’t let the page follow your mouse.'; }
    });
    $('.try').addEventListener('click', () => { document.getElementById('versus').scrollIntoView(); document.querySelector('#versus input[type=file]').focus({ preventScroll: true }); });
    $('.redo').addEventListener('click', begin);
    $('.copy').addEventListener('click', async (e) => {
      const text = pad ? `My ${g.id === 'other' ? '' : `${g.name} `}controller settings: ${mine.map(([k, v]) => `${k} ${v}`).join(', ')}. I’m a ${type.name}. Find yours: ${LINK}` : `My ${open ? '' : `${g.name} `}settings: ${mouseSettings(m, a, dpi).filter((q) => q.value).map((q) => `${q.name} ${q.value}`).join(', ')} (${turn} cm for a full turn). I’m a ${type.name}. Find yours: ${LINK}`;
      try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; } catch { e.target.textContent = text; }
    });
    fill(); cross(); if (!pad) spin(slide ? +slide.value : m.cm / 4); if (trial) $('.turned').textContent = ''; show('result');
    if (!stay) { box.scrollIntoView(); result.querySelector('h2').focus({ preventScroll: true }); }
    // The marker travels from what they play on now to their match.
    requestAnimationFrame(() => requestAnimationFrame(() => { const p = $('.match .me'); if (p) p.style.left = `${place(g, m.cm)}%`; }));
  }

  $('.begin .go').addEventListener('click', begin);
  again.addEventListener('click', () => { a = saved(); reveal(); });
  show('start');
  return { busy: () => !!ctl };
}
