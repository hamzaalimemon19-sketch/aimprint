// Works out a mouse sensitivity from a few answers. Pure functions.
// Everything is kept as the centimetres of mouse movement for one full turn (cm/360), because that is the one
// number that means the same thing in every game. Each game then turns it into its own setting.

/**
 * One line per game, each with its own scale.
 * yaw: degrees turned by one count of the mouse at a setting of 1. dp: decimals the game's setting is worth typing.
 * mid: a normal full turn for the game, in cm. dpi: the mouse DPI to suggest.
 * pros: where the middle half of listed professionals play (ProSettings.net lists, medians 30, 52, 60 and 37 cm).
 * set: what the game calls the sensitivity itself.
 * aim: its settings for aiming down sights, { id, name, normal, dp, unit }. They are a share of the main one, unless alone is set.
 *   same: starts out as the same number as the main one.
 * rough: the scale was measured by players and can be a little off, so checking it matters more.
 */
const ONE = ['Mouse sensitivity'], ADS = 'Aim down sights multiplier';
const aim = (id, name, normal = null, dp = 2, more = {}) => ({ id, name, normal, dp, ...more }), PCT = { unit: '%' };
export const SENS = [
  { id: 'fortnite', name: 'Fortnite', yaw: 0.005555, dp: 1, unit: '%', mid: 30, pros: [26, 34], set: ['X-axis sensitivity', 'Y-axis sensitivity'], aim: [aim('ads', 'Targeting sensitivity', 45, 0, PCT), aim('scope', 'Scope sensitivity', 45, 0, PCT)], why: 'You turn a lot to build and edit, so people play it fast.' },
  { id: 'cod', name: 'Call of Duty', yaw: 0.0066, dp: 2, mid: 30, set: ONE, aim: [aim('ads', ADS, 1)], why: 'Enemies are close and quick, so people play it fast.' },
  { id: 'cs2', name: 'Counter-Strike 2', yaw: 0.022, dp: 2, mid: 48, pros: [42, 55], set: ONE, aim: [aim('scope', 'Zoom sensitivity multiplier', 1)], why: 'You hold angles and aim for small heads, so people play it slow.' },
  { id: 'valorant', name: 'Valorant', yaw: 0.07, dp: 3, mid: 52, pros: [47, 73], set: ['Sensitivity: aim'], aim: [aim('ads', 'ADS sensitivity multiplier', 1), aim('scope', 'Scoped sensitivity multiplier', 1)], why: 'One headshot wins the fight, so people play it slow.' },
  { id: 'roblox', name: 'Roblox', yaw: 0.39783, dp: 3, mid: 34, rough: true, set: ['Roblox camera sensitivity'], why: 'Players jump and slide around you, so it needs to turn quickly but still stay on them.' },
  { id: 'apex', name: 'Apex Legends', yaw: 0.022, dp: 1, mid: 36, pros: [35, 43], set: ONE, aim: [aim('ads', ADS, 1)], why: 'Fights are long and people slide around, so it sits in the middle.' },
  { id: 'marvel-rivals', name: 'Marvel Rivals', yaw: 0.0175, dp: 2, mid: 32, rough: true, set: ['Horizontal sensitivity', 'Vertical sensitivity'], aim: [aim('ads', 'Aiming sensitivity, for each hero')], why: 'Heroes fly and dive at you, so people play it fairly fast.' },
  { id: 'overwatch', name: 'Overwatch 2', yaw: 0.0066, dp: 2, mid: 30, set: ONE, aim: [aim('scope', 'Aim while zoomed: Widowmaker, Ana', 37.9, 1, PCT), aim('ads', 'Aim while zoomed: Ashe', 51.5, 1, PCT)], why: 'Heroes come from every side, so people play it fast.' },
  { id: 'r6', name: 'Rainbow Six Siege', yaw: 0.00572958, dp: 0, mid: 38, dpi: 400, set: ['Horizontal sensitivity', 'Vertical sensitivity'], aim: [aim('ads', 'Aim down sights sensitivity', 50, 0)], why: 'You peek small holes and hold doors, so it leans slow.' },
  { id: 'pubg', name: 'PUBG', yaw: 0.05, curve: 50, dp: 0, mid: 38, rough: true, set: ['General sensitivity'], aim: [aim('ads', 'Aim sensitivity', null, 0, { alone: true, same: true }), aim('scope', 'Scoping sensitivity', null, 0, { alone: true, same: true })], why: 'Fights are far away and guns kick hard, so it leans slow.' },
  { id: 'the-finals', name: 'The Finals', yaw: 0.001, dp: 0, mid: 32, rough: true, set: ONE, aim: [aim('ads', 'Zoom sensitivity multiplier', 100, 0, PCT)], why: 'Everything moves and breaks around you, so people play it fairly fast.' },
  { id: 'tarkov', name: 'Escape from Tarkov', yaw: 0.125, dp: 2, mid: 36, rough: true, set: ONE, aim: [aim('ads', 'Aiming sensitivity', null, 2, { alone: true, same: true })], why: 'One good shot ends it, but you still have to check behind you.' },
  { id: 'battlefield', name: 'Battlefield 6', yaw: null, mid: 34, set: ['cm/360, shown in the mouse sensitivity menu'], aim: [aim('ads', 'Zoom sensitivity', 100, 0, PCT)], why: 'Big maps with close fights in between, so it sits in the middle.' },
  { id: 'halo', name: 'Halo Infinite', yaw: 0.0225, dp: 1, mid: 30, rough: true, set: ONE, aim: [aim('ads', 'Zoom sensitivity')], why: 'Fights take a while and people strafe and jump, so people play it fast.' },
  { id: 'destiny-2', name: 'Destiny 2', yaw: 0.0066, dp: 0, mid: 30, dpi: 400, set: ONE, aim: [aim('ads', 'Aim down sights modifier', 1, 1)], why: 'Enemies come from every side, so people play it fast.' },
  { id: 'tf2', name: 'Team Fortress 2', yaw: 0.022, dp: 2, mid: 34, set: ONE, aim: [aim('scope', 'zoom_sensitivity_ratio, in the console', 0.79)], why: 'Scouts and Spies get behind you, so it sits in the middle.' },
  { id: 'krunker', name: 'Krunker', yaw: 0.1375, dp: 2, mid: 28, rough: true, set: ['Sensitivity X', 'Sensitivity Y'], aim: [aim('ads', 'Aim sensitivity, X and Y', null, 2, { alone: true, same: true })], why: 'Everyone is moving at full speed, so people play it fast.' },
  { id: 'other', name: 'Another game', yaw: null, open: true, mid: 34, set: ['Sensitivity in your game'], aim: [aim('ads', 'Aiming sensitivity')], why: 'Starts from the middle, because every game is different.' },
];

