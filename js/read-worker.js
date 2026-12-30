import { makeReader } from './read.js';
const read = makeReader();
postMessage({ ready: true });
onmessage = ({ data: d }) => { let out = null; try { out = read(d); } catch (e) { console.warn(e); } postMessage({ id: d.id, out }); };
