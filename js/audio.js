// Finds gunshots in a clip's soundtrack. Pure functions: no DOM, runs in Node for tests.

const HOP = 0.005; // seconds between envelope samples

/** Fold stereo to mono. */
export function toMono(channels) {
  if (channels.length === 1) return channels[0];
  const out = new Float32Array(channels[0].length);
  for (const c of channels) for (let i = 0; i < out.length; i++) out[i] += c[i] / channels.length;
  return out;
}

/** One-pole band splitter: energy envelopes (dB) in a few bands, one value per HOP. */
function envelopes(x, rate) {
  const edges = [150, 400, 1000, 2500, 6000];
  const hop = Math.round(rate * HOP);
  const n = Math.floor(x.length / hop);
  const bands = Array.from({ length: edges.length + 1 }, () => new Float32Array(n));
  const a = edges.map((f) => 1 - Math.exp((-2 * Math.PI * f) / rate));
  const lp = new Float64Array(edges.length);
  for (let i = 0; i < n; i++) {
    const e = new Float64Array(edges.length + 1);
    for (let k = i * hop; k < (i + 1) * hop; k++) {
      let prev = 0;
      for (let b = 0; b < edges.length; b++) {
        lp[b] += a[b] * (x[k] - lp[b]);
        const d = lp[b] - prev;
        e[b] += d * d;
        prev = lp[b];
      }
      const d = x[k] - prev;
      e[edges.length] += d * d;
    }
    for (let b = 0; b <= edges.length; b++) bands[b][i] = 10 * Math.log10(e[b] / hop + 1e-9);
  }
  return bands;
}

/**
 * Candidate gunshots: sharp, broadband, loud attacks.
 * Each has a time, a rise (dB jump across bands), a level (dB) and a timbre used to
 * separate the player's own gun from everything else.
 */
export function findOnsets(x, rate) {
  const bands = envelopes(x, rate);
  const n = bands[0].length;
  const nb = bands.length;
  const flux = new Float32Array(n);
  for (let i = 12; i < n - 2; i++) {
    let s = 0;
    for (let b = 1; b < nb; b++) {
      let before = 0;
      for (let k = 2; k <= 9; k++) before += bands[b][i - k];
      before /= 8;
      const now = Math.max(bands[b][i], bands[b][i + 1]);
      s += Math.max(0, Math.min(30, now - Math.max(before, -62)));
    }
    flux[i] = s / (nb - 1);
  }
  const out = [];
  const gap = Math.round(0.055 / HOP);
  for (let i = 12; i < n - 12; i++) {
    if (flux[i] < 3) continue;
    let peak = true;
    for (let k = -gap; k <= gap && peak; k++) {
      const v = flux[i + k];
      if (v > flux[i] || (v === flux[i] && k < 0)) peak = false;
    }
    if (!peak) continue;
    const timbre = [];
    let level = -90;
    for (let b = 0; b < nb; b++) {
      let m = -90;
      for (let k = 0; k < 6; k++) m = Math.max(m, bands[b][i + k]);
      timbre.push(m);
      level = Math.max(level, m);
    }
    const total = 10 * Math.log10(timbre.reduce((s, v) => s + 10 ** (v / 10), 0));
    out.push({ t: i * HOP, rise: flux[i], level: total, timbre });
  }
  return out;
}

/**
 * Score every onset 0..1 for "this is the player's own gun".
 * Own shots are the loudest sharp sounds in a clip and all sound alike, so the loudest
 * few set the reference and the rest are compared to it.
 */
export function rateOnsets(onsets) {
  if (!onsets.length) return [];
  const strength = (o) => o.level + o.rise * 0.8;
  const top = [...onsets].sort((a, b) => strength(b) - strength(a));
  const ref = top.slice(0, Math.max(3, Math.min(12, Math.round(top.length * 0.12))));
  const med = (a) => [...a].sort((p, q) => p - q)[a.length >> 1];
  const refLevel = med(ref.map((o) => o.level));
  const refRise = med(ref.map((o) => o.rise));
  const refTimbre = ref[0].timbre.map((_, b) => med(ref.map((o) => o.timbre[b])));
  let last = null; // most recent onset that was itself a likely shot
  const rated = onsets.map((o) => {
    // In automatic fire the previous shot is still ringing, so the jump in volume is small
    // even though the shot is just as loud. Expect less rise there.
    const inBurst = last && o.t - last.t < 0.24;
    const wantRise = inBurst ? Math.min(refRise, 6) : refRise;
    const dLevel = Math.max(0, refLevel - o.level - 1);
    const dRise = Math.max(0, wantRise - o.rise);
    // Shape only: remove the overall loudness difference before comparing bands.
    const off = o.timbre.reduce((s, v, b) => s + v - refTimbre[b], 0) / o.timbre.length;
    const dShape = Math.sqrt(o.timbre.reduce((s, v, b) => s + (v - refTimbre[b] - off) ** 2, 0) / o.timbre.length);
    const cost = dLevel / 7 + dRise / (inBurst ? 7 : 16) + dShape / 8;
    const r = { ...o, p: Math.exp(-0.5 * cost * cost) };
    if (r.p > 0.5) last = r;
    return r;
  });
  return rated;
}

/** Keep onsets above the threshold and restore single shots missing from a steady spray. */
export function pickShots(rated, threshold) {
  const s = rated.filter((o) => o.p >= threshold);
  const out = [];
  for (let i = 0; i < s.length; i++) {
    out.push(s[i]);
    if (!s[i + 1]) continue;
    const near = [];
    for (let k = Math.max(0, i - 4); k < Math.min(s.length - 1, i + 5); k++) {
      const d = s[k + 1].t - s[k].t;
      if (k !== i && d < 0.16) near.push(d);
    }
    if (near.length < 2) continue;
    near.sort((a, b) => a - b);
    const beat = near[near.length >> 1];
    const gap = (s[i + 1].t - s[i].t) / beat;
    if (gap > 1.75 && gap < 2.25) out.push({ ...s[i], t: s[i].t + beat, p: threshold, filled: true });
  }
  return out;
}

/** 0..1: how cleanly gunshots stand out. Music and voice chat push this down. */
export function clarity(rated) {
  const sure = rated.filter((o) => o.p > 0.7).length;
  const unsure = rated.filter((o) => o.p > 0.25 && o.p <= 0.7).length;
  return sure + unsure < 2 ? 0 : sure / (sure + unsure);
}