/**
 * Roblox games. All of them use the camera sensitivity from the Roblox menu, and many put a sensitivity of their own on top.
 * own: that second one. one: the value that changes nothing, only where players agree on it. max: how far it surely goes.
 * maybe: not sure the game has it, so it can be left empty.
 */
const own = (name, more = {}) => ({ name: `${name} sensitivity`, dp: 0, ...more }), MAYBE = { maybe: true };
const RUN = 'Players jump and slide around you, so it needs to turn quickly but still stay on them.', HOLD = 'You hold angles and aim for heads, so it’s better a bit slow.', SNIPE = 'One shot decides it, so stopping right on someone matters more than turning fast.';
const BLOX = [
  ['rivals-roblox', 'Rivals', 34, RUN, own('Rivals', { unit: '%', one: 100, max: 100 }), [aim('ads', 'While aiming', 100, 0, PCT), aim('scope', 'While scoped', 100, 0, PCT)]],
  ['arsenal', 'Arsenal', 32, RUN],
  ['hypershot', 'Hypershot', 32, RUN, own('Hypershot'), [aim('ads', 'Aiming sensitivity')]],
  ['bloxstrike', 'BloxStrike', 44, HOLD, own('BloxStrike'), [aim('scope', 'Scoped sensitivity')]],
  ['one-tap', 'One Tap', 42, HOLD, own('One Tap', MAYBE), [aim('scope', 'Scoped sensitivity')]],
  ['phantom-forces', 'Phantom Forces', 36, 'Fights go from close to far, so it sits in the middle.', own('Phantom Forces'), [aim('ads', 'Aim sensitivity multiplier', 1)]],
  ['operation-one', 'Operation One', 42, HOLD, own('Operation One'), [aim('ads', '1x scope sensitivity', null, 0), aim('scope', '2x scope sensitivity', null, 0)]],
  ['murderers-sheriffs', 'Murderers vs Sheriffs', 34, SNIPE, own('Game', MAYBE)],
  ['sniper-arena', 'Sniper Arena', 40, SNIPE, own('Sniper Arena', MAYBE), [aim('scope', 'Scoped sensitivity')]],
  ['bad-business', 'Bad Business', 34, RUN, own('Bad Business'), [aim('ads', 'Aiming sensitivity')]],
  ['counter-blox', 'Counter Blox', 46, HOLD, own('Counter Blox', MAYBE), [aim('scope', 'Scoped sensitivity')]],
  ['frontlines', 'Frontlines', 34, 'It plays like Call of Duty, with quick fights up close.', own('Frontlines', MAYBE), [aim('ads', 'Aiming sensitivity')]],
  ['energy-assault', 'Energy Assault', 32, RUN, own('Energy Assault'), [aim('ads', 'Scoped sensitivity'), aim('scope', 'Sniper rifle sensitivity')]],
  ['big-paintball', 'Big Paintball', 32, RUN, own('Big Paintball', MAYBE)],
  ['da-hood', 'Da Hood', 34, 'People run and jump all around you, so it needs to turn quickly.', own('Da Hood', MAYBE)],
  ['gunfight-arena', 'Gunfight Arena', 34, RUN, own('Gunfight Arena', MAYBE), [aim('ads', 'Aiming sensitivity')]],
  ['roblox-other', 'Another Roblox game', 34, 'Starts from the middle for Roblox shooters.', own('Game', MAYBE), [aim('ads', 'Aiming sensitivity')]],
].map(([id, name, mid, why, mine, aims]) => ({ ...SENS.find((g) => g.id === 'roblox'), id, name, mid, why, own: mine, aim: aims, roblox: true }));
export const sensGame = (id) => SENS.find((g) => g.id === id) ?? BLOX.find((g) => g.id === id) ?? SENS.at(-1);
/** The game the answers are about: Roblox is a second choice of its own. */
export const pickOf = (a) => (a.game === 'roblox' && a.sub ? a.sub : a.game);
/** 400, 800 and 1600 all work. 800 is a common pick, and Siege and Destiny only take whole numbers, so a lower DPI gives them finer steps. */
export const dpiFor = (g) => g.dpi ?? 800;

