// The sensitivity finder: one question at a time, then a result to play with.
import { SENS, ROUGH, ROOM, sensGame, toCm, toSens, written, match, typeOf } from './sens.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const LINK = 'https://hamzaalimemon19-sketch.github.io/aimprint/#sens';
const KEY = 'aimprint.sens';
const saved = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return a?.game && a.level && match(a).cm > 0 ? a : null; } catch { return null; } };
const save = (a) => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* private mode */ } };

// The fifth playstyle goes by what the game is about.
const FIRST = { fortnite: ['Builder', 'You build and edit in every fight'], cod: ['Rusher', 'You’re the first one in'], apex: ['Rusher', 'You’re the first one in'], other: ['Rusher', 'You’re the first one in'], overwatch: ['Flanker', 'You come in from behind'], 'marvel-rivals': ['Flanker', 'You come in from behind'] };
const QUESTIONS = [
  { id: 'game', ask: 'Which game is it for?', options: () => SENS.map((g) => [g.id, g.name]) },
  { id: 'current', ask: 'What’s your current sensitivity?', options: (a) => {
    const g = sensGame(a.game), at = (cm) => written(g, 800, cm);
    const note = (k) => { const [slowest, fastest] = [ROUGH[k][1], ROUGH[k][0]]; return !g.yaw ? (slowest > 900 ? `More than ${fastest} cm of mouse to spin round` : fastest ? `${fastest} to ${slowest} cm of mouse to spin round` : `Less than ${slowest} cm of mouse to spin round`) : slowest > 900 ? `Under ${at(fastest)} at 800 DPI` : fastest ? `${at(slowest)} to ${at(fastest)} at 800 DPI` : `Over ${at(slowest)} at 800 DPI`; };
    return [['vlow', 'Very low', note('vlow')], ['low', 'Low', note('low')], ['medium', 'Medium', note('medium')], ['high', 'High', note('high')], ['unknown', 'I don’t know', 'That’s fine, your other answers are enough']];
  } },
  { id: 'problem', ask: 'What’s your biggest problem?', options: () => [['shaky', 'My aim feels shaky'], ['turn', 'I can’t turn around fast enough'], ['inconsistent', 'My aim is inconsistent'], ['tracking', 'I struggle with tracking enemies'], ['flicks', 'I struggle with flick shots']] },
  { id: 'style', ask: 'What’s your playstyle?', options: (a) => [['aggressive', 'Aggressive', 'You go looking for fights'], ['defensive', 'Defensive', 'You hold a spot and wait'], ['balanced', 'Balanced', 'A bit of both'], ['sniper', 'Sniper or precision', 'You pick people off from far away'], ['entry', ...(FIRST[a.game] ?? ['Entry fragger', 'You’re the first one through the door'])]] },
  { id: 'feel', ask: 'How do you prefer your aim?', options: () => [['smooth', 'Smooth and controlled'], ['fast', 'Fast and responsive'], ['precise', 'Precise and stable'], ['mix', 'A mix of everything']] },
  { id: 'room', ask: 'How much room does your mouse have?', options: () => [['small', 'Not much', 'About as wide as a sheet of paper'], ['medium', 'A normal mouse mat', 'About 40 cm across'], ['large', 'Lots', 'A desk-sized mat']] },
  { id: 'level', ask: 'What’s your experience level?', options: () => [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced'], ['pro', 'Professional']] },
];

/* The scale runs from slow on the left to fast on the right, evenly in how it feels. */
const SLOW = 95, FAST = 14, place = (cm) => (100 * Math.log(SLOW / Math.max(FAST, Math.min(SLOW, cm)))) / Math.log(SLOW / FAST);
const TICKS = Array.from({ length: 41 }, (_, i) => `<i${i % 5 ? '' : ' class="big"'}></i>`).join('');
const scale = (inner) => `<div class="scale"><div class="ticks" aria-hidden="true">${TICKS}</div>${inner}<div class="ends" aria-hidden="true"><span>Slower</span><span>Faster</span></div></div>`;

/**
 * logo(id) draws a game's logo, game() gives the game picked on the page or null, and
 * weak() gives the problem the last measured clip showed ('shaky', 'tracking', ...) or null.
 */
export function setupFinder(box, { logo, game, weak }) {
  const $ = (q) => box.querySelector(q), start = $('.begin'), quiz = $('.quiz'), result = $('.match'), again = $('.last');
  let a = {}, step = 0;

  const show = (which) => { start.hidden = which !== 'start'; quiz.hidden = which !== 'quiz'; result.hidden = which !== 'result'; again.hidden = !saved(); };
  const begin = () => {
    a = {}; step = 0;
    quiz.innerHTML = `<div class="top"><button type="button" class="quiet back">Back</button><p class="step"></p><button type="button" class="quiet leave">Close</button></div>
      <div class="q"></div>${scale('<b class="pin me" aria-hidden="true"></b>')}`;
    $('.back').addEventListener('click', () => { step--; ask(); });
    $('.leave').addEventListener('click', () => { show('start'); $('.begin .go').focus(); });
    show('quiz'); ask();
    box.scrollIntoView();
  };

  function ask() {
    const q = QUESTIONS[step], hint = q.id === 'problem' ? weak() : null, had = a[q.id] ?? (q.id === 'game' ? game() : null);
    $('.step').textContent = `Question ${step + 1} of ${QUESTIONS.length}`;
    $('.back').style.visibility = step ? '' : 'hidden';
    const g = sensGame(a.game);
    $('.q').innerHTML = `<h3 tabindex="-1">${q.ask}</h3><div class="options ${q.id}">${q.options(a).map(([id, name, note]) => `<button type="button" data-id="${id}" aria-pressed="${id === had}">${q.id === 'game' && id !== 'other' ? logo(id, esc(name)) : `<span>${esc(name)}${note ? `<small>${esc(note)}</small>` : ''}${id === hint ? '<small class="seen">Your last clip shows this</small>' : ''}</span>`}</button>`).join('')}</div>
      ${q.id === 'current' && g.yaw ? `<form class="exact" novalidate><p>Know your numbers? You’ll get a better match.</p><label>Mouse DPI<input name="dpi" inputmode="numeric" autocomplete="off" placeholder="800" value="${a.dpi ?? ''}"></label><label>${esc(g.name)} sensitivity<input name="sens" inputmode="decimal" autocomplete="off" placeholder="${toSens(g, 800, g.mid).toFixed(g.dp)}" value="${a.sens ?? ''}"></label><button class="btn">Use these</button><p class="err" role="alert" hidden></p></form>` : ''}`;
    $('.q h3').focus({ preventScroll: true });
    pin();
  }
  /** The marker on the scale moves a little with every answer. */
  function pin() { const p = $('.quiz .me'); p.style.left = `${place(match(a).cm)}%`; p.style.opacity = step ? 1 : 0; }

  function answer(id, value) {
    if (id === 'game' && a.game !== value) { delete a.current; delete a.dpi; delete a.sens; }
    a[id] = value;
    if (++step < QUESTIONS.length) return ask();
    save(a);
    reveal();
  }
  quiz.addEventListener('click', (e) => { const b = e.target.closest('.options button'); if (b) answer(QUESTIONS[step].id, b.dataset.id); });
  quiz.addEventListener('submit', (e) => {
    e.preventDefault();
    const num = (n) => +e.target[n].value.trim().replace(',', '.').replace('%', ''), dpi = num('dpi'), sens = num('sens'), g = sensGame(a.game), cm = toCm(g, dpi, sens);
    const bad = !(dpi >= 100 && dpi <= 36000) ? 'Type your mouse DPI, a number from 100 to 36000. Most mice use 400, 800 or 1600.' : !(sens > 0) ? `Type your ${g.name} sensitivity as a number.` : cm < 4 || cm > 400 ? `Those two don’t go together. At ${dpi} DPI, a normal ${g.name} setting is about ${written(g, dpi, g.mid)}.` : '';
    const err = e.target.querySelector('.err');
    err.textContent = bad; err.hidden = !bad;
    if (bad) return e.target[dpi >= 100 && dpi <= 36000 ? 'sens' : 'dpi'].focus();
    Object.assign(a, { dpi, sens });
    answer('current', 'exact');
  });

  function reveal() {
    const g = sensGame(a.game), m = match(a), type = typeOf(m.cm), room = ROOM[a.room], turn = Math.round(m.cm), before = m.exact ? 'Now' : 'Now, roughly';
    let dpi = a.dpi ?? 800;
    const ratio = m.now ? m.cm / m.now : 1, change = !m.now ? '' : Math.abs(ratio - 1) < 0.03 ? 'You’re already on the right setting. Keep it.' : `That’s ${ratio > 1.25 || ratio < 0.8 ? 'a lot' : 'a bit'} ${ratio > 1 ? 'slower' : 'faster'} than what you play on now.`;
    const pros = g.pros && [place(g.pros[1]), place(g.pros[0])];
    result.innerHTML = `
      <h2 tabindex="-1">${g.yaw ? `Your ${esc(g.name)} sensitivity` : 'One full turn should take'}</h2>
      <div class="number"></div>
      <p class="name">${type.name}</p>
      <p class="say">${type.text}</p>${change ? `<p class="say">${change}</p>` : ''}
      <div class="dial">
        ${g.yaw ? `<div class="dpi"><span id="dpiName">Mouse DPI</span><div role="group" aria-labelledby="dpiName">${[400, 800, 1600, 3200].map((d) => `<button type="button" data-dpi="${d}">${d}</button>`).join('')}</div><input inputmode="numeric" autocomplete="off" aria-label="Another DPI" value="${dpi}"></div>` : ''}
        ${scale(`${pros ? `<div class="pros" style="left:${pros[0]}%;width:${pros[1] - pros[0]}%"></div>` : ''}${m.now ? `<b class="pin now" style="left:${place(m.now)}%"></b>` : ''}<b class="pin me" style="left:${place(m.now ?? g.mid)}%"></b>`)}
        <div class="key"><span><i class="k-me"></i>Your match, ${turn} cm for a full turn</span>${m.now ? `<span><i class="k-now"></i>${before}, ${Math.round(m.now)} cm</span>` : ''}${pros ? `<span><i class="k-pros"></i>Where half of ${esc(g.name)} pros play</span>` : ''}</div>
      </div>
      <div class="boxes">
        <article class="box"><div class="in"><h3>Feel the difference</h3><p>Slide the mouse across your mat and watch how far you turn.</p>
          <svg class="view" viewBox="-110 -110 220 220" aria-hidden="true"><circle r="100"/><path class="was" d="M0 0L-22-92A95 95 0 0 1 22-92z"/><path class="is" d="M0 0L-22-92A95 95 0 0 1 22-92z"/><circle class="you" r="13"/></svg>
          <label class="mat"><input type="range" min="0" max="${room}" step="0.5" value="${(m.cm / 4).toFixed(1)}" aria-label="Mouse movement in centimetres"></label><p class="turned" role="status"></p></div></article>
        <article class="box"><div class="in"><h3>Why this one fits you</h3><ul class="why">${m.reasons.map((r) => `<li><b>${esc(r.title)}</b><em>${r.way}</em><span>${esc(r.text)}</span></li>`).join('')}</ul></div></article>
        <article class="box"><div class="in"><h3>Test it against two others</h3><p>${g.yaw ? 'Nobody can know your perfect number from questions alone, so prove it. Play a few rounds on each of these and keep the one that feels best.' : `Put a ruler next to your mouse. Change the setting until moving the mouse ${turn} cm turns you all the way round once.`}</p>
          <dl class="three"></dl><button type="button" class="go try">Compare a clip of each</button><p>Record one clip on your old setting and one on the new one. The site shows which scores better.</p></div></article>
        <article class="box"><div class="in"><h3>The same aim in other games</h3><p class="at"></p><dl class="games-list"></dl></div></article>
      </div>
      <div class="acts"><button type="button" class="quiet copy">Copy my result</button><button type="button" class="quiet redo">Answer again</button></div>`;

    const fill = () => {
      $('.number').textContent = written(g, dpi, m.cm);
      $('.three').innerHTML = [['Slower', 1.12], ['Your match', 1], ['Faster', 1 / 1.12]].map(([name, k]) => `<div${k === 1 ? ' class="mine"' : ''}><dt>${name}</dt><dd>${written(g, dpi, m.cm * k)}</dd></div>`).join('');
      $('.at').textContent = `Turning takes the same ${turn} cm in all of them, at ${dpi} DPI.`;
      $('.games-list').innerHTML = SENS.filter((q) => q.yaw && q !== g).map((q) => `<div><dt>${esc(q.name)}</dt><dd>${written(q, dpi, m.cm)}</dd></div>`).join('');
      for (const b of result.querySelectorAll('[data-dpi]')) b.setAttribute('aria-pressed', +b.dataset.dpi === dpi);
    };
    const field = $('.dpi input');
    $('.dpi')?.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { dpi = +b.dataset.dpi; field.value = dpi; fill(); } });
    field?.addEventListener('input', () => { const v = +field.value; if (v >= 100 && v <= 36000) { dpi = v; fill(); } });
    field?.addEventListener('blur', () => { field.value = dpi; });

    const slide = $('.mat input'), spin = () => {
      const by = (cm) => (slide.value / cm) * 360;
      $('.is').style.transform = `rotate(${by(m.cm)}deg)`;
      $('.was').style.transform = `rotate(${by(m.now ?? m.cm)}deg)`;
      $('.turned').textContent = `${+slide.value} cm turns you ${Math.round(by(m.cm))}°${m.now ? `. ${m.exact ? 'Before' : 'Before, roughly'} ${Math.round(by(m.now))}°` : ''}`;
    };
    slide.addEventListener('input', spin);
    $('.try').addEventListener('click', () => { document.getElementById('versus').scrollIntoView(); document.querySelector('#versus input[type=file]').focus({ preventScroll: true }); });
    $('.redo').addEventListener('click', begin);
    $('.copy').addEventListener('click', async (e) => {
      const text = `My ${g.yaw ? `${g.name} sensitivity: ${written(g, dpi, m.cm)} at ${dpi} DPI` : 'sensitivity'} (${turn} cm for a full turn). I’m a ${type.name}. Find yours: ${LINK}`;
      try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; } catch { e.target.textContent = text; }
    });
    fill(); spin(); show('result');
    box.scrollIntoView();
    result.querySelector('h2').focus({ preventScroll: true });
    // The marker travels from what they play on now to their match.
    requestAnimationFrame(() => requestAnimationFrame(() => { const p = $('.match .me'); if (p) p.style.left = `${place(m.cm)}%`; }));
  }

  $('.begin .go').addEventListener('click', begin);
  again.addEventListener('click', () => { a = saved(); reveal(); });
  show('start');
}
