// The background: a wall of game logos in slow rows. Black logos on the white half, white ones on the dark half.
// Each logo is a mask filled with one colour, so nothing is filtered or repainted while the rows slide.
const SHAPE = { fortnite: 3.51, cod: 5.05, cs2: 4.92, valorant: 1.5, roblox: 5.24, apex: 1.49, 'marvel-rivals': 2.59, overwatch: 8.76, r6: 3.38, pubg: 2.92, 'the-finals': 2.55, tarkov: 3.24, tf2: 1.0, 'destiny-2': 1.09, krunker: 0.85, halo: 6.75, 'free-fire': 4.47, battlefield: 6.99 }; // width / height
const BIG = ['fortnite', 'cod', 'cs2', 'valorant'], REST = Object.keys(SHAPE).filter((k) => !BIG.includes(k));

const one = (id) => { const h = Math.min(92, 118 / Math.sqrt(SHAPE[id])); return `<i class="mark g-${id}" style="--u:url(${new URL(`../logos/${id}.svg`, import.meta.url).href});width:${(h * SHAPE[id]).toFixed(0)}px;height:${h.toFixed(0)}px"></i>`; };
/** One row: the four big games with others in between, starting somewhere else in every row. */
const row = (n) => { const list = BIG.flatMap((_, i) => [BIG[(i + n) % 4], REST[(n * 4 + i * 2) % REST.length], REST[(n * 4 + i * 2 + 1) % REST.length]]).map(one).join(''); return `<div class="row" style="--s:${70 + (n % 3) * 14}s">${list}${list}</div>`; };

/** Returns light(id): that game's logos light up. light(null) goes round the big four. */
export function startBackdrop(box) {
  const rows = Array.from({ length: 11 }, (_, n) => row(n)).join('');
  box.innerHTML = ['white', 'black'].map((side) => `<div class="side ${side}"><div class="sheet">${rows}</div></div>`).join('');
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  let at = 0, held = null;
  const draw = () => { box.dataset.game = held ?? BIG[at]; };
  setInterval(() => { if (held || still.matches || document.hidden || document.body.classList.contains('busy')) return; at = (at + 1) % 4; draw(); }, 5000);
  // Further down the page there is more to read, so the logos fade back.
  new IntersectionObserver(([e]) => box.classList.toggle('calm', !e.isIntersecting)).observe(document.getElementById('tool'));
  draw();
  return (id) => { held = id in SHAPE ? id : null; draw(); };
}
