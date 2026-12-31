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

export const TICK = '<svg class="ok" viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="28"/><path pathLength="1" d="M17 31l9 9 18-20"/></svg>';
// The dot moves like enemies do in the game: slow and short where you hold an angle, quick and wide where everyone runs and jumps.
const SLOW = ['valorant', 'cs2', 'r6', 'tarkov', 'pubg', 'bloxstrike', 'counter-blox', 'one-tap', 'operation-one', 'sniper-arena', 'murderers-sheriffs'];
export const paceOf = (id) => (SLOW.includes(id) ? { slow: true, wide: 0.2, speed: 0.75, near: 70 } : { slow: false, wide: 0.37, speed: 1.25, near: 100 });

/** The test for one game. name: how to call it in a sentence. */
export const GRIP = (id, name) => `<div class="spin grip"><p>${paceOf(id).slow ? `In ${name} you aim with small, careful moves, so the dot goes slowly.` : `In ${name} enemies run and jump, so the dot goes fast and far.`} Follow it with your mouse. Start softly and squeeze a bit harder each time the page says so. You get a tick when it finds the right grip for you.</p>
  <div class="track"><button type="button" class="btn go">Start</button><b class="now" role="status"></b><i class="ball" hidden></i></div>
  <div class="found" hidden></div><div class="acts" hidden><button type="button" class="btn use">Use this grip</button><button type="button" class="quiet redo">Do it again</button></div></div>`;

/** Runs the test inside el, which holds GRIP(id). done(grip) gets 1 to 4. */
export function gripTest(el, id, done) {
  const pace = paceOf(id);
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
      found.innerHTML = `${TICK}<h4>${gripText(best)}</h4>${meter(best)}<p>${r.same ? 'You shake about the same however hard you hold it, so keep it soft. That tires your hand less.' : 'This is how hard to grip your mouse. Your hand was steadiest like this.'}</p>
        <dl>${shakes.map((s, i) => `<div${i + 1 === best ? ' class="mine"' : ''}><dt>${GRIPS[i][0]}</dt><dd><i style="width:${((100 * s) / top).toFixed(0)}%"></i></dd></div>`).join('')}</dl><p class="small">A shorter bar means less shaking.</p>`;
      found.hidden = acts.hidden = false;
      q('.use').focus({ preventScroll: true });
    };
    const tick = (at) => {
      if (!el.isConnected) return;
      const dt = Math.min(0.05, Math.max(0, (at - before) / 1000)), W = area.clientWidth, H = area.clientHeight;
      before = at;
      const x = W * (0.5 + pace.wide * Math.sin(path * pace.speed)), y = H * (0.6 + 0.16 * Math.sin(path * pace.speed * 1.5));
      ball.style.transform = `translate(${x}px,${y}px)`;
      const on = mouse && Math.hypot(mouse[0] - x, mouse[1] - y) < pace.near;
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