const TURN = 360 * 2.54; // degrees in a turn, centimetres in an inch
// Most games multiply. PUBG's slider makes turning ten times faster for every 50 steps.
export const toCm = (g, dpi, sens) => (g.pad ? g.look / sens : TURN / (dpi * g.yaw * (g.curve ? 10 ** ((sens - g.curve) / 50) : sens)));
export const toSens = (g, dpi, cm) => { const k = TURN / (dpi * cm * g.yaw); return g.curve ? g.curve + 50 * Math.log10(k) : k; };
/** The number to type in, as the game writes it: "6.4%". */
export const written = (g, dpi, cm) => (g.pad ? padText(g, padValue(g, cm)) : g.yaw ? `${toSens(g, dpi, cm).toFixed(g.dp)}${g.unit ?? ''}` : `${Math.round(cm)} cm`);

// Every game has its own chart: what counts as low in Fortnite is high in Valorant. [id, name, slowest, fastest], against the game's normal.
const BANDS = [['vlow', 'Very low', Infinity, 1.42], ['low', 'Low', 1.42, 1.15], ['medium', 'Medium', 1.15, 0.87], ['high', 'High', 0.87, 0.68], ['vhigh', 'Very high', 0.68, 0]];
/** The game's chart from slow to fast: [{ id, name, from, to }] in cm, from being the slower end. */
export const chart = (g) => BANDS.map(([id, name, a, b]) => ({ id, name, from: g.mid * a, to: g.mid * b }));
export const bandOf = (g, cm) => (g.tops ? chart(g)[g.tops.findIndex((top) => padValue(g, cm) <= top)] : chart(g).find((b) => cm > b.to));
/** A band in the game's own numbers: "6.0% to 7.9%". */
export const span = (g, dpi, { id, from, to }) => {
  if (g.tops) { const i = BANDS.findIndex((b) => b[0] === id), low = (g.tops[i - 1] ?? 0) + 1, top = to === 0 ? g.max : g.tops[i]; return low === top ? `${low}` : `${low} to ${top}`; }
  const up = g.yaw || g.pad, w = (cm) => written(g, dpi, cm); 
  return from === Infinity ? (up ? `Under ${w(to)}` : `Over ${w(to)}`) : to === 0 ? (up ? `Over ${w(from)}` : `Under ${w(from)}`) : `${w(from)} to ${w(to)}`;
};

/**
 * Controllers have no DPI and no exact conversion between games. Each game starts from the middle of what player guides
 * suggest, and the answers move it from there. "cm" is then just how slow it is against that middle: 1 is normal, above 1 is slower.
 * look: the normal number, step: how fine the setting is, max: its top. def: guides don't agree, so it's a share of the game's default.
 * set: [name in the game, what to type]: 1 is the sensitivity, any other number a share of it, 'dead' the deadzone, 'curve' the
 * response curve, and { to: 3, step: 1 } a setting of its own that moves along.
 */
