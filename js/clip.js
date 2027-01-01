// Reads from a measured clip what the sensitivity questions ask about: where flicks land, how moving enemies are followed, and what goes wrong most.

const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const LAND = 0.008; // this much room around the enemy still counts as on them, in screen heights

/** The enemy, only where the finder itself saw them in this very picture. In between, their place is worked out, which isn't exact enough here. */
function seenIn(f) {
  const b = f.target;
  if (!b || !f.looked) return null;
  const d = (f.dets ?? []).find((q) => Math.abs(q.x - b.x) < Math.max(0.02, b.w * 0.4) && Math.abs(q.y - b.y) < Math.max(0.03, b.h * 0.4));
  return d ? { x: d.x, y: d.y, w: b.w, h: b.h } : null;
}
/** How far the view has turned since the start, per frame. */
function turned(frames) {
  const X = [0], Y = [0];
  for (let i = 1; i < frames.length; i++) { const f = frames[i]; X[i] = X[i - 1] + (f.ok ? f.dx : 0); Y[i] = Y[i - 1] + (f.ok ? f.dy : 0); }
  return { X, Y };
}

/** Quick turns meant for an enemy, and whether each went past, stopped short or landed: [{ t, end }]. */
export function flicksAt(frames) {
  const out = [], { X, Y } = turned(frames), fine = (a, b) => frames.slice(a, b + 1).every((f) => f.ok && !f.cut);
  for (let i = 1; i < frames.length - 2; i++) {
    const f = frames[i];
    if (!f.ok || f.cut) continue;
    const sp = Math.hypot(f.dx, f.dy);
    if (sp / (f.t - frames[i - 1].t) < 0.9) continue;
    const ux = f.dx / sp, uy = f.dy / sp;
    let k = i;
    while (k < frames.length && frames[k].ok && !frames[k].cut && frames[k].dx * ux + frames[k].dy * uy > 0.006) k++;
    const from = i - 1, to = k - 1, go = (X[to] - X[from]) * ux + (Y[to] - Y[from]) * uy;
    i = Math.max(i, to);
    if (go < 0.05) continue;
    // The enemy just before the turn and just after it, both really seen, and moved along to where the turn starts and ends.
    let p = null, q = null;
    for (let j = from; !p && j >= 0 && frames[from].t - frames[j].t < 0.2; j--) { const b = seenIn(frames[j]); if (b && fine(j + 1, from)) p = { ...b, x: b.x - X[from] + X[j], y: b.y - Y[from] + Y[j] }; }
    for (let j = to; !q && j < frames.length && frames[j].t - frames[to].t < 0.15; j++) { const b = seenIn(frames[j]); if (b && fine(to, j)) q = { ...b, x: b.x - X[to] + X[j], y: b.y - Y[to] + Y[j] }; }
    if (!q) continue;
    const half = (Math.abs(ux) * q.w + Math.abs(uy) * q.h) / 2, across = (Math.abs(ux) * q.h + Math.abs(uy) * q.w) / 2;
    if (Math.abs(q.y * ux - q.x * uy) > across + 0.06) continue;
    if (p) {
      // The same enemy: about as big, and still in about the same spot of the world.
      const walked = Math.hypot(q.x + X[to] - p.x - X[from], q.y + Y[to] - p.y - Y[from]), before = p.x * ux + p.y * uy;
      if (walked > 0.1 || q.h > p.h * 1.6 || p.h > q.h * 1.6) continue;
      // Meant for them: they were in that direction, and it ended somewhere near. A much longer turn was for something else.
      if (before < half + 0.02 || go < before * 0.5 || go > before * 1.8) continue;
    } else {
      // They only came into view during the turn. It was meant for them if the crosshair settles on them straight after.
      const near = Math.abs(q.x * ux + q.y * uy) < 0.25, until = frames[to].t + 0.6;
      let on = false;
      for (let j = to; near && !on && j < frames.length && frames[j].t < until; j++) { const b = seenIn(frames[j]); on = !!b && Math.abs(b.x) < b.w / 2 + LAND && Math.abs(b.y) < b.h / 2 + LAND; }
      if (!on) continue;
    }
    const along = q.x * ux + q.y * uy; // in front of the crosshair is short, behind it is past
    out.push({ t: f.t, end: along < -half - LAND ? 'past' : along > half + LAND ? 'short' : 'good' });
  }
  return out;
}

