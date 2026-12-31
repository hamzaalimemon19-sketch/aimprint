// The aim test: 15 seconds, one target at a time. No clip needed.
import { rankOf, badge } from './ranks.js';
const store = { get() { try { return JSON.parse(localStorage.getItem('aimprint.test')); } catch { return null; } }, set(v) { try { localStorage.setItem('aimprint.test', JSON.stringify(v)); } catch { /* private mode */ } } };
const SECONDS = 15, LINK = 'https://hamzaalimemon19-sketch.github.io/aimprint/';
const some = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;

export function setupAimTest(box, { onClip, onChange }) {
  const $ = (q) => box.querySelector(q), field = $('.field'), dot = $('.dot'), end = $('.end'), hud = $('.count');
  let on = false, t0 = 0, born = 0, hits = 0, miss = 0, late = 0, times = [], frame = 0, x = 0, y = 0, r = 0, life = 0, first = true;

  const place = () => {
    const w = field.clientWidth, h = field.clientHeight, gone = (performance.now() - t0) / 1000 / SECONDS;
    r = Math.max(24, Math.min(w, h) * (0.075 - 0.025 * gone));
    life = first ? 1e9 : 1350 - 350 * gone;
    const px = x, py = y;
    for (let i = 0; i < 20; i++) { x = first ? w / 2 : r + 12 + Math.random() * (w - 2 * r - 24); y = first ? h / 2 : 64 + r + Math.random() * (h - 2 * r - 80); if (Math.hypot(x - px, y - py) > Math.min(w, h) * 0.28) break; }
    dot.style.cssText = `width:${2 * r}px;height:${2 * r}px;transform:translate(${x - r}px,${y - r}px)`;
    born = performance.now();
  };
  const show = () => { hud.textContent = first ? 'Hit the target to start' : `${Math.max(0, Math.ceil(SECONDS - (performance.now() - t0) / 1000))} seconds, ${some(hits, 'hit')}`; };
  const tick = () => {
    if (!on) return;
    const now = performance.now();
    if (!first && now - t0 > SECONDS * 1000) return finish();
    if (!first && now - born > life) { late++; place(); }
    show();
    frame = requestAnimationFrame(tick);
  };
  const start = () => {
    cancelAnimationFrame(frame);
    Object.assign(end, { hidden: true }); dot.hidden = false; field.classList.add('live');
    on = first = true; hits = miss = late = 0; times = []; x = y = -999;
    place(); show();
    frame = requestAnimationFrame(tick);
  };
  const finish = () => {
    on = false; dot.hidden = true; field.classList.remove('live');
    const all = hits + miss + late, acc = all ? Math.round((100 * hits) / all) : 0, ms = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null;
    const old = store.get(), best = hits > 0 && (!old || hits * acc > old.hits * old.acc);
    if (best) store.set({ acc, hits, ms });
    hud.textContent = '';
    const rank = rankOf(acc);
    $('.acc').innerHTML = `${acc}<small>/100</small>`;
    $('.won').innerHTML = `${badge(rank, 72)}<b>${rank.name}</b>`;
    $('.sum').textContent = ms ? `${some(hits, 'hit')}, ${ms} ms to each one` : 'No hits this time';
    $('.best').textContent = best ? (old ? `New best. Your old one was ${old.acc}/100 with ${some(old.hits, 'hit')}.` : 'That’s your score to beat.') : old ? `Your best is ${old.acc}/100 with ${some(old.hits, 'hit')}.` : 'Try again and beat it.';
    $('.dare').dataset.say = `I got ${acc}/100, ${rank.name}, with ${some(hits, 'hit')} in ${SECONDS} seconds on the Aimprint aim test. Beat me: ${LINK}`;
    $('.dare').textContent = 'Dare a friend';
    end.hidden = false; $('.again').focus();
    onChange(store.get());
  };
  field.addEventListener('pointerdown', (e) => {
    if (!on) return;
    e.preventDefault();
    const b = field.getBoundingClientRect(), d = Math.hypot(e.clientX - b.left - x, e.clientY - b.top - y);
    if (d <= r + (e.pointerType === 'touch' ? 8 : 0)) {
      if (first) { first = false; t0 = performance.now(); } else { hits++; times.push(performance.now() - born); }
      place();
    } else if (!first) { miss++; field.classList.remove('off'); void field.offsetWidth; field.classList.add('off'); }
    show();
  });
  const close = () => { on = false; cancelAnimationFrame(frame); if (box.open) box.close(); };
  $('.again').addEventListener('click', start);
  $('.shut').addEventListener('click', close);
  $('.clip').addEventListener('click', () => { close(); onClip(); });
  $('.dare').addEventListener('click', async (e) => {
    const text = e.target.dataset.say;
    try { if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied, now paste it to them'; } } catch { /* they changed their mind */ }
  });
  box.addEventListener('close', () => { on = false; cancelAnimationFrame(frame); });
  onChange(store.get());
  return () => { box.showModal(); start(); };
}
