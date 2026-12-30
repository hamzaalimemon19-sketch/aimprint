// Finds people in small pictures cut from the clip. Runs inside a worker, or on the page
// where workers are blocked, so it is a classic script that defines one function.
/* global exports */
self.makePersonFinder = async (base, vision) => {
  // The model travels as text: some hosts refuse to serve files they do not recognise.
  const r = await fetch(new URL('../models/efficientdet_lite0.txt', base));
  if (!r.ok) throw new Error(`Model did not load (${r.status})`);
  const text = atob((await r.text()).trim());
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i);
  const finder = await vision.ObjectDetector.createFromOptions(
    { wasmLoaderPath: new URL('../vendor/vision_wasm_internal.js', base).href, wasmBinaryPath: new URL('../vendor/vision_wasm_internal.wasm', base).href },
    { baseOptions: { modelAssetBuffer: bytes, delegate: 'CPU' }, runningMode: 'IMAGE', scoreThreshold: 0.14, maxResults: 8, categoryAllowlist: ['person'] },
  );

  // One picture, `crop` screen heights wide, centred on the crosshair.
  const look = (img, crop, third) => {
    const D = img.width, k = crop / D, out = [];
    let cutOff = false;
    for (const f of finder.detect(img).detections) {
      const b = f.boundingBox, x0 = b.originX, y0 = b.originY, x1 = x0 + b.width, y1 = y0 + b.height;
      const e = D * 0.018, L = x0 < e, R = x1 > D - e, T = y0 < e, B = y1 > D - e;
      const x = ((x0 + x1) / 2) * k - crop / 2, y = ((y0 + y1) / 2) * k - crop / 2, w = b.width * k, h = b.height * k;
      // The player's own arms and gun reach in from the bottom corners.
      if (B && (R || L) && (y > 0.02 || b.height > D * 0.6)) continue;
      if (R && y > crop * 0.16) continue;
      if (T && (R || L) && b.height > D * 0.45) continue; // a wall edge
      if (b.width > D * 0.75 || w > h * 1.7) continue;
      if (third && b.height > D * 0.42 && (L || B)) continue; // the player's own character
      if (L || R || T || B) cutOff = true;
      out.push({ x, y, w, h, s: f.categories[0].score });
    }
    return { out, cutOff };
  };

  return (zoom, zoomCrop, wide, wideCrop, third) => {
    const near = look(zoom, zoomCrop, third);
    const sure = near.out.some((b) => b.s >= 0.3);
    if (wide && (!sure || near.cutOff)) {
      const far = look(wide, wideCrop, third);
      if (!sure) return near.out.concat(far.out);
      // Someone too big for the close-up: trust the wider picture for their full size.
      return near.out.filter((n) => !far.out.some((f) => f.s >= 0.3 && Math.abs(f.x - n.x) < f.w && Math.abs(f.y - n.y) < f.h)).concat(far.out);
    }
    return near.out;
  };
};
