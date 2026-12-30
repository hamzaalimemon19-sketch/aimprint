// Finds enemies and their heads in small pictures cut from the clip. Runs inside a worker, or on
// the page where workers are blocked, so it is a classic script that defines one function.
self.makeEnemyFinder = async (base, ort) => {
  // The model travels as text: some hosts refuse to serve files they do not recognise.
  const r = await fetch(new URL('../models/enemy.txt', base));
  if (!r.ok) throw new Error(`Model did not load (${r.status})`);
  const text = atob((await r.text()).trim());
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i);
  Object.assign(ort.env.wasm, { numThreads: 1, wasmPaths: new URL('../vendor/', base).href });
  const net = await ort.InferenceSession.create(bytes.buffer, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });

  const D = 416, N = D * D, px = new Float32Array(N * 3);
  const g = (typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(D, D) : Object.assign(document.createElement('canvas'), { width: D, height: D })).getContext('2d', { willReadFrequently: true });
  const over = (a, b) => {
    const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    return w <= 0 || h <= 0 ? 0 : (w * h) / ((a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - w * h);
  };

  // One picture, `crop` screen heights wide, centred on the crosshair.
  const look = async (img, crop, third) => {
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, D, D).data;
    for (let i = 0, j = 0; i < N; i++, j += 4) { px[i] = d[j + 2]; px[N + i] = d[j + 1]; px[2 * N + i] = d[j]; }
    const o = (await net.run({ image: new ort.Tensor('float32', px, [1, 3, D, D]) })).boxes.data;
    const found = [[], []]; // bodies, heads
    for (let i = 0; i < o.length; i += 7) {
      if (o[i + 4] < 0.1) continue;
      for (const c of [0, 1]) {
        const s = o[i + 4] * o[i + 5 + c];
        if (s > (c ? 0.12 : 0.14)) found[c].push({ x0: o[i] - o[i + 2] / 2, y0: o[i + 1] - o[i + 3] / 2, x1: o[i] + o[i + 2] / 2, y1: o[i + 1] + o[i + 3] / 2, s });
      }
    }
    const [bodies, heads] = found.map((list, c) => {
      const keep = [];
      for (const b of list.sort((p, q) => q.s - p.s)) if (keep.length < 10 && !keep.some((k) => over(k, b) > (c ? 0.4 : 0.6))) keep.push(b);
      return keep;
    });
    const k = crop / D, mid = crop / 2, out = [];
    let cutOff = false;
    for (const b of bodies) {
      const x0 = Math.max(0, b.x0), y0 = Math.max(0, b.y0), x1 = Math.min(D, b.x1), y1 = Math.min(D, b.y1), w = x1 - x0, h = y1 - y0;
      const e = D * 0.012, L = x0 < e, R = x1 > D - e, T = y0 < e, B = y1 > D - e;
      const head = heads.filter((q) => { const cx = (q.x0 + q.x1) / 2, cy = (q.y0 + q.y1) / 2; return cx > x0 - w * 0.1 && cx < x1 + w * 0.1 && cy > y0 - h * 0.1 && cy < y0 + h * 0.5; }).sort((p, q) => p.y0 - q.y0 + (q.s - p.s) * h * 0.4)[0];
      // The player's own arms and gun reach in from the bottom corners, and have no head.
      if (B && !head && (R || L || h > D * 0.45)) continue;
      if (third && h > D * 0.42 && (L || B)) continue; // the player's own character
      if (w > h * 1.8) continue;
      if (!head && b.s < 0.6 && (h > D * 0.4 || (L || R || T) || w > h * 0.95)) continue; // walls and doorways: big or cut off, and headless
      if (L || R || T || B) cutOff = true;
      const q = { x: ((x0 + x1) / 2) * k - mid, y: ((y0 + y1) / 2) * k - mid, w: w * k, h: h * k, s: b.s };
      if (head) q.head = { x: ((head.x0 + head.x1) / 2) * k - mid, y: ((head.y0 + head.y1) / 2) * k - mid, w: (head.x1 - head.x0) * k, h: (head.y1 - head.y0) * k, s: head.s };
      out.push(q);
    }
    return { out, cutOff };
  };

  let line = Promise.resolve(); // one picture at a time
  return (zoom, zoomCrop, wide, wideCrop, third) => line = line.catch(() => {}).then(async () => {
    const near = await look(zoom, zoomCrop, third);
    const sure = near.out.some((b) => b.s >= 0.3);
    if (wide && (!sure || near.cutOff)) {
      const far = await look(wide, wideCrop, third);
      if (!sure) return near.out.concat(far.out);
      // Someone too big for the close-up: trust the wider picture for their full size.
      return near.out.filter((n) => !far.out.some((f) => f.s >= 0.3 && Math.abs(f.x - n.x) < f.w && Math.abs(f.y - n.y) < f.h)).concat(far.out);
    }
    return near.out;
  });
};
