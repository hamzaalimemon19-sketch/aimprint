// Gives every game real crosshairs: ones professionals use, or the exact numbers player guides agree on. Then picks one from the answers.

export const COLOURS = [['cyan', 'Cyan', '#00ffff', 5], ['green', 'Green', '#00ff00', 1], ['yellow', 'Yellow', '#ffff00', 4], ['pink', 'Pink', '#ff40ff', 6], ['white', 'White', '#ffffff', 0]];

// Sizes in the game's own units, which are pixels almost everywhere. len 0: no lines. edge: black outline.
const DOT_WHY = 'It hides almost nothing, and the shot goes exactly where the dot is.';
// For games with no list of their own: the shapes professionals in Valorant and CS2 use most.
const USUAL = [
  { id: 'short', name: 'Short cross', len: 2, thick: 2, gap: 1, colour: 'cyan', why: 'Two pixels long and two thick. It’s the size most CS2 professionals use, because you still see the whole enemy around it.' },
  { id: 'thin', name: 'Thin cross', len: 4, thick: 1, gap: 2, edge: 1, colour: 'green', why: 'Thin lines with an open middle, so you look at the enemy and not at every little shake.' },
  { id: 'lined', name: 'Cross with a dot', len: 8, thick: 2, gap: 3, dot: 2, colour: 'green', why: 'The dot shows where you aim, and the longer lines help you keep a running enemy in the middle.' },
  { id: 'dot', name: 'Dot', dot: 3, edge: 1, colour: 'cyan', why: DOT_WHY },
];
const USUAL_FIT = { shaky: 'thin', tracking: 'lined', flicks: 'dot', rest: 'short' };

