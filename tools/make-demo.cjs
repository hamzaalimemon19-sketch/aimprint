// Renders tools/demo-scene.html to demo/demo.mp4, with synthesised sound and a truth file.
const {chromium}=require('playwright'),{execFileSync,spawn}=require('child_process'),fs=require('fs'),path=require('path');
const [,,base,tmp]=process.argv,out=path.join(__dirname,'../demo');
(async()=>{const b=await chromium.launch();const p=await b.newPage();p.on('pageerror',e=>console.log(e.stack));await p.goto(base+'/app/tools/demo-scene.html');await p.waitForFunction('window.ready');
const N=await p.evaluate('N');const ff=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','-','-c:v','libx264','-preset','medium','-crf','25','-pix_fmt','yuv420p','-g','30',tmp+'/v.mp4'],{stdio:['pipe','inherit','inherit']});
for(let i=0;i<N;i++){const d=await p.evaluate(i=>{frame(i);return document.getElementById('c').toDataURL('image/jpeg',.93)},i);ff.stdin.write(Buffer.from(d.split(',')[1],'base64'))}
ff.stdin.end();await new Promise(r=>ff.on('close',r));const shots=await p.evaluate('truth()');await b.close();
const R=44100,x=new Float32Array(R*N/30);let s=3;const rnd=()=>(s=(s*16807)%2147483647)/2147483647*2-1;let lp=0;
for(let i=0;i<x.length;i++){lp+=.02*(rnd()-lp);x[i]=lp*.09+rnd()*.0015}
for(let t=.3;t<N/30;t+=.36){const o=t*R|0;let q=0;for(let k=0;k<3000&&o+k<x.length;k++){q+=.12*(rnd()-q);x[o+k]+=q*.12*Math.exp(-k/600)}}
for(const h of shots){const o=h.t*R|0;let q=0;for(let k=0;k<14000&&o+k<x.length;k++){const n=rnd();q+=.25*(n-q);x[o+k]+=n*.42*Math.exp(-k/500)+q*.7*Math.exp(-k/2200)+Math.sin(2*Math.PI*(150-60*Math.min(1,k/2500))*k/R)*.5*Math.exp(-k/1800)}
 if(h.hit){const p=(h.t+.02)*R|0;for(let k=0;k<2200&&p+k<x.length;k++)x[p+k]+=Math.sin(2*Math.PI*1900*k/R)*.13*Math.exp(-k/400)}}
const w=Buffer.alloc(x.length*2);for(let i=0;i<x.length;i++)w.writeInt16LE(Math.round(Math.tanh(x[i])*30000),i*2);fs.writeFileSync(tmp+'/a.raw',w);
execFileSync('ffmpeg',['-v','error','-y','-i',tmp+'/v.mp4','-f','s16le','-ar','44100','-ac','1','-i',tmp+'/a.raw','-c:v','copy','-c:a','aac','-b:a','128k','-shortest','-movflags','+faststart',out+'/demo.mp4']);
fs.writeFileSync(path.join(__dirname,'../tests/demo-truth.json'),JSON.stringify({shots:shots.map(h=>({t:+h.t.toFixed(3),hit:h.hit}))}));
console.log(shots.length,'shots',shots.filter(h=>h.hit).length,'hits',shots.map(h=>h.t.toFixed(2)+(h.hit?'H':'.')).join(' '))})()
