// marker: the game normally shows a hitmarker, so hits can be read straight off the screen.
// Otherwise a shot counts when the crosshair was on an enemy as it was fired.
// numbers: the game can show damage numbers, so a number popping up after a shot is a hit.
// feed: the colour the game frames your own kills with in the kill feed.
// view: 'third' ignores the player's own character.
export const GAMES = [
  ['fortnite', 'Fortnite', 'Most played', 1, 'third'],
  ['cod', 'Call of Duty', 'Most played', 1, 'first'],
  ['cs2', 'Counter-Strike 2', 'Most played', 0, 'first'],
  ['valorant', 'Valorant', 'Most played', 0, 'first'],
  ['warzone', 'Call of Duty: Warzone', 'Battle royale', 1, 'first'],
  ['apex', 'Apex Legends', 'Battle royale', 1, 'first'],
  ['pubg', 'PUBG', 'Battle royale', 0, 'third'],
  ['free-fire', 'Free Fire', 'Battle royale', 1, 'third'],
  ['r6', 'Rainbow Six Siege', 'Tactical', 0, 'first'],
  ['tarkov', 'Escape from Tarkov', 'Tactical', 0, 'first'],
  ['cod-mobile', 'Call of Duty: Mobile', 'Arena and team', 1, 'first'],
  ['battlefield', 'Battlefield', 'Arena and team', 1, 'first'],
  ['delta-force', 'Delta Force', 'Arena and team', 1, 'first'],
  ['the-finals', 'The Finals', 'Arena and team', 1, 'first'],
  ['halo', 'Halo Infinite', 'Arena and team', 1, 'first'],
  ['titanfall-2', 'Titanfall 2', 'Arena and team', 1, 'first'],
  ['krunker', 'Krunker', 'Arena and team', 1, 'first'],
  ['overwatch', 'Overwatch', 'Hero', 1, 'first'],
  ['marvel-rivals', 'Marvel Rivals', 'Hero', 1, 'third'],
  ['tf2', 'Team Fortress 2', 'Hero', 0, 'first'],
  ['destiny-2', 'Destiny 2', 'Hero', 1, 'first'],
  ['splatoon-3', 'Splatoon 3', 'Hero', 1, 'third'],
  ['rivals-roblox', 'Roblox Rivals', 'Roblox', 1, 'first'],
  ['arsenal', 'Arsenal', 'Roblox', 1, 'first'],
  ['phantom-forces', 'Phantom Forces', 'Roblox', 1, 'first'],
  ['hypershot', 'Hypershot', 'Roblox', 1, 'first'],
  ['frontlines', 'Frontlines', 'Roblox', 1, 'first'],
  ['counter-blox', 'Counter Blox', 'Roblox', 0, 'first'],
  ['aim-trainer', 'Aim trainer', 'Other', 0, 'first'],
  ['other', 'Any other shooter', 'Other', 1, 'first'],
].map(([id, name, group, marker, view]) => ({ id, name, group, marker: !!marker, numbers: !!marker || id === 'tf2', view, feed: { cs2: 'red', valorant: 'yellow' }[id] ?? null }));

export const gameById = (id) => GAMES.find((g) => g.id === id) ?? GAMES[0];

/** The game's own sign that a shot landed, in plain words. */
export const ruleFor = (g) => {
  if (['fortnite', 'apex', 'free-fire', 'destiny-2', 'the-finals', 'rivals-roblox', 'arsenal'].includes(g.id)) return `In ${g.name}, a shot is a hit when a damage number or hitmarker pops up.`;
  if (g.marker) return `${g.id === 'other' ? 'A' : `In ${g.name}, a`} shot is a hit when the hitmarker shows, or a damage number if you have them on.`;
  if (g.id === 'aim-trainer') return 'In aim trainers, a shot is a hit when your crosshair is on the target.';
  return `${g.name} shows no hitmarkers, so a shot is a hit when your crosshair is on an enemy.`;
};