// where: the menu. can: 'all' the whole crosshair, 'colour' only its colour, 'none'. numbers: which of length, thickness and gap are known in
// the game's own numbers. fit: which one suits which problem.
const GAMES = {
  valorant: { can: 'all', numbers: [1, 1, 1], where: 'Settings, Crosshair', names: ['Inner line length', 'Inner line thickness', 'Inner line offset', 'Center dot', 'Outlines'], more: [['Outer lines', 'Off'], ['Movement error', 'Off'], ['Firing error', 'Off']],
    list: [
      { id: 'tenz', name: 'TenZ', pro: true, len: 2, thick: 2, gap: 1, colour: 'cyan', why: 'Tiny and bright, so you see the whole head around it. It’s one of the most copied crosshairs in Valorant.' },
      { id: 'derke', name: 'Derke', pro: true, len: 4, thick: 1, gap: 2, edge: 1, colour: 'white', why: 'Thin lines with an open middle and a black edge, so you look at the head and not at every little shake.' },
      { id: 'aspas', name: 'aspas', pro: true, len: 4, thick: 2, gap: 0, colour: 'white', why: 'The lines meet in the middle, so you flick to exactly one point.' },
      { id: 'forsaken', name: 'f0rsakeN', pro: true, len: 3, thick: 2, gap: 0, colour: 'green', why: 'A small closed plus in bright green. It’s easy to keep on someone who is moving.' },
      { id: 'dot', name: 'Dot', dot: 3, edge: 1, colour: 'cyan', why: DOT_WHY },
    ], fit: { shaky: 'derke', tracking: 'forsaken', flicks: 'aspas', rest: 'tenz' } },
  cs2: { can: 'all', numbers: [1, 1, 1], where: 'Settings, Crosshair', more: [['Style', 'Classic static']],
    list: [
      { id: 'donk', name: 'donk', pro: true, len: 2, thick: 2, gap: 1, colour: 'green', why: 'Two pixels long and two thick, the size most CS2 professionals use. You still see the whole head around it.' },
      { id: 'zywoo', name: 'ZywOo', pro: true, len: 3, thick: 2, gap: 2, colour: 'cyan', why: 'A little longer and more open, so it’s easy to keep a moving enemy in the middle.' },
      { id: 'ropz', name: 'ropz', pro: true, len: 4, thick: 1, gap: 2, colour: 'green', why: 'Thin lines with an open middle, so you look at the head and not at every little shake.' },
      { id: 'dot', name: 'Dot', dot: 2, colour: 'cyan', why: DOT_WHY },
    ], fit: { shaky: 'ropz', tracking: 'zywoo', flicks: 'donk', rest: 'donk' } },
  overwatch: { can: 'all', numbers: [1, 1, 1], where: 'Options, Controls, Reticle', names: ['Crosshair length', 'Thickness', 'Center gap', 'Dot size', 'Outline'], more: [['Show accuracy', 'Off'], ['Opacity', '100%']],
    list: [
      { id: 'hitscan', name: 'Hitscan cross', len: 3, thick: 1, gap: 2, dot: 2, colour: 'green', why: 'Made for heroes like Cassidy and Ashe, where one exact shot counts.' },
      { id: 'wide', name: 'Wide cross', len: 6, thick: 1, gap: 8, colour: 'cyan', why: 'Short, thin lines far from the middle, so nothing covers the enemy while you follow them.' },
      { id: 'big', name: 'Big cross', len: 11, thick: 1, gap: 8, dot: 6, colour: 'green', why: 'Made for heroes who spray or shoot up close, like Tracer and Reaper. You find it fast in a messy fight.' },
      { id: 'dot', name: 'Dot', dot: 4, edge: 1, colour: 'cyan', why: DOT_WHY },
    ], fit: { shaky: 'wide', tracking: 'wide', flicks: 'hitscan', close: 'big', rest: 'dot' } },
  'rivals-roblox': { can: 'all', numbers: [1, 1, 1], where: 'the crosshair part of the settings inside Rivals', names: ['Bars length', 'Bars thickness', 'Bars spacing', 'Dot thickness', 'Outline thickness'], more: [['Static', 'On']],
    list: [
      { id: 'dot', name: 'Dot with an edge', dot: 4, edge: 3, colour: 'green', why: 'The one Rivals guides call the safe pick. The black edge keeps it easy to see on every map.' },
      { id: 'minimal', name: 'Small cross', len: 6, thick: 2, gap: 2, edge: 2, colour: 'green', why: 'Close to the middle but still open, so even a small head isn’t hidden.' },
      { id: 'lined', name: 'Cross with a dot', len: 8, thick: 2, gap: 4, dot: 2, edge: 1, colour: 'green', why: 'The dot shows where you aim, and the lines help you keep a jumping enemy in the middle.' },
      { id: 'bold', name: 'Bold cross', len: 10, thick: 5, gap: 5, colour: 'green', why: 'Thick and bright, so you never lose it when everyone is sliding around you.' },
    ], fit: { shaky: 'minimal', tracking: 'lined', flicks: 'dot', close: 'bold', rest: 'dot' } },
  hypershot: { can: 'all', numbers: [1, 1, 0], where: 'Settings, Edit Crosshair inside Hypershot', names: ['Length', 'Width', 'Gap', 'Center dot', 'Outline'], more: [['Dynamic', 'Off']],
    list: [
      { id: 'lined', name: 'Cross with a dot', len: 8, thick: 2, gap: 2, dot: 2, colour: 'green', why: 'The one Hypershot guides recommend most: bright lines with a dot where you aim.' },
      { id: 'plain', name: 'Plain cross', len: 7, thick: 2, gap: 2, colour: 'white', why: 'The same idea without the dot, so the middle stays open.' },
      { id: 'dot', name: 'Dot', dot: 3, colour: 'cyan', why: DOT_WHY },
    ], fit: { shaky: 'plain', flicks: 'dot', rest: 'lined' } },
  'marvel-rivals': { can: 'all', where: 'Settings, Keyboard or Controller, Combat',
    list: [
      { id: 'dot', name: 'Dot', dot: 3, colour: 'white', code: '3;1;14.0,14.0,14.0,14.0;100.0,100.0,100.0,100.0;50.0,50.0,50.0,50.0;100.0,100.0,100.0,100.0', why: 'A top pick among professionals. It’s exact, which is what heroes like Hela and The Punisher need.' }, ...USUAL.slice(0, 3)],
    fit: { shaky: 'thin', tracking: 'lined', rest: 'dot' } },
  cod: { can: 'all', where: 'the crosshair part of the interface settings', fit: { ...USUAL_FIT, rest: 'lined' } },
  krunker: { can: 'all', where: 'Settings, Crosshair' },
  tf2: { can: 'all', where: 'Options, Multiplayer' },
  bloxstrike: { can: 'all', where: 'the crosshair settings inside BloxStrike', more: [['Style', 'Classic static'], ['Follow recoil', 'Off']] },
  // This game darkens very bright colours, so these are the numbers players type in.
  apex: { can: 'colour', where: 'Settings, Gameplay, Reticle, Customize', colour: 'green', rgb: { green: '50, 205, 50', cyan: '0, 250, 255' } },
  pubg: { can: 'colour', where: 'Settings, Gameplay, Crosshair Color' },
  r6: { can: 'colour', where: 'Options, Accessibility, HUD colors', note: 'It colours your sight when you aim.' },
  battlefield: { can: 'colour', where: 'Settings, HUD, Crosshair' },
  fortnite: { can: 'none', note: 'Fortnite picks the crosshair for each gun, so nobody can change it, not even professionals. What you can do is turn on Reticle Damage Feedback in Settings, Game UI. Then it shows you when you hit.' },
  tarkov: { can: 'none', note: 'Tarkov has no crosshair. You aim with the sight on your gun, so put a red dot with a small dot on it.' },
  'the-finals': { can: 'none', note: 'The Finals picks the crosshair for each gun. You can only turn its middle dot on or off.' },
};
const WORDS = [(n) => (n < 3 ? 'Shortest' : n < 6 ? 'Short' : 'Medium'), (n) => (n < 2 ? 'Thinnest' : 'Thin'), (n) => (n < 2 ? 'Smallest' : n < 4 ? 'Small' : 'Wide')];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// Games that take a whole crosshair as text. No website can reach into a game, so the player pastes it. CS2 renamed these commands in September 2026.
const PASTE = {
  valorant: { code: (s, c) => `0;P;c;${c[3]};${s.edge ? 'o;1' : 'h;0'};${s.dot ? `d;1;z;${s.dot};` : ''}${s.len ? `0t;${s.thick};0l;${s.len};0o;${s.gap};0a;1;0m;0;0f;0` : '0b;0'};1b;0`, steps: ['Open Valorant, then Settings, then Crosshair.', 'Press the import button next to your crosshair’s name.', 'Paste with Ctrl and V, then press Import.'] },
  cs2: { code: (s, c) => { const [r, g, b] = rgb(c[2]); return `cl_crosshairstyle 4; cl_crosshair_length ${s.len}; cl_crosshair_thickness ${s.thick || s.dot}; cl_crosshair_gap ${s.gap}; cl_crosshairdot ${s.dot ? 1 : 0}; cl_crosshair_drawoutline ${s.edge ? 1 : 0}; cl_crosshaircolor 5; cl_crosshaircolor_r ${r}; cl_crosshaircolor_g ${g}; cl_crosshaircolor_b ${b}`; }, steps: ['In CS2, open Settings, then Game, and turn on the developer console.', 'Press the key under Esc to open it.', 'Paste with Ctrl and V, then press Enter. This replaces the crosshair you have now.'] },
  'marvel-rivals': { code: (s) => s.code, steps: ['In Marvel Rivals, open Settings, then Keyboard, then Combat.', 'Next to Reticle Save, press Import Save.', 'Paste with Ctrl and V and confirm. Then pick the colour you like in the same menu.'] },
};