const PAD = {
  fortnite: { look: 45, step: 1, max: 100, unit: '%', dead: [5, 0, '%'], curve: ['Linear', 'Exponential'], set: [['Look horizontal speed', 1], ['Look vertical speed', 1], ['Aim down sights speed, both ways', { to: 10, step: 1, unit: '%' }], ['Right stick deadzone', 'dead'], ['Look input curve', 'curve']] },
  cod: { look: 1.6, step: 0.05, max: 20, dead: [5, 0], set: [['Horizontal stick sensitivity', 1], ['Vertical stick sensitivity', 1], [ADS, '0.90'], ['Right stick deadzone, minimum', 'dead'], ['Aim response curve', 'Dynamic']], note: 'These are for Black Ops 7. In older games where 6 is normal, use SCALE.', old: 6 },
  valorant: { look: 100, step: 5, max: 300, unit: '%', def: true, set: [['Sensitivity, against the default', 1], ['Deadzone', 'dead']], note: 'Valorant is only on controller on PlayStation and Xbox. ' },
  roblox: { look: 100, step: 5, max: 300, unit: '%', def: true, set: [['Sensitivity, against the default', 1], ['Deadzone', 'dead']] },
  apex: { look: 4, step: 1, max: 8, tops: [2, 3, 4, 5, 8], dead: [['None', 'Small', 'Large']], curve: ['Linear', 'Classic'], set: [['Look sensitivity', 1], ['Aim down sights sensitivity', { to: 3, step: 1 }], ['Look deadzone', 'dead'], ['Response curve', 'curve']] },
  'marvel-rivals': { look: 200, step: 5, max: 500, dead: [5, 0], set: [['Horizontal sensitivity', 1], ['Vertical sensitivity', 0.75], ['Minimum input deadzone', 'dead']] },
  overwatch: { look: 42, step: 1, max: 100, set: [['Horizontal sensitivity', 1], ['Vertical sensitivity', 0.83], ['Deadzone', 'dead']] },
  r6: { look: 40, step: 1, max: 100, dead: [5, 0], set: [['Horizontal sensitivity', 1], ['Vertical sensitivity', 0.67], ['Aim down sights sensitivity', { to: 26, step: 1 }], ['Right stick deadzone', 'dead']] },
  pubg: { look: 13, step: 1, max: 20, dead: [10, 0], set: [['General sensitivity', 1], ['Deadzone', 'dead']] },
  'the-finals': { look: 180, step: 5, max: 500, dead: [10, 0], set: [['Horizontal look sensitivity', 1], ['Vertical look sensitivity', 0.72], ['Zoom sensitivity', '50%'], ['Aiming inner deadzone', 'dead'], ['Response curve', 'Exponential']] },
  battlefield: { look: 35, step: 1, max: 100, dead: [3, 0], set: [['Infantry aim sensitivity', 1], ['Right stick centre deadzone', 'dead']] },
  halo: { look: 5, step: 0.5, max: 10, dead: [5, 0], set: [['Look sensitivity, horizontal', 1], ['Look sensitivity, vertical', 1], ['Look acceleration', '4'], ['Look stick centre deadzone', 'dead']] },
  'destiny-2': { look: 10, step: 1, max: 20, dead: [0.05, 2], set: [['Look sensitivity', 1], ['Aim down sights modifier', '0.7'], ['Look deadzone', 'dead']] },
  other: { look: 100, step: 5, max: 300, unit: '%', def: true, set: [['Sensitivity, against the default', 1], ['Deadzone', 'dead']] },
};
/** The game as it is played on this device. Null when it isn't played on controller. */
export const gameOn = (device, id) => { const g = sensGame(id); return device !== 'pad' ? g : (PAD[g.id] ?? (g.roblox && PAD.roblox)) ? { ...g, pros: null, own: null, aim: null, open: false, ...(PAD[g.id] ?? PAD.roblox), pad: true, mid: 1 } : null; };
export const bloxOn = (device) => BLOX.map((g) => gameOn(device, g.id));
export const gamesOn = (device) => SENS.map((g) => gameOn(device, g.id)).filter(Boolean);
const places = (step) => (String(step).split('.')[1] ?? '').length;
const snap = (v, step, max = Infinity) => Math.max(step, Math.min(max, Math.round(v / step) * step));
/** The controller sensitivity itself, as a number the game accepts. */
export const padValue = (g, slow) => snap(g.look / slow, g.step, g.max);
export const padText = (g, v) => `${v.toFixed(places(g.step))}${g.unit ?? ''}`;
// How much the stick moves on its own, and how much bigger the deadzone has to be for it.
const DRIFT = { none: [0, 1, 'Low'], unsure: [0, 1, 'Low'], little: [1, 1.8, 'Mid'], lots: [2, 3, 'High'] };
/** Everything to type in for a controller: [[name, value]]. */
export function padSettings(g, slow, a = {}) {
  const v = padValue(g, slow), [n, times, word] = DRIFT[a.drift] ?? DRIFT.none;
  const steady = a.problem === 'shaky' || a.style === 'sniper' || a.feel === 'smooth';
  const dead = !g.dead ? word : Array.isArray(g.dead[0]) ? g.dead[0][n] : `${(g.dead[0] * times).toFixed(g.dead[1])}${g.dead[2] ?? ''}`;
  return g.set.map(([name, how]) => [name, how === 'dead' ? dead : how === 'curve' ? g.curve[steady ? 1 : 0] : typeof how === 'number' ? padText(g, snap(v * how, g.step, g.max)) : typeof how === 'object' ? `${snap(how.to / slow, how.step)}${how.unit ?? ''}` : how]);
}

