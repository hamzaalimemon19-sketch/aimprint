// Turns small pictures of the screen into numbers and kill-feed rows. Shared by the worker and the page.
import { readNumbers, NUM_W, NUM_H, FINE } from './numbers.js';
import { hudNumbers, readCounter, ownRows, bannerName, HUD_H, HUD_PX, AMMO_W, AMMO_H, FEED_W, FEED_H, BANNER_W, BANNER_H } from './hud.js';
import { twinBars } from './known.js';
import { abilityBars, threeInARow, SLOTS_W, SLOTS_H, MATS_W, MATS_H } from './moves.js';

export function makeReader() {
  const boards = {};
  const data = (pic, w, h) => {
    const key = `${w}x${h}`;
    const g = boards[key] ??= (typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })).getContext('2d', { willReadFrequently: true });
    g.drawImage(pic, 0, 0);
    pic.close?.();
    return g.getImageData(0, 0, w, h).data;
  };
  return ({ kind, pic, size, fixed, colour, w }) => {
    if (kind === 'numbers') return readNumbers(data(pic, NUM_W, NUM_H));
    if (kind === 'fine') { const W = Math.round(NUM_W * FINE), H = Math.round(NUM_H * FINE); return readNumbers(data(pic, W, H), W, H, 16); }
    if (kind === 'strip') {
      const px = data(pic, w, HUD_H);
      return { bars: twinBars(px, w, HUD_H), nums: hudNumbers(px, w, HUD_H).map((n) => ({ x: n.x / HUD_PX, y: n.y / HUD_PX, w: n.w / HUD_PX, h: n.h / HUD_PX, v: n.v, s: n.s })) };
    }
    if (kind === 'slots') return abilityBars(data(pic, SLOTS_W, SLOTS_H));
    if (kind === 'mats') return threeInARow(hudNumbers(data(pic, MATS_W, MATS_H), MATS_W, MATS_H));
    if (kind === 'banner') return bannerName(data(pic, BANNER_W, BANNER_H));
    if (kind === 'ammo') return readCounter(data(pic, AMMO_W, AMMO_H), size, AMMO_W, AMMO_H, fixed);
    return ownRows(data(pic, FEED_W, FEED_H), colour);
  };
}
