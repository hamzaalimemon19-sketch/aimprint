// The other settings in each game that change how aiming feels, on top of the sensitivity. From player guides and the games' own help pages.

const ACCEL = ['Mouse acceleration', 'Off', 'The same slide always turns you the same amount.'], SMOOTH = ['Mouse smoothing', 'Off', 'Your crosshair moves the moment your hand does.'], RAW = ['Raw input', 'On', 'The game listens to your mouse and not to Windows.'];
const fov = (value, why = 'You see more of what’s around you.') => ['Field of view', value, why];
const DOT = ['Crosshair', 'Small', 'Keep it still, and pick a colour that isn’t on the map, so you never lose it.'];

/** Where the menu is, and what to set: [name, value, why]. */
const MOUSE = {
  fortnite: ['Settings, Mouse and Keyboard', [['Building sensitivity', '100%', 'Building turns like the rest of the game.'], ['Editing sensitivity', '100%', 'Edits turn like the rest of the game.']]],
  cod: ['Settings, Keyboard & Mouse', [['ADS sensitivity type', 'Relative', 'Every zoom feels alike.'], ['Monitor distance coefficient', '1.33', 'Matches your aim between hip fire and zoom.'], ['Sensitivity transition timing', 'Gradual', 'The change is smooth while you zoom in.'], ['Mouse acceleration', '0.00', ACCEL[2]], ['Mouse filtering', '0.00', SMOOTH[2]], SMOOTH, ['ADS field of view', 'Affected', 'Guns kick less on your screen while you aim.']]],
  cs2: ['Settings, Game, then Crosshair', [['Crosshair style', 'Classic static', 'It stays the same size, so it never covers the enemy.'], ['Follow recoil', 'Off', 'Your crosshair stays where you point.']]],
  valorant: ['Settings, General and Crosshair', [['Raw input buffer', 'On', 'Reads fast mice better.'], ['Invert mouse', 'Off', 'Up stays up.'], ['Crosshair, movement error', 'Off', 'Your crosshair stays still when you run.'], ['Crosshair, firing error', 'Off', 'Your crosshair stays still when you shoot.']]],
  apex: ['Settings, Mouse/Keyboard', [ACCEL, ['Per optic ADS sensitivity', 'Off', 'One number for every sight, like most professionals.'], fov('105 to 110', 'Professionals sit around 107.')]],
  'marvel-rivals': ['Settings, Keyboard, Combat', [ACCEL, SMOOTH]],
  overwatch: ['Options, Controls and Video', [['High precision mouse input', 'On', 'Your shot goes exactly where the mouse was.'], fov('103', 'Nearly every professional plays on this.')]],
  r6: ['Options, Controls and Display', [['ADS sensitivity for each zoom', 'All the same', 'Every sight is then easy to learn.'], RAW, fov('90', 'The highest it goes, and what most professionals use.')]],
  pubg: ['Settings, Control and Gameplay', [['Vertical sensitivity multiplier', '1.00', 'Up and down feel like left and right.'], ['Universal sensitivity for all scopes', 'On', 'One number for every scope.'], fov('103', 'The usual pick for first person.')]],
  'the-finals': ['Settings, Mouse & Keyboard', [['Focal length sensitivity scaling', 'On', 'Your aim feels the same when you zoom.'], ['Invert vertical look', 'Off', 'Up stays up.']]],
  tarkov: ['Settings, Controls', [['Scope zoom adjustment sensitivity', '1.0', 'Keeps scopes you can zoom easy to control.']]],
  battlefield: ['Settings, Mouse & Keyboard', [['Zoom transition sensitivity smoothing', 'Off', 'Do this one first. You may only see it with uniform infantry aiming off.'], ['Uniform infantry aiming', 'On', 'Every zoom feels alike.'], ['Zoom sensitivity coefficient', '0', 'The game starts on 178, which speeds you up when you aim.'], ACCEL]],
  halo: ['Settings, Keyboard/Mouse and Video', [['Horizontal and vertical scale', '1.0', 'Then only your sensitivity decides how fast you turn.'], ACCEL, fov('100', 'What the makers of the game recommend.')]],
  'destiny-2': ['Settings, Controls and Video', [['Aim smoothing', 'Off', SMOOTH[2]], fov('105', 'The highest it goes.')]],
  tf2: ['Options, Mouse', [['Raw mouse input', 'On', RAW[2]], ACCEL, fov('90', 'The highest it goes.')]],
  krunker: ['Settings', [fov('High', 'It’s easier to spot people coming from the side.'), DOT]],
  other: ['the mouse, video and crosshair menus', [ACCEL, SMOOTH, RAW, fov('High'), DOT]],
};
const ROBLOX = [fov('High', 'You see more enemies. Go back down if it makes you dizzy.'), DOT];
const PAD = [['Aim assist', 'On', 'It’s made for sticks, so everyone uses it.'], ['Vibration', 'Off', 'It shakes your thumbs while you shoot.']];

/** { where, rows, maybe }. maybe: not every game like this has all of them. */
export function extras(g) {
  const blox = g.roblox || g.id === 'roblox';
  if (g.pad) return { where: null, rows: blox ? [...PAD.slice(1), ...ROBLOX] : PAD, maybe: !!blox };
  const [where, rows] = g.roblox ? [null, ROBLOX] : MOUSE[g.id];
  return { where, rows, maybe: !!g.roblox || g.id === 'other' };
}