/** What a rough answer is taken as, in cm. */
const ROUGH = { vlow: 1.6, low: 1.27, medium: 1, high: 0.72 };
/** What the rough answers for a full turn stand for, in cm. */
export const LENGTHS = { card: 10, paper: 21, sheet: 30, board: 45, more: 75 };
/** How far the mouse can go in one swipe, in cm. */
export const ROOM = { small: 25, medium: 40, large: 70 };

// How much slower (above 1) or faster (below 1) each answer makes it, and why.
const PULL = {
  problem: {
    shaky: [1.16, 'Your aim feels shaky', 'A slower setting makes the small shakes of your hand smaller on screen.'],
    turn: [0.82, 'You can’t turn fast enough', 'A faster setting gets you round to someone behind you in one swipe.'],
    inconsistent: [1.07, 'Your aim is inconsistent', 'A little slower forgives small differences between one swipe and the next.'],
    tracking: [1, 'You struggle with tracking', 'Tracking needs a setting that is neither jumpy nor tiring, so this stays near the middle for your game.'],
    flicks: [1, 'You struggle with flick shots', 'Flicks go wrong at both ends, too far or too short, so this moves you towards the middle for your game.'],
  },
  style: {
    aggressive: [0.92, 'You play aggressive', 'Close fights move across your screen quickly, so you need a bit more speed.'],
    defensive: [1.06, 'You play defensive', 'You hold angles and make small corrections, where slower is easier.'],
    balanced: [1, 'You play balanced', 'No push either way.'],
    sniper: [1.14, 'You play for precision', 'Far targets are small, and slower makes it easier to stop right on them.'],
    entry: [0.9, 'You go in first', 'You check several corners in a second, so turning has to be quick.'],
  },
  feel: {
    smooth: [1.07, 'You like it smooth and controlled', 'Slower gives you longer, calmer mouse movements.'],
    fast: [0.86, 'You like it fast and responsive', 'Faster, so the crosshair goes as soon as you move.'],
    precise: [1.13, 'You like it precise and stable', 'Slower, so the crosshair stays where you put it.'],
    mix: [1, 'You like a mix of everything', 'No push either way.'],
  },
  // The quick ones at the end. They describe what really happens in a fight, so they say more than a preference does.
  flick: {
    past: [1.12, 'Your flicks go past the enemy', 'You turn further than you mean to, so slower brings you back onto them.'],
    short: [0.9, 'Your flicks stop short', 'You don’t reach the enemy in one go, so faster gets you there.'],
    good: [1, 'Your flicks land', ''], unsure: [1, '', ''],
  },
  follow: {
    behind: [0.92, 'You fall behind moving enemies', 'Faster helps you keep up with them.'],
    ahead: [1.08, 'You run ahead of moving enemies', 'Slower keeps you from overtaking them.'],
    good: [1, 'You stay on moving enemies', ''], unsure: [1, '', ''],
  },
  guns: {
    close: [0.94, 'You use close range guns', 'Enemies up close cross your screen quickly, so a bit faster helps.'],
    rifle: [1, 'You use rifles', ''],
    far: [1.07, 'You use snipers', 'Far targets are small, so a bit slower helps.'],
    all: [1, 'You use everything', ''],
  },
  hand: {
    wrist: [0.92, 'You aim with your wrist', 'A wrist can’t go far, so it needs a bit more speed.'],
    arm: [1.09, 'You aim with your whole arm', 'An arm has lots of room, so you can go slower and more exact.'],
    both: [1, 'You aim with wrist and arm', ''],
  },
  edge: {
    often: [0.88, 'You run out of mouse pad', 'Faster means shorter swipes, so you stay on the pad.'],
    some: [0.96, 'You sometimes run out of mouse pad', 'A touch faster keeps you on the pad.'],
    never: [1, 'You never run out of mouse pad', ''],
  },
};
// Answers often say the same thing twice, so together they never pull further than about half again.
const PULLS = 0.45;
// The same, where a thumbstick needs other words.
const THUMB = {
  shaky: 'A slower setting makes the small shakes of your thumb smaller on screen.', turn: 'A faster setting gets you round to someone behind you sooner.',
  inconsistent: 'A little slower forgives small differences in how far you push the stick.', smooth: 'Slower gives your thumb more room to make small corrections.', fast: 'Faster, so the crosshair goes as soon as you push the stick.',
};
// How long they've had their setting: a new one is easy to leave, an old one isn't.
const SINCE = { days: 1.2, months: 1, years: 0.85 };
// How far to go from what they play on now. New players have little habit to lose, professionals have a lot.
const STEP = { beginner: 0.8, intermediate: 0.65, advanced: 0.45, pro: 0.3 };
const HABIT = {
  beginner: 'You’re still building habits, so it’s fine to go most of the way at once.',
  intermediate: 'You have some habits already, so this goes about two thirds of the way.',
  advanced: 'Your hand knows your old setting, so this goes about halfway.',
  pro: 'Big changes would cost you, so this is only a small step.',
};

