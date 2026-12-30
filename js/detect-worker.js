// Runs the enemy finder away from the page, so the clip and buttons stay smooth.
importScripts('../vendor/ort.wasm.min.js', 'detect-core.js');
const ready = self.makeEnemyFinder(self.location.href, self.ort);
ready.then(() => postMessage({ ready: true }), (e) => postMessage({ failed: String(e?.message ?? e) }));
onmessage = async ({ data: d }) => {
  const find = await ready, t0 = performance.now();
  let boxes = [];
  try { boxes = await find(d.zoom, d.zoomCrop, d.wide, d.wideCrop, d.third); } catch (e) { console.warn(e); } finally { d.zoom.close(); d.wide?.close(); }
  postMessage({ id: d.id, boxes, ms: performance.now() - t0 });
};
