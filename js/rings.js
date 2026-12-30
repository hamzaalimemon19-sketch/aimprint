// The background: target rings that ripple like a fingerprint.
export function startRings(canvas) {
  const g = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let w = 0, h = 0, mx = 0, my = 0, tx = 0, ty = 0, last = 0, paused = false, raf = 0;
  const size = () => {
    const d = Math.min(1.5, devicePixelRatio || 1);
    w = innerWidth; h = innerHeight;
    canvas.width = w * d; canvas.height = h * d;
    g.setTransform(d, 0, 0, d, 0, 0);
    draw(last);
  };
  function draw(t) {
    const cx = w * 0.72 + mx * 26, cy = h * 0.34 + my * 20, R = Math.hypot(w, h);
    const bg = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.85);
    bg.addColorStop(0, '#ff6a3a'); bg.addColorStop(0.35, '#ee3f1f'); bg.addColorStop(1, '#c92a10');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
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
      g.strokeStyle = bold ? '#180d0b42' : '#7d140338';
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
  addEventListener('resize', size);
  addEventListener('pointermove', (e) => { tx = e.clientX / w - 0.5; ty = e.clientY / h - 0.5; }, { passive: true });
  document.addEventListener('visibilitychange', wake);
  size(); wake();
  // The clip check needs the processor to itself.
  return { pause() { paused = true; }, resume() { paused = false; wake(); } };
}
