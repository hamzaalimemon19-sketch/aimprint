import { makeSignals } from './signals.js';
const read = makeSignals();
postMessage({ ready: true });
onmessage = ({ data: d }) => postMessage({ id: d.id, f: read(d) });