const fitOf = (a, fit) => (a.problem in fit ? fit[a.problem] : a.style === 'sniper' || a.guns === 'far' ? fit.flicks : a.guns === 'close' ? fit.close ?? fit.tracking : ['behind', 'ahead'].includes(a.follow) ? fit.tracking : null) ?? fit.rest;

/**
 * { best, list, shape, colour, can, where, note, rows, code, steps }. best is the id of the recommended one in list.
 * can is 'maybe' where it isn't known what the game offers.
 */
export function crosshair(g, a) {
  const game = GAMES[g.id] ?? { can: 'maybe' }, { can, numbers = [0, 0, 0] } = game, list = (game.list ?? USUAL).map((s) => ({ len: 0, thick: 0, gap: 0, dot: 0, edge: 0, ...s }));
  const best = fitOf(a, game.fit ?? USUAL_FIT), shape = list.find((s) => s.id === a.shape) ?? list.find((s) => s.id === best), want = a.colour ?? game.colour ?? shape.colour, colour = COLOURS.find((c) => c[0] === want) ?? COLOURS[0];
  const names = game.names ?? ['Length', 'Thickness', 'Gap', 'Center dot', 'Outline'], size = (i, n) => [names[i], numbers[i] ? `${n}` : WORDS[i](n)], known = (n) => (!n ? 'Off' : numbers[0] && /thickness|size/i.test(names[3]) ? `${n}` : 'On, small');
  const rows = can === 'none' ? [] : can === 'colour' ? [['Colour', colour[1]], ...(game.rgb ? [['Red, green, blue', game.rgb[colour[0]] ?? rgb(colour[2]).join(', ')]] : [])]
    : [['Colour', colour[1]], ...(shape.len ? [size(0, shape.len), size(1, shape.thick), size(2, shape.gap)] : [['Lines', 'Off']]), [names[3], known(shape.dot)], [names[4], shape.edge ? (/thickness/i.test(names[4]) ? `${shape.edge}` : 'On, black') : 'Off'], ...(game.more ?? [])];
  const paste = g.pad ? null : PASTE[g.id], code = paste?.code(shape, colour) ?? null;
  return { best, list, shape, colour, can, where: game.where ?? null, note: game.note ?? null, rows, code, steps: code && paste.steps };
}

