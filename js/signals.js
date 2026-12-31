// Per-frame measurements that need the frame before: aim movement, hitmarkers, ammo changes.
import { MOTION_W, MOTION_H, MARK, toGray, aimMotion, hitmarker, digitMask, maskChange } from './vision.js';
import { parallax } from './moves.js';

export function makeSignals() {
  const board = (w, h) => (typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })).getContext('2d', { willReadFrequently: true });
  const mv = board(MOTION_W, MOTION_H), mk = board(MARK, MARK), am = board(64, 32);
  let prev = null, prevT = -9, mask = null, from = null; // from: the frame the last look at walking started at
  return ({ t, view, mark, ammo }) => {
    mv.drawImage(view, 0, 0);
    const gray = toGray(mv.getImageData(0, 0, MOTION_W, MOTION_H).data);
    let flash = 0;
    for (let y = 34; y < 58; y++) for (let x = 62; x < 104; x++) flash += gray[y * MOTION_W + x];
    const f = { t, dx: 0, dy: 0, ok: false, cut: false, flash: flash / (24 * 42), x: 0 };
    if (t <= prevT) prev = mask = from = null; // a new clip, or the same one again
    if (prev && t - prevT < 0.2) Object.assign(f, aimMotion(prev, gray));
    // Walking shows best over a thirtieth of a second or so.
    if (!f.ok || !from) from = { g: gray, t, x: 0, y: 0 };
    else {
      from.x += f.dx; from.y += f.dy;
      const gap = t - from.t;
      if (gap > 0.03) {
        const slip = parallax(from.g, gray, from.x, from.y);
        f.slip = slip === null ? null : slip / gap; f.turn = Math.hypot(from.x, from.y) / gap;
        from = { g: gray, t, x: 0, y: 0 };
      }
    }
    prev = gray; prevT = t;
    mk.drawImage(mark, 0, 0);
    const m = hitmarker(mk.getImageData(0, 0, MARK, MARK).data);
    f.x = m.v; f.ox = m.ox; f.oy = m.oy;
    if (ammo) {
      am.drawImage(ammo, 0, 0);
      const m = digitMask(am.getImageData(0, 0, 64, 32).data);
      if (m.fill_ > 0.02 && m.fill_ < 0.6) {
        if (mask && maskChange(mask, m) > 0.3) f.ammo = true;
        mask = m;
      } else mask = null; // gun put away or menu open
    }
    view.close?.(); mark.close?.(); ammo?.close?.();
    return f;
  };
}
