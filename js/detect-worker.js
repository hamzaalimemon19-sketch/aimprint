// Runs the person finder away from the page, so the clip and buttons stay smooth.
self.exports = {};
self.module = { exports: self.exports };
importScripts('../vendor/vision_bundle.js', 'detect-core.js');
const ready = self.makePersonFinder(self.location.href, self.module.exports);
ready.then(() => postMessage({ ready: true }), (e) => postMessage({ failed: String(e?.message ?? e) }));
onmessage = async ({ data: d }) => {
  const find = await ready, t0 = performance.now();
  let boxes = [];
  try { boxes = find(d.zoom, d.zoomCrop, d.wide, d.wideCrop, d.third); } finally { d.zoom.close(); d.wide?.close(); }
  postMessage({ id: d.id, boxes, ms: performance.now() - t0 });
};
