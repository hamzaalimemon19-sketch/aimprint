// Turns jumpy per-frame sightings into one steady box per enemy. Pure functions.
// Boxes are followed in "world" space: the player's own aim movement is taken out first, so a
// quick flick does not look like the enemy jumping. Each box is then smoothed using the frames
// before AND after it, which steadies it without making it lag behind.

const START = 0.34, KEEP = 0.16, GAP = 0.45;

/**
 * Could this be an enemy, going by where it is on screen? In third person the player's own character stands left of
 * the middle and reaches down past it. In first person the player's gun and hands fill the lower right.
 */
export function plausible(b, third) {
  if (third) return !(b.h > 0.1 && b.x > -0.5 && b.x < 0.06 && b.y + b.h / 2 > 0.12);
  return !(b.x > 0.1 && b.y - b.h / 2 > 0.015);
}

/** Every thing the finder followed, enemy or not. */
export function follow(frames) {
  const n = frames.length;
  const cx = new Float64Array(n), cy = new Float64Array(n), scene = new Int32Array(n);
  for (let i = 1; i < n; i++) {
    const f = frames[i];
    cx[i] = cx[i - 1] + (f.ok ? f.dx : 0);
    cy[i] = cy[i - 1] + (f.ok ? f.dy : 0);
    scene[i] = scene[i - 1] + (f.cut ? 1 : 0);
  }

  const tracks = [];
  let live = [];
  for (let i = 0; i < n; i++) {
    const f = frames[i];
    live = live.filter((k) => f.t - k.t < GAP && k.scene === scene[i]);
    if (!f.dets?.length) continue;
    const pairs = [];
    f.dets.forEach((b, d) => live.forEach((k, q) => {
      const dt = f.t - k.t, r = b.h / k.h;
      if (r > 1.75 || r < 0.57) return;
      const wx = Math.hypot(b.x + cx[i] - (k.x + k.vx * dt), b.y + cy[i] - (k.y + k.vy * dt));
      const sx = Math.hypot(b.x - k.sx, b.y - k.sy); // still works where the background gives no motion reading
      const dist = Math.min(wx, sx), gate = Math.max(0.045, k.h * 0.55) + dt * 0.25;
      if (dist < gate) pairs.push([dist / gate + Math.abs(Math.log(r)) * 0.4 - b.s * 0.3, d, q]);
    }));
    pairs.sort((a, b) => a[0] - b[0]);
    const usedD = new Set(), usedK = new Set();
    for (const [, d, q] of pairs) {
      if (usedD.has(d) || usedK.has(q)) continue;
      const b = f.dets[d], k = live[q];
      if (b.s < KEEP) continue;
      usedD.add(d); usedK.add(q);
      const dt = Math.max(0.02, f.t - k.t), X = b.x + cx[i], Y = b.y + cy[i];
      k.vx = k.vx * 0.7 + Math.max(-1.2, Math.min(1.2, (X - k.x) / dt)) * 0.3;
      k.vy = k.vy * 0.7 + Math.max(-1.2, Math.min(1.2, (Y - k.y) / dt)) * 0.3;
      Object.assign(k, { x: X, y: Y, sx: b.x, sy: b.y, h: k.h * 0.6 + b.h * 0.4, t: f.t });
      k.pts.push({ i, t: f.t, x: X, y: Y, sx: b.x, sy: b.y, w: b.w, h: b.h, s: b.s, hd: rel(b) });
    }
    f.dets.forEach((b, d) => {
      if (usedD.has(d) || b.s < START) return;
      if (live.some((k) => k.t === f.t && Math.abs(k.sx - b.x) < b.w * 0.5 && Math.abs(k.sy - b.y) < b.h * 0.5)) return; // same person twice
      const p = { i, t: f.t, x: b.x + cx[i], y: b.y + cy[i], sx: b.x, sy: b.y, w: b.w, h: b.h, s: b.s, hd: rel(b) };
      const k = { x: p.x, y: p.y, sx: b.x, sy: b.y, vx: 0, vy: 0, h: b.h, t: f.t, scene: scene[i], pts: [p] };
      tracks.push(k); live.push(k);
    });
  }

  return { tracks, cx, cy };
}

export function solve(frames, { third = false } = {}) {
  const n = frames.length, { tracks, cx, cy } = follow(frames);
  const good = tracks.filter((k) => {
    const best = Math.max(...k.pts.map((p) => p.s));
    const tall = median(k.pts.map((p) => p.h)), age = k.pts.at(-1).t - k.pts[0].t;
    // Far enemies are faint, so patience counts for them. Anything big should be plain to see, and for more than a blink.
    if (tall < 0.07 ? best < 0.4 || (best < 0.5 && k.pts.length < 6) : best < 0.5) return false;
    if (tall > 0.08 && k.pts.reduce((s, p) => s + p.s, 0) / k.pts.length < 0.47) return false;
    if (best < 0.8 && (k.pts.length < 3 || age < 0.12)) return false;
    if (tall > 0.25 && (k.pts.length < 4 || age < 0.22)) return false;
    if (stuck(k, cx, cy)) return false;
    // Real enemies are found again and again. Guns and scenery only fool the detector now and then.
    let looks = 0;
    for (let i = k.pts[0].i; i <= k.pts.at(-1).i; i++) if (frames[i].dets) looks++;
    if (best < 0.62 && k.pts.length < looks * 0.4) return false;
    return !(third && isSelf(k, cx, cy));
  });

  // Smooth every track and lay the results back over the frames.
  const seen = Array.from({ length: n }, () => []);
  for (const k of good) {
    const a = k.pts[0].i, z = k.pts.at(-1).i;
    const conf = k.pts.reduce((s, p) => s + p.s, 0) / k.pts.length;
    for (let i = a; i <= z; i++) {
      const b = fit(k.pts, frames[i].t);
      if (b) seen[i].push({ x: b.x - cx[i], y: b.y - cy[i], w: b.w, h: b.h, s: conf, head: headAt(k.pts, frames[i].t, b, cx[i], cy[i]), track: k });
    }
  }

  // Follow one enemy at a time: whoever is nearest the crosshair, without hopping between two.
  let current = null;
  return seen.map((list) => {
    if (!list.length) { current = null; return null; }
    const gap = (b) => Math.hypot(Math.max(0, Math.abs(b.x) - b.w / 2), Math.max(0, Math.abs(b.y) - b.h / 2)) + Math.hypot(b.x, b.y) * 0.1 - (b.track === current ? 0.035 : 0);
    const best = list.reduce((p, q) => (gap(q) < gap(p) ? q : p));
    current = best.track;
    const { track, ...box } = best;
    return { ...box, id: good.indexOf(track) };
  });
}

