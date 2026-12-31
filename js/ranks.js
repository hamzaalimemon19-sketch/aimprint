// Ranks for a score out of 100, their badges, and which of two clips did better. Pure functions.
export const RANKS = [
  { id: 'bronze', name: 'Bronze', from: 0, c: ['#f0b384', '#c67c43', '#8f5227', '#4a2510', '#ffe3cb', '#eab98f'] },
  { id: 'silver', name: 'Silver', from: 30, c: ['#f3f7fa', '#b4c1cb', '#7b8b97', '#36424c', '#ffffff', '#d5dee5'] },
  { id: 'gold', name: 'Gold', from: 45, c: ['#ffe58a', '#f2bd2c', '#b87f07', '#5a3a00', '#fffbe3', '#ffe08a'] },
  { id: 'platinum', name: 'Platinum', from: 60, c: ['#b6f7ec', '#4fc7b7', '#1d857b', '#073e3a', '#f0fffc', '#b0f0e5'] },
  { id: 'diamond', name: 'Diamond', from: 70, c: ['#b9dcff', '#4f9df3', '#1d5bba', '#0a2757', '#ffffff', '#b5d8ff'] },
  { id: 'elite', name: 'Elite', from: 80, c: ['#dfe6ec', '#8190a0', '#465361', '#171e26', '#ffffff', '#c9d3dc'] },
  { id: 'champion', name: 'Champion', from: 88, c: ['#ffc08a', '#f2632f', '#ad2a10', '#4d0c02', '#fff0d6', '#ffc772'] },
  { id: 'unreal', name: 'Unreal', from: 95, c: ['#e9c4ff', '#a94fff', '#5a1bb0', '#220650', '#ffffff', '#dcb3ff'] },
];
export const rankOf = (score) => (score === null || score === undefined ? null : RANKS.findLast((r) => score >= r.from));
/** "4 points to Elite", or null at the very top. */
export function toNext(score) {
  const next = score === null ? null : RANKS.find((r) => r.from > score);
  return next ? `${next.from - score} ${next.from - score === 1 ? 'point' : 'points'} to ${next.name}` : null;
}

// Badges are drawn as a right half that is mirrored, so the left can catch the light and the right can sit in shade.
const chevron = (y) => `M23.9 ${y}l11.100 8.500v5.500l-11.100-8.500z`;
const MARKS = {
  bronze: chevron(17),
  silver: chevron(13) + chevron(21.500),
  gold: chevron(9.500) + chevron(17.500) + chevron(25.500),
  platinum: 'M23.9 11.500l3.600 7.700 8.500 1-6.300 5.800 1.700 8.400-7.500-4.200z',
  diamond: 'M23.9 13h7.600l5.500 7.500-13.100 15.500z',
  elite: 'M23.9 10l5 6.500-5 6.500zM23.9 27l5-3 8-7.500-1.500 10-11.500 11z',
  champion: 'M23.9 11.500l4.600 8.500 7.500-5.500-2.500 13h-9.600zM23.9 30h9.100v4h-9.100z',
  unreal: 'M23.9 8l3.100 9 7.500-3.500-3.500 7.500 8 3-8 3 3.500 7.500-7.500-3.500-3.100 9z',
};
// Fine lines cut into the emblem, or a stone set in it.
const CUTS = {
  diamond: ['M23.9 20.500h13.100l-1-1.400h-12.100zM28.500 20.500l-4.600 15.500v-3.800l3.200-11.700zM27.600 13l1.500 7.500h-1.500l-1.500-7.500z', 2],
  platinum: ['M23.9 19.500l2.800 5-2.800 4z', 1], elite: ['M23.9 13.500l2.500 3-2.500 3z', 2],
  champion: ['M23.9 21l2 2.200-2 2.200zM29 22l1.300 1.400-1.300 1.400-1.300-1.400zM23.9 31.400h7.500v1.200h-7.500z', 2],
  unreal: ['M23.9 17.500l5 6.500-5 6.500z', 2],
};
const LEAVES = [[38, 47.500, -8], [45, 41.500, -30], [49, 33.500, -50], [51, 24.500, -68], [50.500, 15.500, -86]];
/** One feather: [inner top, inner bottom, tip x, tip y]. Longer and more of them at higher ranks. */
const FEATHERS = { elite: [[8, 17, 63, 0], [15, 24, 60, 11], [22, 31, 56, 22]], champion: [[6, 14, 67, -7], [12, 20, 65, 4], [18, 26, 61, 14], [24, 33, 56, 24]], unreal: [[4, 12, 68, -9], [10, 17, 63, -1], [15, 23, 68, 8], [21, 28, 61, 16], [26, 35, 63, 29]] };

