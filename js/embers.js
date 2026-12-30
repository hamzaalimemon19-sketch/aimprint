// Red embers drifting up behind the page. Each one is a small ready-made picture, so drawing
// them costs next to nothing.
export function startEmbers(canvas) {
  const g = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const sprite = (soft) => {
    const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), q = c.getContext('2d');
    const r = q.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, a] of soft ? [[0, 0.5], [0.5, 0.26], [1, 0]] : [[0, 1], [0.34, 1], [0.42, 0.42], [1, 0]]) r.addColorStop(at, `rgba(238,63,31,${a})`);
    q.fillStyle = r; q.fillRect(0, 0, 64, 64);
    return c;
  };
  const sharp = sprite(false), blur = sprite(true);
  let d = 1, w = 0, h = 0, list = [], raf = 0, last = 0, paused = false, px = -999, py = -999;
  const make = (anywhere) => {
    const near = Math.random(), soft = near > 0.86;
    return { x: Math.random() * w, y: anywhere ? Math.random() * h : h + 40, size: soft ? 40 + Math.random() * 50 : 8 + near * near * 20, up: 16 + near * 52, sway: 8 + Math.random() * 22, beat: 0.3 + Math.random() * 0.8, at: Math.random() * 9, vx: 0, vy: 0, img: soft ? blur : sharp, glow: soft ? 0.6 : 0.7 + Math.random() * 0.3 };
  };
  const size = () => {
    d = Math.min(1.5, devicePixelRatio || 1);
    w = innerWidth; h = innerHeight;
    canvas.width = w * d; canvas.height = h * d;
    g.setTransform(d, 0, 0, d, 0, 0);
    const n = Math.round(Math.min(130, Math.max(34, (w * h) / 10500)));
    list = Array.from({ length: n }, () => make(true));
    draw(0);
  };
  function draw(dt) {
    g.clearRect(0, 0, w, h);
    list.forEach((p, i) => {
      p.at += dt * p.beat;
      const dx = p.x - px, dy = p.y - py, far = dx * dx + dy * dy;
      if (far < 16000 && far > 1) { const k = (dt * 190) / Math.sqrt(far); p.vx += dx * k * 0.9; p.vy += dy * k * 0.9; }
      p.vx *= 1 - dt * 1.8; p.vy *= 1 - dt * 1.8;
      p.x += (Math.sin(p.at) * p.sway + p.vx) * dt;
      p.y += (p.vy - p.up) * dt;
      if (p.y < -50 || p.x < -60 || p.x > w + 60) list[i] = make(false);
      g.globalAlpha = p.glow * (0.72 + 0.28 * Math.sin(p.at * 3.1));
      // Fast sparks stretch along the way they fly.
      const long = p.img === sharp ? 1 + Math.min(1.6, Math.hypot(p.vx, p.vy - p.up) / 55) : 1;
      g.setTransform(d, 0, 0, d, p.x * d, p.y * d);
      g.rotate(Math.atan2(p.vy - p.up, Math.sin(p.at) * p.sway + p.vx));
      g.drawImage(p.img, (-p.size * long) / 2, -p.size / 2, p.size * long, p.size);
    });
    g.globalAlpha = 1;
    g.setTransform(d, 0, 0, d, 0, 0);
  }
  const loop = (ms) => {
    raf = 0;
    if (paused || document.hidden || still.matches) return;
    draw(Math.min(0.05, (ms - last) / 1000)); last = ms;
    raf = requestAnimationFrame(loop);
  };
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  let was = 0;
  addEventListener('resize', () => { if (innerWidth !== was || innerHeight > h) { was = innerWidth; size(); } });
  addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY; }, { passive: true });
  document.addEventListener('visibilitychange', wake);
  still.addEventListener('change', wake);
  was = innerWidth; size(); wake();
  return { pause() { paused = true; }, resume() { paused = false; wake(); } };
}
