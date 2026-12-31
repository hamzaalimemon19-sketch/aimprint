// Follows the real mouse, past the edges of the screen, to tell how far it slides on the desk.

/** Whether this device has a mouse that can be followed. */
export const canFollow = () => 'requestPointerLock' in Element.prototype && matchMedia('(any-pointer:fine)').matches;
/** Counts of the mouse to centimetres on the desk. */
export const toDesk = (counts, dpi) => (counts / dpi) * 2.54;

/**
 * Holds the pointer on el until the player lets go with Esc or stop() is called.
 * move(dx) gets the counts sideways, click() every press, end() once it is over.
 * Resolves to { raw, stop }, raw being false when the browser speeds the mouse up or down itself. Rejects when it isn't allowed.
 */
export async function follow(el, { move, click, end }) {
  let asked = false, raw = false;
  const held = () => new Promise((ok, no) => {
    const done = (f, v) => { clearTimeout(late); document.removeEventListener('pointerlockchange', yes); document.removeEventListener('pointerlockerror', bad); f(v); };
    const yes = () => document.pointerLockElement === el && done(ok), bad = () => done(no, new Error('refused')), late = setTimeout(bad, 1500);
    document.addEventListener('pointerlockchange', yes); document.addEventListener('pointerlockerror', bad);
    yes();
  });
  // Newer browsers answer each request with a promise. Their error events come late and could belong to the request before, so those only
  // count in older browsers, which have nothing else.
  const lock = async (options) => { const answer = el.requestPointerLock(options); await (answer?.then ? answer : held()); };
  // Only browsers that know the option read it, and only those leave the mouse's own counts alone.
  try { await lock({ get unadjustedMovement() { asked = true; return true; } }); raw = asked; } catch { await lock(); }
  const onMove = (e) => move(e.movementX), onDown = (e) => { e.preventDefault(); click(); };
  const onChange = () => {
    if (document.pointerLockElement === el) return;
    document.removeEventListener('pointerlockchange', onChange);
    el.removeEventListener('mousemove', onMove); el.removeEventListener('mousedown', onDown);
    end();
  };
  document.addEventListener('pointerlockchange', onChange);
  el.addEventListener('mousemove', onMove); el.addEventListener('mousedown', onDown);
  return { raw, stop: () => document.pointerLockElement === el && document.exitPointerLock() };
}
