// The grip test. A mouse can't feel how hard it is held, but it does show how much the hand shakes. The player follows a slow dot while
// squeezing a little harder each round, and the grip that shook least is theirs.

export const GRIPS = [['Barely touch it', 'like a feather'], ['Hold it softly', 'like an egg'], ['Hold it normally', 'like a pen'], ['Hold it tightly', 'like a full bottle']]; // no harder than this: it tires and hurts a hand
const ROUND = 5, REST = 2.6, SKIP = 0.7, NEAR = 0.25;

/** How much a hand shakes: the quick wobble left once the slow drift is taken out. points: [seconds, x, y] away from the dot. Null when there is too little. */
export function wobble(points) {
  if (points.length < 30) return null;
  let sum = 0, a = 0, z = 0, sx = 0, sy = 0;
  for (const [t, x, y] of points) {
    while (z < points.length && points[z][0] <= t + NEAR) { sx += points[z][1]; sy += points[z][2]; z++; }
    while (points[a][0] < t - NEAR) { sx -= points[a][1]; sy -= points[a][2]; a++; }
    sum += (x - sx / (z - a)) ** 2 + (y - sy / (z - a)) ** 2;
  }
  return Math.sqrt(sum / points.length);
}
/** Is the last grip clearly worse than an earlier one? Then squeezing harder won't help. */
export const tooHard = (shakes) => shakes.length > 2 && shakes.at(-1) > Math.min(...shakes) * 1.25;
/** The softest grip that is about as steady as the best one, from 1. same: how hard they hold makes no real difference. */
export function bestGrip(shakes) {
  const low = Math.min(...shakes), same = Math.max(...shakes) < low * 1.15;
  return { grip: same ? Math.min(2, shakes.length) : shakes.findIndex((s) => s <= low * 1.1) + 1, same };
}
export const meter = (n) => `<span class="squeeze" aria-hidden="true">${GRIPS.map((_, i) => `<i${i < n ? ' class="on"' : ''}></i>`).join('')}</span>`;
export const gripText = (n) => `${GRIPS[n - 1][0]}, ${GRIPS[n - 1][1]}`;

export const GRIP = `<div class="spin grip"><p>Follow the red dot with your mouse. Hold the mouse softly at first, then squeeze a bit harder each time the page says so. It stops when it finds your grip.</p>
  <div class="track"><button type="button" class="btn go">Start</button><b class="now" role="status"></b><i class="ball" hidden></i></div>
  <div class="found" hidden></div><div class="acts" hidden><button type="button" class="btn use">Use this grip</button><button type="button" class="quiet redo">Do it again</button></div></div>`;

/** Runs the test inside el, which holds GRIP. done(grip) gets 1 to 4. */
export function gripTest(el, done) {
  const q = (s) => el.querySelector(s), area = q('.track'), ball = q('.ball'), now = q('.now'), go = q('.go'), found = q('.found'), acts = q('.acts');
  let mouse = null, best = 1, running = false;
  area.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') { const r = area.getBoundingClientRect(); mouse = [e.clientX - r.left, e.clientY - r.top]; } });
  area.addEventListener('pointerleave', () => { mouse = null; });

  const run = () => {
    if (running) return;
    running = true;
    const shakes = [];
    let level = 0, points = [], left = REST, resting = true, path = 0, before = performance.now(); // level 0 is the practice round
    go.hidden = true; found.hidden = acts.hidden = true; ball.hidden = false;
    const say = () => { now.innerHTML = level ? `${meter(level)}${gripText(level)}` : 'Practice first: stay on the dot'; };
    const end = () => {
      running = false; ball.hidden = true; now.textContent = ''; area.hidden = true;
      const r = bestGrip(shakes), top = Math.max(...shakes);
      best = r.grip;
      found.innerHTML = `<h4>${gripText(best)}</h4>${meter(best)}<p>${r.same ? 'You shake about the same however hard you hold it, so keep it soft. That tires your hand less.' : 'This is how hard to grip your mouse. Your hand was steadiest like this.'}</p>
        <dl>${shakes.map((s, i) => `<div${i + 1 === best ? ' class="mine"' : ''}><dt>${GRIPS[i][0]}</dt><dd><i style="width:${((100 * s) / top).toFixed(0)}%"></i></dd></div>`).join('')}</dl><p class="small">A shorter bar means less shaking.</p>`;
      found.hidden = acts.hidden = false;
      q('.use').focus({ preventScroll: true });
    };
    const tick = (at) => {
      if (!el.isConnected) return;
      const dt = Math.min(0.05, Math.max(0, (at - before) / 1000)), W = area.clientWidth, H = area.clientHeight;
      before = at;
      const x = W * (0.5 + 0.36 * Math.sin(path * 0.85)), y = H * (0.6 + 0.16 * Math.sin(path * 1.3));
      ball.style.transform = `translate(${x}px,${y}px)`;
      const on = mouse && Math.hypot(mouse[0] - x, mouse[1] - y) < 70;
      ball.classList.toggle('off', !on);
      // Time only counts while they are on the dot, so nobody is measured on the way there.
      path += on || resting ? dt : 0;
      if (resting) { if ((left -= dt) <= 0) { resting = false; left = level ? ROUND : 3; points = []; } }
      else if (on) {
        points.push([ROUND - left, mouse[0] - x, mouse[1] - y]);
        if ((left -= dt) <= 0) {
          const s = level ? wobble(points.filter((p) => p[0] > SKIP)) : 0;
          if (s !== null) { if (level) shakes.push(Math.max(0.05, s)); if (level === GRIPS.length || tooHard(shakes)) return end(); level++; }
          resting = true; left = REST; say();
        }
      } else if (points.length) { points = []; left = level ? ROUND : 3; } // lost the dot: this round starts over
      area.style.setProperty('--left', resting ? 0 : 1 - left / (level ? ROUND : 3));
      requestAnimationFrame(tick);
    };
    say(); requestAnimationFrame(tick);
  };
  go.addEventListener('click', run);
  q('.redo').addEventListener('click', () => { area.hidden = false; run(); });
  q('.use').addEventListener('click', () => done(best));
}