const way = (f) => (f > 1.015 ? 'Slower' : f < 0.985 ? 'Faster' : 'No change');

const digits = (v) => (String(v).split('.')[1] ?? '').length;
// How finely to write a number whose slider nobody has described: as fine as what they typed, and at least about 5%.
const fine = (v) => Math.max(digits(v), v >= 10 ? 0 : v >= 1 ? 1 : v >= 0.1 ? 2 : 3);

/**
 * What they play on now: { now, guess, g }. now is the full turn in cm, or null. guess is true when it rests on a scale nobody has
 * confirmed. g is the game with its scale set to this player's own numbers, so whatever the game multiplies by is already in it.
 */
function today(a) {
  const g = gameOn(a.device, pickOf(a)), exact = a.current === 'exact', turn = a.turn === 'cm' ? a.cm : LENGTHS[a.turn];
  if (g.pad) return { g, exact, now: exact ? toCm(g, a.dpi, a.sens) : ROUGH[a.current] ? g.mid * ROUGH[a.current] : null };
  if (!exact) return { g, exact: false, now: turn ?? (ROUGH[a.current] ? g.mid * ROUGH[a.current] : null) };
  const second = g.own && a.own > 0, sure = !g.open && !(second && !g.own.one);
  let est = g.yaw ? toCm(g, a.dpi, a.sens) / (second && g.own.one ? a.own / g.own.one : 1) : g.mid;
  if (!sure && (est < 12 || est > 120)) est = g.mid;
  // Their own slide counts when the scale is unknown, or when the two are clearly apart. It comes from feel, so otherwise the numbers win.
  const now = turn && (!sure || Math.max(turn / est, est / turn) > (a.turn === 'cm' ? 1.3 : 1.6)) ? turn : est;
  const fixed = g.curve ? g : { ...g, yaw: TURN / (a.dpi * now * a.sens), dp: g.open ? fine(a.sens) : g.dp };
  return { g: fixed, exact: sure && now === est, guess: !sure && !turn, now };
}
/** The setting that changes when they'd rather leave the Roblox sensitivity alone: the game's own one. */
const inside = (g, a, now) => ({ ...g, yaw: TURN / (a.dpi * now * a.own), dp: g.own.unit ? g.own.dp : fine(a.own), unit: g.own.unit, set: [g.own.name], inside: true });

/** The aiming settings: [{ name, old, value, moved, fit }], value null where nobody knows a normal number. fit(dpi) writes one that
 * stands on its own, which has to follow the mouse's DPI. */
