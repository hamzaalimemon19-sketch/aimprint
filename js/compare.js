// Compare two clips: measures both, one after the other, and shows which one did better.
import { makeSlot, slotHtml } from './slot.js';
import { report, scores } from './score.js';
import { gameById } from './games.js';
import { rankOf, badge, versus } from './ranks.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * lock(true) is called while measuring, so nothing else on the page starts at the same time; it returns false if
 * something is already running. game() gives the picked game, and
 * needGame(button) sends the player off to pick one and returns true if they haven't.
 */
export function setupCompare(box, { game, needGame, lock }) {
  const $ = (q) => box.querySelector(q);
  $('.pair').innerHTML = [1, 2].map((n) => slotHtml(n, `Clip ${n}`, `Drop clip ${n} here`)).join('');
  const go = $('.go'), duel = $('.duel'), live = $('.live'), fail = (m) => { $('.pair + .err').textContent = m; $('.pair + .err').hidden = !m; };
  let ctl = null;

  const ready = () => { go.disabled = !slots.every((s) => s.rect) || !!ctl; go.textContent = ctl ? 'Comparing your clips' : 'Compare my clips'; };
  const clear = () => { duel.hidden = true; fail(''); };
  const slots = [...box.querySelectorAll('.slot')].map((el) => makeSlot(el, { busy: () => !!ctl, changed() { clear(); ready(); } }));
  $('select').addEventListener('change', clear);

  async function measure(s, signal, part) {
    await s.read(game(), +$('select').value, signal, { onStage(text) { $('.stage-now').textContent = `Clip ${s.n}: ${text.toLowerCase()}`; }, part });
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