const reach = (s) => (s.len ? s.gap + s.thick / 2 + s.len : s.dot / 2) + s.edge;
const lines = (s, hex, k) => {
  const t = s.thick, o = s.gap + t / 2, bars = [...(s.dot ? [[-s.dot / 2, -s.dot / 2, s.dot, s.dot]] : []), ...(s.len ? [[-o - s.len, -t / 2, s.len, t], [o, -t / 2, s.len, t], [-t / 2, -o - s.len, t, s.len], [-t / 2, o, t, s.len]] : [])];
  // Without a gap the lines still meet in the middle.
  if (s.len && !s.gap && !s.dot) bars.push([-t / 2, -t / 2, t, t]);
  const draw = (e, fill) => `<g fill="${fill}">${bars.map(([x, y, w, h]) => `<rect x="${(x - e) * k}" y="${(y - e) * k}" width="${(w + 2 * e) * k}" height="${(h + 2 * e) * k}"/>`).join('')}</g>`;
  return (s.edge ? draw(s.edge, '#000') : '') + draw(0, hex);
};
/** Just the crosshair, for a button. */
export const smallCrosshair = (s, hex) => { const r = Math.max(9, reach(s) + 3); return `<svg viewBox="${-r} ${-r} ${2 * r} ${2 * r}" shape-rendering="crispEdges" aria-hidden="true">${lines(s, hex, 1)}</svg>`; };
/** The crosshair on an enemy in a real game, drawn bigger than it is. */
export function drawCrosshair({ shape: s, colour }) {
  const k = Math.max(2, Math.min(4, 34 / reach(s)));
  return `<svg viewBox="-210 -145 420 290" shape-rendering="crispEdges" role="img" aria-label="${s.name}, ${colour[1].toLowerCase()}, on an enemy’s head"><image href="demo/aim.webp" x="-210" y="-145" width="420" height="290"/>${lines(s, colour[2], k)}</svg>`;
}
