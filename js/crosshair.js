// Picks a crosshair from the player's answers and says how to make it in their game.

export const COLOURS = [['cyan', 'Cyan', '#00ffff', 5], ['green', 'Green', '#00ff00', 1], ['yellow', 'Yellow', '#ffff00', 4], ['pink', 'Pink', '#ff40ff', 6], ['white', 'White', '#ffffff', 0]];
/** Sizes in pixels on a 1080p screen. len 0: no lines. */
const SHAPES = {
  small: { name: 'Small cross', len: 3, thick: 1, gap: 2, dot: 0, why: 'It’s tiny, so it covers less of an enemy who is far away and you see exactly where you’ll hit.' },
  classic: { name: 'Classic cross', len: 4, thick: 2, gap: 3, dot: 0, why: 'It’s easy to find and never in the way, so you can use it for everything and stay used to it.' },
  open: { name: 'Open cross', len: 6, thick: 2, gap: 5, dot: 0, why: 'The middle is open, so you look at the enemy and not at every little shake.' },
  dotted: { name: 'Cross with a dot', len: 5, thick: 2, gap: 5, dot: 2, why: 'The dot shows where you aim, and the lines help you keep a running enemy in the middle.' },
};
function shapeFor(a) {
  if (a.problem === 'shaky') return 'open';
  if (a.problem === 'tracking') return 'dotted';
  if (a.problem === 'flicks' || a.style === 'sniper' || a.guns === 'far') return 'small';
  if (a.guns === 'close' || ['behind', 'ahead'].includes(a.follow)) return 'dotted';
  return a.feel === 'precise' ? 'small' : 'classic';
}

// where: the menu. can: 'all' the whole crosshair, 'colour' only its colour, 'none'. numbers: the game counts in pixels like SHAPES does.
const GAMES = {
  valorant: { can: 'all', numbers: true, where: 'Settings, Crosshair', names: ['Inner line length', 'Inner line thickness', 'Inner line offset', 'Center dot'], more: [['Outlines', 'Off'], ['Outer lines', 'Off'], ['Movement error', 'Off'], ['Firing error', 'Off']] },
  cs2: { can: 'all', numbers: true, where: 'Settings, Crosshair', names: ['Length', 'Thickness', 'Gap', 'Center dot'], more: [['Style', 'Classic static']] },
  overwatch: { can: 'all', numbers: true, where: 'Options, Controls, Reticle', names: ['Crosshair length', 'Thickness', 'Center gap', 'Dot'], more: [['Show accuracy', 'Off']] },
  'marvel-rivals': { can: 'all', where: 'Settings, Keyboard or Controller, Combat' },
  cod: { can: 'all', where: 'the crosshair part of the interface settings' },
  krunker: { can: 'all', where: 'Settings, Crosshair' },
  tf2: { can: 'all', where: 'Options, Multiplayer' },
  'rivals-roblox': { can: 'all', where: 'the crosshair part of the settings inside Rivals', more: [['Bounce and sway', 'Off']] },
  hypershot: { can: 'all', where: 'the bottom of the settings inside Hypershot', more: [['Dynamic', 'Off']] },
  bloxstrike: { can: 'all', where: 'the crosshair settings inside BloxStrike', more: [['Style', 'Classic static'], ['Follow recoil', 'Off']] },
  apex: { can: 'colour', where: 'Settings, Gameplay, Reticle, Customize' },
  pubg: { can: 'colour', where: 'Settings, Gameplay, Crosshair Color' },
  r6: { can: 'colour', where: 'Options, Accessibility, HUD colors', note: 'It colours your sight when you aim.' },
  battlefield: { can: 'colour', where: 'Settings, HUD, Crosshair' },
  fortnite: { can: 'none', note: 'Fortnite picks the crosshair for each gun, so you can’t change its shape. Turn Reticle Damage Feedback on in Settings, Game UI, so it shows you when you hit.' },
  tarkov: { can: 'none', note: 'Tarkov has no crosshair. You aim with the sight on your gun, so pick a red dot with a small dot.' },
  'the-finals': { can: 'none', note: 'The Finals picks the crosshair for each gun. You can only turn its middle dot on or off.' },
};
const WORDS = [(n) => (n < 4 ? 'Short' : n < 6 ? 'Medium' : 'Long'), (n) => (n < 2 ? 'Thinnest' : 'Thin'), (n) => (n < 3 ? 'Small' : n < 5 ? 'Medium' : 'Wide')];

/** { shape, colour, can, where, note, rows, code }. can is 'maybe' where it isn't known what the game offers. */
export function crosshair(g, a) {
  const shape = SHAPES[shapeFor(a)], colour = COLOURS.find((c) => c[0] === a.colour) ?? COLOURS[0], game = GAMES[g.id] ?? { can: 'maybe' }, { can } = game;
  const names = game.names ?? ['Length', 'Thickness', 'Gap', 'Center dot'], show = (i, n) => (game.numbers ? `${n}` : WORDS[i](n));
  const rows = [['Colour', colour[1]], ...(can === 'colour' ? [] : [[names[0], show(0, shape.len)], [names[1], show(1, shape.thick)], [names[2], show(2, shape.gap)], [names[3], shape.dot ? 'On, small' : 'Off'], ...(game.more ?? [])])];
  const code = g.id === 'valorant' && !g.pad ? `0;P;c;${colour[3]};h;0;${shape.dot ? `d;1;z;${shape.dot};` : ''}0t;${shape.thick};0l;${shape.len};0o;${shape.gap};0a;1;0m;0;0f;0;1b;0` : null;
  return { shape, colour, can, where: game.where ?? null, note: game.note ?? null, rows: can === 'none' ? [] : rows, code };
}

/** The crosshair over an enemy, five times its real size, on a bright and a dark wall. */
export function drawCrosshair({ shape: s, colour }) {
  const k = 5, bar = (x, y, w, h) => `<rect x="${x * k}" y="${y * k}" width="${w * k}" height="${h * k}"/>`, t = s.thick, o = s.gap + t / 2;
  return `<svg viewBox="-160 -110 320 220" role="img" aria-label="${s.name}, ${colour[1].toLowerCase()}"><path fill="#cdbf9f" d="M-160-110H0V110H-160z"/><path fill="#3a4148" d="M0-110H160V110H0z"/><path fill="#a99a78" d="M-160 74H0V110H-160z"/><path fill="#282d32" d="M0 74H160V110H0z"/>
    <path fill="#6d5148" d="M-26-6a26 30 0 1 1 52 0a26 30 0 0 1-52 0zM-74 110c0-46 20-66 52-72h44c32 6 52 26 52 72z"/><g fill="${colour[2]}">${s.dot ? bar(-s.dot / 2, -s.dot / 2, s.dot, s.dot) : ''}${bar(-o - s.len, -t / 2, s.len, t)}${bar(o, -t / 2, s.len, t)}${bar(-t / 2, -o - s.len, t, s.len)}${bar(-t / 2, o, t, s.len)}</g></svg>`;
}