/** The head's place inside its body box, in body heights, so it can be smoothed on its own. */
const rel = (b) => b.head && { x: (b.head.x - b.x) / b.h, y: (b.head.y - b.y + b.h / 2) / b.h, w: b.head.w / b.h, h: b.head.h / b.h, s: b.head.s };

function headAt(pts, t, b, ox, oy) {
  const near = pts.filter((p) => p.hd && Math.abs(p.t - t) < 0.4);
  const seen = near.length >= 2 || (near.length === 1 && near[0].hd.s > 0.5);
  if (!seen) return null;
  const at = (k) => { // weighted median: one odd look cannot pull it away
    const list = near.map((p) => [p.hd[k], p.hd.s * Math.exp(-0.5 * ((p.t - t) / 0.13) ** 2) + 1e-6]).sort((p, q) => p[0] - q[0]);
    let half = list.reduce((a, q) => a + q[1], 0) / 2;
    for (const [v, w] of list) if ((half -= w) <= 0) return v;
    return list.at(-1)[0];
  };
  return { x: b.x - ox + at('x') * b.h, y: b.y - oy - b.h / 2 + at('y') * b.h, w: at('w') * b.h, h: at('h') * b.h };
}

/** Weighted straight-line fit around time t, with outliers turned down. */
function fit(pts, t) {
  const near = pts.filter((p) => Math.abs(p.t - t) < 0.34);
  if (!near.length) return null;
  const gauss = (d, s) => Math.exp(-0.5 * (d / s) ** 2);
  let reach = 0.075; // widen until there is something to work with
  while (reach < 0.2 && near.filter((p) => Math.abs(p.t - t) < reach * 1.6).length < 4) reach += 0.02;
  const line = (key, sd, slope) => {
    const mid = median(near.map((p) => p[key]));
    const spread = Math.max(0.004, median(near.map((p) => Math.abs(p[key] - mid))) * 2.5);
    let w = near.map((p) => p.s * gauss(p.t - t, sd) + 1e-9), v = mid;
    for (let pass = 0; pass < 3; pass++) {
      let S = 0, T = 0, TT = 0, V = 0, TV = 0;
      near.forEach((p, i) => { const u = p.t - t; S += w[i]; T += w[i] * u; TT += w[i] * u * u; V += w[i] * p[key]; TV += w[i] * u * p[key]; });
      const det = S * TT - T * T, m = slope && det > S * S * 1e-5 ? (S * TV - T * V) / det : 0;
      v = (V - m * T) / S;
      w = near.map((p) => { const r = Math.abs(p[key] - v - m * (p.t - t)) / spread; return (p.s * gauss(p.t - t, sd) + 1e-9) / (1 + r * r); });
    }
    return v;
  };
  return { x: line('x', reach, true), y: line('y', reach, true), w: line('w', 0.16, false), h: line('h', 0.16, false) };
}

function median(a) { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

/** Painted on the screen, like an icon or a part of the gun: it stays put while the view turns, and it isn't what is being aimed at. */
function stuck(k, cx, cy) {
  const p = k.pts, mx = median(p.map((q) => q.sx)), my = median(p.map((q) => q.sy)), w = median(p.map((q) => q.w)), h = median(p.map((q) => q.h));
  if (Math.abs(mx) < w / 2 + 0.05 && Math.abs(my) < h / 2 + 0.05) return false;
  let turned = 0;
  for (let i = p[0].i + 1; i <= p.at(-1).i; i++) turned += Math.hypot(cx[i] - cx[i - 1], cy[i] - cy[i - 1]);
  return turned > 0.1 && median(p.map((q) => Math.hypot(q.sx - mx, q.sy - my))) < 0.012;
}

/** The player's own character: big, off to one side, and glued to the screen while the view turns. */
function isSelf(k, cx, cy) {
  const p = k.pts;
  if (median(p.map((q) => q.h)) < 0.24) return false;
  const mx = median(p.map((q) => q.sx)), my = median(p.map((q) => q.sy)), mw = median(p.map((q) => q.w));
  if (Math.abs(mx) < mw * 0.25 && Math.abs(my) < 0.05) return false;
  const drift = median(p.map((q) => Math.hypot(q.sx - mx, q.sy - my)));
  let turned = 0;
  for (let i = p[0].i + 1; i <= p.at(-1).i; i++) turned += Math.hypot(cx[i] - cx[i - 1], cy[i] - cy[i - 1]);
  return drift < 0.035 && (turned > 0.12 || p.length > 20);
}
