// The background: slow, wide ripples like still water, white on one side and near-black on the other.
// Drawn once per window size, never per frame.
export function startRings(canvas) {
  const g = canvas.getContext('2d');
  const hero = document.querySelector('.hero');
  let w = 0, h = 0, tall = false;
  const size = () => {
    const d = Math.min(1.5, devicePixelRatio || 1);
    // Wide screens split left and right. Phones split top and bottom behind the clip checker,
    // so words never sit across the join.
    tall = innerWidth <= 860;
    w = document.documentElement.clientWidth;
    h = tall ? hero.offsetTop + hero.offsetHeight : innerHeight;
    canvas.style.height = `${h}px`;
    canvas.width = w * d; canvas.height = h * d;
    g.setTransform(d, 0, 0, d, 0, 0);
    half(false); half(true);
  };
  function half(dark) {
    const x = dark && !tall ? w / 2 : 0, y = dark && tall ? h / 2 : 0;
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    // A soft light in the far corner of each side keeps the flat colour from feeling harsh.
    const lx = tall ? w * (dark ? 0.9 : 0.1) : dark ? w * 0.96 : w * 0.04, ly = h * (dark ? 0.92 : 0.95);
    const light = g.createRadialGradient(lx, ly, 0, lx, ly, Math.hypot(w, h) * 0.62);
    light.addColorStop(0, dark ? '#26343c' : '#dbe4e8');
    light.addColorStop(1, dark ? '#0d1113' : '#ffffff');
    g.fillStyle = light;
    g.fillRect(0, 0, w, h);
    ripples(lx, ly, dark);
    g.restore();
  }
  function ripples(cx, cy, dark) {
    const reach = Math.hypot(w, h) * 0.66;
    g.lineWidth = 1.5;
    // Rings spread apart as they travel and fade to nothing before they reach the words in the middle.
    for (let i = 1, r = 26; r < reach; i++, r += 26 + i * 5) {
      g.beginPath();
      for (let k = 0; k <= 160; k++) {
        const a = (k / 160) * Math.PI * 2, q = r * (1 + 0.035 * Math.sin(a * 3 + i * 0.35) + 0.018 * Math.sin(a * 5 - i * 0.5));
        g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * q, cy + Math.sin(a) * q * 0.92);
      }
      const fade = (1 - r / reach) ** 1.4;
      g.strokeStyle = dark ? `rgba(200,225,235,${(0.3 * fade).toFixed(3)})` : `rgba(30,60,75,${(0.26 * fade).toFixed(3)})`;
      g.stroke();
    }
  }
  new ResizeObserver(size).observe(hero);
  addEventListener('resize', size);
}
