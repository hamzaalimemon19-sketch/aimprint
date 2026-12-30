import numpy as np,json,base64,time
D='/tmp/claude-0/s/591603281809/scratchpad/ds/'
def L(k): return np.fromfile(D+f'x{k}.bin',np.uint8).reshape(-1,192).astype(np.float32)/255,np.array(json.load(open(D+f'y{k}.json')))
a,b,v=L(1),L(2),L(3);X=np.concatenate([a[0],b[0]]);Y=np.concatenate([a[1],b[1]]);VX,VY=v
rng=np.random.default_rng(0);H=48
P=[rng.normal(0,.09,(192,H)).astype(np.float32),np.zeros(H,np.float32),rng.normal(0,.15,(H,11)).astype(np.float32),np.zeros(11,np.float32)]
M=[np.zeros_like(p) for p in P];V=[np.zeros_like(p) for p in P];t=0;T0=time.time();E=0
def f(X,P):
    h=np.maximum(X@P[0]+P[1],0);o=h@P[2]+P[3];o-=o.max(1,keepdims=True);e=np.exp(o);return h,e/e.sum(1,keepdims=True)
while time.time()-T0<42:
    lr=2.5e-3*max(.03,1-(time.time()-T0)/42);E+=1
    for i in np.array_split(rng.permutation(len(X)),len(X)//256):
        x,y=X[i],Y[i];x=np.clip(x+rng.normal(0,.05,x.shape).astype(np.float32),0,1);h,p=f(x,P);g=p.copy();g[np.arange(len(y)),y]-=1;w=np.where(y==10,1.6,1.)[:,None];g*=w/len(y)
        gh=(g@P[2].T)*(h>0);G=[x.T@gh,gh.sum(0),h.T@g,g.sum(0)];t+=1
        for k in range(4):
            q=G[k]+(1e-5*P[k] if k%2==0 else 0);M[k]=.9*M[k]+.1*q;V[k]=.999*V[k]+.001*q*q;P[k]-=lr*M[k]/(1-.9**t)/(np.sqrt(V[k]/(1-.999**t))+1e-8)
Q=[];sh=[]
for p in P: k=float(np.abs(p).max()/127);q=np.round(p/k).astype(np.int8);Q.append(q);sh.append([q.size,round(k,7)])
PQ=[q.astype(np.float32)*s[1] for q,s in zip(Q,sh)];_,p=f(VX,PQ);c=p.argmax(1);s=p.max(1)
d=VY<10;print('epochs',E,'n',len(X),'digit right',(c[d]==VY[d]).mean().round(4),'letters/shapes kept out',(c[~d]==10).mean().round(4),'false digit at .8',((c[~d]<10)&(s[~d]>.8)).mean().round(4))
open('/home/user/aimprint/js/digits.js','w').write('// Weights of the small digit reader, trained on drawn numbers in 16 open fonts (tools/train-digits.md).\nexport const DIGITS = { shape: '+json.dumps(sh)+", data: '"+base64.b64encode(b''.join(q.tobytes() for q in Q)).decode()+"' };\n")