/** A metal shield with the rank's emblem. Gold gets a gem, Platinum and Diamond a laurel, and Elite and up have wings. */
export function badge(rank, size = 48) {
  if (!rank) return '';
  const [hi, light, dark, deep, ink, shade] = rank.c, id = rank.id, at = RANKS.indexOf(rank);
  const both = (d, l, r = l, o = 1) => `<g${o < 1 ? ` opacity="${o}"` : ''}><path fill="${l}" transform="matrix(-1 0 0 1 48 0)" d="${d}"/><path fill="${r}" d="${d}"/></g>`;
  const feather = ([a, b, x, y]) => both(`M42 ${a}L${x} ${y}L${x - 3} ${y + 9}L42 ${b + 2}z`, deep) + both(`M42 ${a + 1.5}L${x - 1.6} ${y + 2}L${x - 3.4} ${y + 6}L42 ${b - 2}z`, hi, light) + both(`M42 ${b - 2}L${x - 3.4} ${y + 6}L${x - 4} ${y + 7.6}L42 ${b + 0.5}z`, light, dark);
  const leaf = ([x, y, r]) => { const one = `<g transform="translate(${x} ${y}) rotate(${r})"><path fill="${deep}" d="M-1-.5Q4-6.500 11-1 5 5.500-1-.5z"/><path fill="${hi}" d="M0-.6Q4.500-4.800 9.500-1z"/><path fill="${light}" d="M0-.6L9.500-1Q5 3.600 0-.6z"/></g>`; return `<g transform="matrix(-1 0 0 1 48 0)">${one}</g>${one}`; };
  const behind = FEATHERS[id] ? [...FEATHERS[id]].reverse().map(feather).join('') : at > 2 ? LEAVES.map(leaf).join('') : '';
  const shield = both('M24-2l22 7v22c0 12.500-9 20-22 25z', deep) + both('M24 .2l20 6.300V27c0 11-8 18-20 22.800z', hi, light) + both('M24 3.800l16.700 5.300V27c0 9.200-6.700 15-16.700 19.200z', deep)
    + both('M24 5.500l15.200 4.800V27c0 8.200-6.200 13.500-15.200 17.300z', light, dark) + both('M24 44.300C33 40.500 39.200 35.200 39.200 27v-4L24 34z', deep, deep, 0.28) + both('M24 5.500l15.200 4.800v2.400L24 7.900z', '#fff', '#fff', 0.45);
  const studs = both('M42.400 9.200l1 1.300-1 1.300-1-1.300zM42.400 25l1 1.300-1 1.300-1-1.300zM35.500 40l1 1.300-1 1.300-1-1.300z', dark, deep);
  const mark = `<g transform="translate(0 1.400)">${both(MARKS[id], deep, deep, 0.6)}</g>${both(MARKS[id], ink, shade)}`;
  const cut = CUTS[id] ? both(CUTS[id][0], light, CUTS[id][1] > 1 ? dark : light) : '';
  const crown = id === 'champion' || id === 'unreal';
  const gem = crown ? both('M23.900-10l3.600 6 6.500-4-2 9.500-8.100 2.500z', deep) + both('M23.900-7l3 5.200 4.600-2.600-1.100 5-6.500 1.900z', hi, light)
    : at > 1 ? both('M24-7l5.500 6L24 6z', deep) + both('M24-4.800L27.700-1 24 3.700z', ink, shade) : at === 1 ? both('M24-4.500L28-.5 24 4z', deep) + both('M24-2.400L26-.4 24 1.900z', hi, light) : '';
  const [x, w] = FEATHERS[id] ? [-21, 90] : at > 2 ? [-15, 78] : [0, 48];
  return `<svg class="badge" viewBox="${x} -11 ${w} 64" width="${Math.round((size * w) / 64)}" height="${size}" aria-hidden="true">${behind}${shield}${studs}${mark}${cut}${gem}</svg>`;
}

/** The scores a clip is judged on. A part the clip could not show is null. */
const PARTS = [['total', 'Accuracy'], ['aim', 'Aim'], ['move', 'Movement'], ['track', 'Tracking']];
const CLOSE = 4, CLOSE_ALL = 2; // a gap this small could be the reading, not the player
/**
 * Puts two sets of scores side by side: { rows: [{ id, name, a, b, best }], a, b, best }.
 * best is 'a', 'b', 'tie' or null when one side has no score. Only parts both clips show count towards the overall scores.
 */
export function versus(one, two) {
  const pick = (a, b, close = CLOSE) => (a === null || b === null ? null : Math.abs(a - b) <= close ? 'tie' : a > b ? 'a' : 'b');
  const rows = PARTS.map(([id, name]) => ({ id, name, a: one[id], b: two[id], best: pick(one[id], two[id]) }));
  const both = rows.filter((r) => r.best), mean = (k) => Math.round(both.reduce((s, r) => s + r[k], 0) / both.length);
  // One shared part says too little about who played better.
  if (both.length < 2) return { rows, a: null, b: null, best: null };
  const a = mean('a'), b = mean('b');
  return { rows, a, b, best: pick(a, b, CLOSE_ALL) };
}
