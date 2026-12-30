// The background: target rings that ripple like a fingerprint.
export function startRings(canvas) {
  const g = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let w = 0, h = 0, mx = 0, my = 0, tx = 0, ty = 0, last = 0, paused = false, raf = 0;
  // Wide screens split left and right. Phones split top and bottom behind the clip checker,
  // so words never sit across the join.
  const hero = document.querySelector('.hero');
  let tall = false;
  const size = () => {
    const d = Math.min(1.5, devicePixelRatio || 1);
    tall = innerWidth <= 860;
    w = document.documentElement.clientWidth;
    h = tall ? hero.offsetTop + hero.offsetHeight : innerHeight;
    canvas.style.height = `${h}px`;
    canvas.width = w * d; canvas.height = h * d;
    g.setTransform(d, 0, 0, d, 0, 0);
    draw(last);
  };
  function draw(t) {
    for (const dark of [false, true]) {
      g.save();
      g.beginPath();
      const x = dark && !tall ? w / 2 : 0, y = dark && tall ? h / 2 : 0;
      g.rect(x, y, w, h);
      g.clip();
      g.fillStyle = dark ? '#0b0b0b' : '#ffffff';
      g.fillRect(0, 0, w, h);
      print(t, dark);
      g.restore();
    }
  }
  function print(t, dark) {
    const cx = w * 0.5 + mx * 26, cy = h * 0.42 + my * 20, R = Math.hypot(w, h);
    const gap = Math.max(17, Math.min(26, w / 46)), n = Math.ceil((R * 0.95) / gap);
    for (let i = 1; i < n; i++) {
      const base = i * gap, wob = Math.min(1, i / 8), bold = i % 6 === 0;
      g.beginPath();
      const steps = Math.min(150, 36 + i * 5);
      for (let k = 0; k <= steps; k++) {
        const a = (k / steps) * Math.PI * 2;
        const r = base + wob * (Math.sin(a * 3 + i * 0.16 + t * 0.22) * gap * 0.9 + Math.sin(a * 5 - i * 0.23 - t * 0.17) * gap * 0.55 + Math.sin(a * 2 - i * 0.06) * gap * 0.8);
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.94;
        k ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      // Gaps in the ridges make it read as a print, not a dartboard.
      g.setLineDash(i % 3 ? [base * 1.7, 14, base * 0.8, 20] : []);
      g.lineDashOffset = i * 71;
      g.lineCap = 'round';
      g.strokeStyle = dark ? (bold ? '#ffffff52' : '#ffffff2b') : (bold ? '#0b0b0b47' : '#0b0b0b24');
      g.lineWidth = bold ? 4 : 2.6;
      g.stroke();
    }
    g.setLineDash([]);
  }
  const loop = (ms) => {
    raf = 0;
    if (paused || document.hidden || still.matches) return;
    const t = ms / 1000;
    if (t - last > 1 / 32) {
      last = t;
      mx += (tx - mx) * 0.05; my += (ty - my) * 0.05;
      draw(t);
    }
    raf = requestAnimationFrame(loop);
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(loop); };
  new ResizeObserver(size).observe(hero);
  addEventListener('resize', size);
  addEventListener('pointermove', (e) => { tx = e.clientX / w - 0.5; ty = e.clientY / h - 0.5; }, { passive: true });
  document.addEventListener('visibilitychange', wake);
  size(); wake();
  // The clip check needs the processor to itself.
  return { pause() { paused = true; }, resume() { paused = false; wake(); } };
}
