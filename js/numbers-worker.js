import { readNumbers, NUM_W, NUM_H } from './numbers.js';
const g = new OffscreenCanvas(NUM_W, NUM_H).getContext('2d', { willReadFrequently: true });
postMessage({ ready: true });
onmessage = ({ data: d }) => {
  g.drawImage(d.pic, 0, 0);
  d.pic.close();
  postMessage({ id: d.id, nums: readNumbers(g.getImageData(0, 0, NUM_W, NUM_H).data) });
};