/** Looks at an enemy moving across the view: [{ t, where }], where being 'behind', 'ahead' or 'good'. */
export function followsAt(frames) {
  const out = [], { X } = turned(frames), seen = frames.map(seenIn);
  for (let i = 0, a = 0; i < frames.length; i++) {
    const f = frames[i], b = seen[i];
    while (f.t - frames[a].t > 0.3) a++;
    let from = a;
    while (from < i && !seen[from]) from++;
    const p = seen[from], dt = f.t - frames[from].t;
    if (!b || !p || frames[from].target.id !== f.target.id || dt < 0.18 || frames.slice(from, i + 1).some((q) => !q.ok || q.cut)) continue;
    const v = (b.x + X[i] - p.x - X[from]) / dt, half = b.w / 2;
    // Only while really following: the enemy crosses the view, and the crosshair is near them.
    if (Math.abs(v) < 0.1 || Math.abs(b.x) > half + 0.16 || Math.abs(b.y) > b.h / 2 + 0.12) continue;
    const off = Math.sign(v) * b.x;
    out.push({ t: f.t, where: off > half + LAND ? 'behind' : off < -half - LAND ? 'ahead' : 'good' });
  }
  return out;
}

const count = (list, key, v) => list.filter((q) => q[key] === v).length;
/** The side it goes wrong on, if it does so often enough and clearly more than the other way. */
function side(list, key, one, two) {
  const a = count(list, key, one), b = count(list, key, two), n = list.length;
  for (const [id, x, y] of [[one, a, b], [two, b, a]]) if (x >= n * 0.35 && x >= y * 1.5 + 1) return id;
  return a + b <= n * 0.4 ? 'good' : null;
}

/**
 * What a clip shows: { flick, follow, guns, problem }, each { id, text } or null when the clip doesn't show enough to say.
 * frames come from analyze(), rep from report().
 */
export function readAim(frames, rep) {
  const score = (id) => rep.metrics.find((m) => m.id === id)?.score ?? null;
  const flicks = flicksAt(frames), follows = followsAt(frames);
  let flick = null, follow = null, guns = null;
  if (flicks.length >= 4) {
    const id = side(flicks, 'end', 'past', 'short'), n = count(flicks, 'end', id);
    if (id) flick = { id, text: `You ${{ past: 'went past the enemy', short: 'stopped before the enemy', good: 'landed on the enemy' }[id]} on ${n} of ${flicks.length} flicks.` };
  }
  // Enough looks at it, and in more than one or two fights.
  const passes = follows.filter((q, i) => !i || q.t - follows[i - 1].t > 0.4).length;
  if (follows.length >= 30 && passes >= 3) {
    const id = side(follows, 'where', 'behind', 'ahead'), part = Math.round((10 * count(follows, 'where', id)) / follows.length);
    if (id) follow = { id, text: id === 'good' ? 'Your crosshair mostly stayed on enemies who were moving.' : `Your crosshair was ${id === 'behind' ? 'behind' : 'in front of'} moving enemies about ${Math.max(3, part)} times in 10.` };
  }
  const near = rep.shots.filter((s) => s.target).map((s) => s.target.h);
  if (near.length >= 6) { const h = med(near); if (h > 0.4) guns = { id: 'close', text: 'Most of your fights were up close.' }; else if (h < 0.09) guns = { id: 'far', text: 'Most of your fights were far away.' }; }

  // The weakest of the things a sensitivity can help with, if it's really weak.
  const weak = [
    ['flicks', flick && flick.id !== 'good' ? 100 - (100 * flicks.filter((q) => q.end === flick.id).length) / flicks.length : null, 'Your flicks went wrong more than anything else.'],
    ['tracking', follow && follow.id !== 'good' ? 100 - (100 * follows.filter((q) => q.where === follow.id).length) / follows.length : null, 'Staying on moving enemies went wrong more than anything else.'],
    ['shaky', score('steadiness'), 'Your aim shook while you were shooting.'],
    ['inconsistent', score('steady'), 'Your shots landed in very different places.'],
  ].filter((q) => q[1] !== null && q[1] < 60).sort((p, q) => p[1] - q[1])[0];
  return { flick, follow, guns, problem: weak ? { id: weak[0], text: weak[2] } : null, flicks, follows };
}
