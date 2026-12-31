// Works out a mouse sensitivity from a few answers. Pure functions.
// Everything is kept as the centimetres of mouse movement for one full turn (cm/360), because that is the one
// number that means the same thing in every game. Each game then turns it into its own setting.

/**
 * yaw: degrees turned by one count of the mouse at a setting of 1. mid: a normal full turn for the game, in cm.
 * pros: where the middle half of listed professionals play (ProSettings.net lists, medians 30, 52, 60 and 37 cm).
 */
export const SENS = [
  { id: 'fortnite', name: 'Fortnite', yaw: 0.005555, dp: 1, unit: '%', mid: 30, pros: [26, 34] },
  { id: 'cod', name: 'Call of Duty', yaw: 0.0066, dp: 2, mid: 30 },
  { id: 'cs2', name: 'Counter-Strike 2', yaw: 0.022, dp: 2, mid: 48, pros: [42, 55] },
  { id: 'valorant', name: 'Valorant', yaw: 0.07, dp: 3, mid: 52, pros: [47, 73] },
  { id: 'apex', name: 'Apex Legends', yaw: 0.022, dp: 1, mid: 36, pros: [35, 43] },
  { id: 'marvel-rivals', name: 'Marvel Rivals', yaw: 0.0175, dp: 2, mid: 32 },
  { id: 'overwatch', name: 'Overwatch 2', yaw: 0.0066, dp: 2, mid: 30 },
  { id: 'r6', name: 'Rainbow Six Siege', yaw: 0.00572958, dp: 0, mid: 38 },
  { id: 'other', name: 'Roblox or another game', yaw: null, mid: 36 },
];
export const sensGame = (id) => SENS.find((g) => g.id === id) ?? SENS.at(-1);

const TURN = 360 * 2.54; // degrees in a turn, centimetres in an inch
export const toCm = (g, dpi, sens) => TURN / (dpi * sens * g.yaw);
export const toSens = (g, dpi, cm) => TURN / (dpi * cm * g.yaw);
/** The number to type in, as the game writes it: "6.4%". */
export const written = (g, dpi, cm) => (g.yaw ? `${toSens(g, dpi, cm).toFixed(g.dp)}${g.unit ?? ''}` : `${Math.round(cm)} cm`);

/** The rough answers, as cm for a full turn: [from, to, what we take it as]. */
export const ROUGH = { vlow: [60, 999, 70], low: [42, 60, 50], medium: [28, 42, 34], high: [0, 28, 22] };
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
};
// How far to go from what they play on now. New players have little habit to lose, professionals have a lot.
const STEP = { beginner: 0.8, intermediate: 0.65, advanced: 0.45, pro: 0.3 };
const HABIT = {
  beginner: 'You’re still building habits, so it’s fine to go most of the way at once.',
  intermediate: 'You have some habits already, so this goes about two thirds of the way.',
  advanced: 'Your hand knows your old setting, so this goes about halfway.',
  pro: 'Big changes would cost you, so this is only a small step.',
};

const way = (f) => (f > 1.015 ? 'Slower' : f < 0.985 ? 'Faster' : 'No change');

/**
 * answers: { game, current: 'vlow' | 'low' | 'medium' | 'high' | 'unknown' | 'exact', dpi, sens, problem, style, feel, room, level }
 * Unanswered questions are left out, so it can be called after every step. Returns { cm, now, exact, reasons: [{ way, title, text }] }.
 */
export function match(a) {
  const g = sensGame(a.game), exact = a.current === 'exact' && !!g.yaw;
  const now = exact ? toCm(g, a.dpi, a.sens) : ROUGH[a.current]?.[2] ?? null;
  const reasons = [];
  let want = g.mid;
  for (const part of ['problem', 'style', 'feel']) {
    const p = PULL[part][a[part]];
    if (!p) continue;
    want *= p[0];
    reasons.push({ way: way(p[0]), title: p[1], text: p[2] });
  }
  // Turning right round should never need more than two swipes across the mat.
  const most = a.room ? ROOM[a.room] * 2 : 90, tight = want > most;
  want = Math.max(16, Math.min(want, most));

  let cm = want;
  if (now !== null) {
    let step = STEP[a.level] ?? 0.65;
    if (a.problem === 'flicks') step = Math.min(0.9, step + 0.15);
    cm = now ** (1 - step) * want ** step;
    // Whatever the other answers say, the thing they want fixed has to get better and not worse.
    if (a.problem === 'shaky') cm = Math.max(cm, now * 1.08);
    if (a.problem === 'turn') cm = Math.min(cm, now * 0.92);
    cm = Math.max(12, Math.min(cm, Math.max(most, 16)));
    if (a.level) reasons.push({ way: way(cm / now), title: 'What you play on now', text: HABIT[a.level] });
  }
  if (tight || (now !== null && cm >= most - 0.01)) reasons.push({ way: 'Faster', title: 'You have little room', text: `Any slower and you would run out of mat before you had turned round.` });
  return { cm, now, exact, reasons };
}

const TYPES = [
  [58, 'Rock Steady', 'Very calm aim that rarely slips off. You turn with your whole arm, so keep your mat clear.'],
  [44, 'Sharpshooter', 'Made for careful, exact shots. Aim with your arm and leave the last bit to your wrist.'],
  [33, 'All-Rounder', 'Slow enough to stay on someone, quick enough to turn round. Arm and wrist share the work.'],
  [24, 'Quick Draw', 'Fast turns for close fights. Your wrist does most of the work, so keep a loose grip.'],
  [0, 'Lightning', 'You can spin round in one short swipe. Stopping on a small target takes the most practice here.'],
];
/** A name and a plain description for a full turn of this many cm. */
export const typeOf = (cm) => { const [, name, text] = TYPES.find(([from]) => cm >= from); return { name, text }; };