function aiming(g, a, now, cm) {
  return (g.aim ?? []).map((q) => {
    const old = a.aim?.[q.id] > 0 ? a.aim[q.id] : null, from = old ?? q.normal, text = (v) => `${v.toFixed(old ? Math.max(digits(old), q.dp && !q.unit ? fine(old) : q.dp) : q.dp)}${q.unit ?? ''}`;
    if (!from && !q.same) return { name: q.name, old: null, value: null };
    let k = 1;
    if (a.when === 'ads') k = ['flicks', 'tracking'].includes(a.problem) ? (q.normal ? (q.normal / from) ** 0.4 : 1) : 1 / (PULL.problem[a.problem]?.[0] ?? 1);
    // One of its own has to follow the main setting. One that is a share does so by itself, unless aiming was fine as it was.
    if (!from) return { name: q.name, moved: k !== 1, old: null, value: null, fit: (dpi) => written(g, dpi, cm / k) };
    if (q.alone && a.when !== 'hip' && now) k *= now / cm;
    if (!q.alone && a.when === 'hip' && now && q.normal) k = Math.max(1, Math.min(q.normal / from, cm / now));
    const put = (f) => text(g.curve ? Math.max(1, from + 50 * Math.log10(f)) : from * f);
    return { name: q.name, moved: k !== 1, old: old && `${old}${q.unit ?? ''}`, value: put(k), fit: q.alone ? (dpi) => put(a.dpi ? (k * a.dpi) / dpi : k) : null };
  });
}

/**
 * answers: { device, game, sub, current: 'vlow' | 'low' | 'medium' | 'high' | 'unknown' | 'exact', problem, style, feel, room, level }.
 * With 'exact' also dpi, sens, own and aim: { ads, scope }. turn: one of LENGTHS, or 'cm' with cm from the mouse itself. when: 'hip' | 'ads' | 'both'.
 * others: 'yes' keeps the Roblox sensitivity. drift takes the place of room for a controller.
 * The quick ones: flick, follow, guns, hand, edge and since.
 * saw: { part: what a clip of theirs showed }, for the answers that came from a clip.
 * Unanswered questions are left out, so it can be called after every step.
 * Returns { cm, now, exact, guess, reasons: [{ way, title, text }], g, aims, both, stuck }: g is the game to write the number in.
 */
export function match(a) {
  const { g, now, exact, guess } = today(a);
  const reasons = [g.pad ? { way: 'Middle', title: `It’s for ${g.id === 'other' ? 'controller' : `${g.name} on controller`}`, text: g.def ? 'Guides don’t agree on a number here, so this starts from the game’s own default.' : 'Starts from the middle of what player guides suggest.' } : { way: g.mid >= 38 ? 'Slower' : g.mid <= 32 ? 'Faster' : 'Middle', title: /other/.test(g.id) ? 'Your game' : `It’s for ${g.name}`, text: g.why }];
  // When it only goes wrong down the sights, the aiming setting is what has to change.
  const sights = a.when === 'ads' && !!g.aim?.some((q) => q.normal || q.same || a.aim?.[q.id] > 0);
  let pull = 0;
  for (const part of Object.keys(PULL)) {
    const p = PULL[part][a[part]];
    if (!p) continue;
    if (part === 'problem' && sights) { reasons.push({ way: p[0] === 1 ? 'To the middle' : way(p[0]), title: p[1], text: 'It happens when you aim down sights, so your aiming setting changes for this and not your main one.' }); continue; }
    // Seen in a clip counts for more than what they think happens.
    const saw = a.saw?.[part];
    pull += Math.log(p[0]) * (saw ? 1.3 : 1);
    // Once it's known which way it goes wrong, that says it better.
    if (part === 'problem' && ((a.problem === 'flicks' && PULL.flick[a.flick]?.[2]) || (a.problem === 'tracking' && PULL.follow[a.follow]?.[2]))) continue;
    if (p[2] && p[2] !== 'No push either way.') reasons.push({ way: way(p[0]), title: (part === 'guns' && saw && { close: 'You fight up close', far: 'You fight far away' }[a.guns]) || p[1], text: `${saw ? `${saw} ` : ''}${(g.pad && THUMB[a[part]]) || p[2]}` });
  }
  let want = g.mid * Math.exp(PULLS * Math.tanh(pull / PULLS));
  // Turning right round should never need more than two swipes across the mat.
  const most = g.pad ? 1.7 : a.room ? ROOM[a.room] * 2 : 90, least = g.pad ? 0.6 : 16, tight = !g.pad && want > most;
  want = Math.max(least, Math.min(want, most));

  let cm = want;
  if (now !== null) {
    let step = (STEP[a.level] ?? 0.65) * (SINCE[a.since] ?? 1);
    if (a.problem === 'flicks') step = Math.min(0.9, step + 0.15);
    cm = now ** (1 - step) * want ** step;
    // Whatever the other answers say, the thing they want fixed has to get better and not worse.
    if (a.problem === 'shaky' && !sights) cm = Math.max(cm, now * 1.08);
    if (a.problem === 'turn' && !sights) cm = Math.min(cm, now * 0.92);
    const off = sights ? null : a.problem === 'flicks' ? a.flick : a.problem === 'tracking' ? a.follow : null;
    if (off === 'past' || off === 'ahead') cm = Math.max(cm, now * 1.05);
    if (off === 'short' || off === 'behind') cm = Math.min(cm, now * 0.95);
    cm = Math.max(least * 0.75, Math.min(cm, Math.max(most, least)));
    if (a.level) reasons.push({ way: way(cm / now), title: 'What you play on now', text: a.since === 'days' ? 'You only just started using it, so it’s easy to change.' : a.since === 'years' ? 'You’ve had it for a long time, so this doesn’t go too far from it.' : HABIT[a.level] });
  }
  if (g.pad && (a.drift === 'little' || a.drift === 'lots')) reasons.push({ way: 'Bigger deadzone', title: 'Your stick drifts', text: 'A bigger deadzone ignores the small movement your stick makes by itself.' });
  if (tight || (!g.pad && now !== null && cm >= most - 0.01)) reasons.push({ way: 'Faster', title: 'You have little room', text: `Any slower and you would run out of mat before you had turned round.` });

  // Either of two settings can make the change. The one inside the game only when it can be set close enough.
  const both = !g.pad && a.current === 'exact' && !!g.own && a.own > 0, alt = both ? inside(g, a, now) : null;
  const v = both ? toSens(alt, a.dpi, cm) : 0, fits = both && Math.abs(+v.toFixed(alt.dp) / v - 1) < 0.06 && !(g.own.max && v > Math.max(g.own.max, a.own));
  return { cm, now, exact, guess: !!guess, reasons, g: fits && a.others === 'yes' ? alt : g, both: fits, stuck: both && !fits && a.others === 'yes', aims: g.pad ? [] : aiming(g, a, now, cm) };
}
/** Everything to type in with a mouse: [{ name, old, value, extra }]. old is null when they didn't say, value null where the game's default is the best start.
 * maybe marks one that not every game has.
 * extra marks what comes on top of the DPI and the main sensitivity: the settings inside a Roblox game, and the ones for aiming. */
export function mouseSettings(m, a, dpi) {
  const { g, cm } = m, had = a.current === 'exact', put = written(g, dpi, cm), base = sensGame(pickOf(a)), say = (v, q) => `${v}${q?.unit ?? ''}`;
  const rows = [{ name: 'Mouse DPI', old: had ? `${a.dpi}` : null, value: `${dpi}` }];
  for (const name of g.inside ? base.set : g.set) rows.push({ name, old: had ? say(a.sens, base) : null, value: g.inside ? `${a.sens}` : put });
  if (base.own && a.own > 0 && had) rows.push({ extra: true, name: base.own.name, old: say(a.own, base.own), value: g.inside ? put : say(a.own, base.own) });
  else if (base.own && !had) { if (base.own.one) rows.push({ extra: true, name: base.own.name, old: null, value: say(base.own.one, base.own) }); else rows.push({ extra: true, name: base.own.name, old: null, value: null, maybe: !!base.own.maybe }); }
  else if (base.own) rows.push({ extra: true, name: base.own.name, old: null, value: null, maybe: true });
  return [...rows, ...m.aims.map((q) => ({ ...q, value: q.fit?.(dpi) ?? q.value, extra: true, maybe: !q.value && !q.fit && (!!base.own?.maybe || base.id === 'other') }))];
}

const TYPES = {
  vlow: ['Rock Steady', 'Much slower than normal for GAME. Your aim stays very calm, but turning round takes longer.'],
  low: ['Sharpshooter', 'A bit slower than normal for GAME. Made for careful, exact shots.'],
  medium: ['All-Rounder', 'Right around normal for GAME. Steady enough to stay on someone, quick enough to turn round.'],
  high: ['Quick Draw', 'A bit faster than normal for GAME. Quick turns for close fights.'],
  vhigh: ['Lightning', 'Much faster than normal for GAME. You spin round in a flash, but stopping on a small target takes practice.'],
};
/** A name and a plain description for this full turn in this game. */
export const typeOf = (g, cm) => { const [name, text] = TYPES[bandOf(g, cm).id]; return { name, text: text.replace('GAME', g.id === 'other' ? 'a shooter' : g.id === 'roblox-other' ? 'Roblox' : g.name) }; };
