# Trains the enemy finder. See train-enemy.md. Needs the YOLOX repository and PyTorch.

# ---------- net.py ----------
import torch,torch.nn as nn
from yolox.models.yolo_pafpn import YOLOPAFPN
from yolox.models.yolo_head import YOLOXHead
class Net(nn.Module):
    def __init__(s,w=.25,d=.33,dw=True):
        super().__init__();c=[256,512,1024];s.backbone=YOLOPAFPN(d,w,in_channels=c,depthwise=dw);s.head=YOLOXHead(2,w,in_channels=c,depthwise=dw)
        for m in s.modules():
            if isinstance(m,nn.BatchNorm2d):m.eps=1e-3;m.momentum=.03
    def forward(s,x,t=None):
        f=s.backbone(x)
        return s.head(f,t,x) if t is not None else s.head(f)
def make(p):
    m=Net();m.head.use_l1=False;sd=torch.load(p,map_location='cpu',weights_only=False)['model'];o=m.state_dict()
    for k,v in sd.items():
        if 'cls_preds' in k:o[k]=v[[0,0]].clone()
        else:o[k]=v
    m.load_state_dict(o);return m

# ---------- data.py ----------
import json,glob,random,io,numpy as np,torch
from PIL import Image,ImageEnhance
R='./'
def syn(pat):
    o=[]
    for f in glob.glob(R+'syn/'+pat):
        for k,b in json.load(open(f)).items():o.append((R+'syn/'+k,[[q[0],*q[1:]] for q in b]))
    return o
def coco():
    a=json.load(open(R+'coco/annotations/person_keypoints_val2017.json'));im={i['id']:i for i in a['images']};d={}
    for x in a['annotations']:d.setdefault(x['image_id'],[]).append(x)
    o=[]
    for i,xs in d.items():
        b=[];bad=any(x['iscrowd'] for x in xs)
        for x in xs:
            X,Y,w,h=x['bbox'];b.append([0,X,Y,X+w,Y+h]);k=np.array(x['keypoints'],float).reshape(-1,3);v=k[:5];e=v[v[:,2]>0]
            if len(e)>=2:
                if v[3,2]>0 and v[4,2]>0:hw=max(abs(v[3,0]-v[4,0])*1.2,h*.05)
                else:hw=max(np.ptp(e[:,0])*1.9,np.ptp(e[:,1])*1.9,h*.06)
                cx=e[:,0].mean() if not(v[3,2]>0 and v[4,2]>0) else (v[3,0]+v[4,0])/2;cy=e[:,1].mean()-hw*.1;b.append([1,cx-hw/2,cy-hw*.66,cx+hw/2,cy+hw*.66])
            elif max(w,h)>60 and not x['num_keypoints']:bad=True
        if not bad:o.append((R+'coco/val2017/'+im[i]['file_name'],b))
    o.sort();return o
def neg(): return [(R+'coco/val2017/'+f,[]) for f in json.load(open(R+'coco/neg.json'))]
class DS(torch.utils.data.Dataset):
    def __init__(s,items,train,size=416):s.i=items;s.t=train;s.s=size
    def __len__(s):return len(s.i)
    def __getitem__(s,n):
        f,b=s.i[n];im=Image.open(f).convert('RGB');W,H=im.size;S=s.s;b=np.array(b,np.float32).reshape(-1,5);r=random
        if s.t:
            k=r.uniform(.45,1.25)*max(W,H);cx=W/2+r.uniform(-.25,.25)*W;cy=H/2+r.uniform(-.25,.25)*H
            if len(b) and r.random()<.5:
                q=b[r.randrange(len(b))];cx=(q[1]+q[3])/2+r.uniform(-.4,.4)*k;cy=(q[2]+q[4])/2+r.uniform(-.4,.4)*k
        else:k=max(W,H);cx=W/2;cy=H/2
        x0,y0=cx-k/2,cy-k/2;im=im.transform((S,S),Image.AFFINE,(k/S,0,x0,0,k/S,y0),Image.BILINEAR,fillcolor=(114,114,114))
        if len(b):
            A=(b[:,3]-b[:,1])*(b[:,4]-b[:,2]);b[:,[1,3]]=((b[:,[1,3]]-x0)*S/k).clip(0,S);b[:,[2,4]]=((b[:,[2,4]]-y0)*S/k).clip(0,S);w=b[:,3]-b[:,1];h=b[:,4]-b[:,2];b=b[(w>2)&(h>4)&(w*h>.2*A*(S/k)**2)]
        if s.t:
            if r.random()<.5:im=im.transpose(Image.FLIP_LEFT_RIGHT);b[:,[1,3]]=S-b[:,[3,1]]
            for E in(ImageEnhance.Brightness,ImageEnhance.Contrast,ImageEnhance.Color):im=E(im).enhance(r.uniform(.6,1.4))
        x=torch.from_numpy(np.asarray(im)[:,:,::-1].transpose(2,0,1).copy());t=torch.zeros(60,5);n=min(60,len(b))
        if n:t[:n]=torch.from_numpy(np.stack([b[:,0],(b[:,1]+b[:,3])/2,(b[:,2]+b[:,4])/2,b[:,3]-b[:,1],b[:,4]-b[:,2]],1)[:n])
        return x,t

# ---------- run.py ----------
import sys,time,math,random,copy,torch,numpy as np
from net import make;from data import *
MIN=float(sys.argv[1]);out=sys.argv[2];init=sys.argv[3] if len(sys.argv)>3 else None;torch.set_num_threads(4);random.seed(1);torch.manual_seed(1)
def ap(m,it,c,S=416):
    m.eval();P=[];n=0
    with torch.no_grad():
        for x,t in torch.utils.data.DataLoader(DS(it,False,S),16):
            o=m(x.float())
            for p,g in zip(o,t):
                sc=(p[:,4]*p[:,5+c]);i=sc.argsort(descending=True)[:100];i=i[sc[i]>.02];b=p[i,:4];s=sc[i];b=torch.cat([b[:,:2]-b[:,2:]/2,b[:,:2]+b[:,2:]/2],1);G=g[(g[:,3]>0)&(g[:,0]==c)][:,1:];G=torch.cat([G[:,:2]-G[:,2:]/2,G[:,:2]+G[:,2:]/2],1);n+=len(G);keep=[]
                for j in range(len(b)):
                    if all(iou(b[j],b[k])<.55 for k in keep):keep.append(j)
                used=set()
                for j in keep:
                    q=[(iou(b[j],G[k]),k) for k in range(len(G)) if k not in used];q=max(q) if q else (0,0);hit=q[0]>.5
                    if hit:used.add(q[1])
                    P.append((float(s[j]),hit))
    P.sort(key=lambda z:-z[0]);tp=np.cumsum([z[1] for z in P]);pr=tp/np.arange(1,len(P)+1);rc=tp/max(1,n);pr=np.maximum.accumulate(pr[::-1])[::-1];return round(float(np.trapezoid(pr,rc)),3),round(float(max([r for p,r in zip(pr,rc) if p>.9] or [0])),3)
def iou(a,b):
    w=min(a[2],b[2])-max(a[0],b[0]);h=min(a[3],b[3])-max(a[1],b[1])
    return 0. if w<=0 or h<=0 else float(w*h/((a[2]-a[0])*(a[3]-a[1])+(b[2]-b[0])*(b[3]-b[1])-w*h))
if __name__=='__main__':
    m=make('../models/yolox_nano.pth')
    if init:m.load_state_dict(torch.load(init))
    va=syn('l9*.json');co=coco();cv=co[:120];co=co[120:];tr=syn('l[1-8].json');ng=neg();print(len(tr),len(co),flush=True)
    if not init:print('before',ap(m,va,0),ap(m,cv,0),flush=True)
    ema=copy.deepcopy(m).eval();LR=float(sys.argv[4]) if len(sys.argv)>4 else 5e-4
    bb=m.backbone.backbone;froz=[bb.stem,bb.dark2]
    for q in froz:
        for p in q.parameters():p.requires_grad_(False)
    G=[]
    for n,p in m.named_parameters():
        if p.requires_grad:G.append({'params':[p],'weight_decay':.01 if p.ndim>1 else 0,'k':.3 if n.startswith('backbone.backbone') else 1.})
    op=torch.optim.AdamW(G,LR/10);T0=time.time();it=0;L=[]
    while time.time()-T0<MIN*60:
        ep=random.sample(tr,1500)+random.sample(co,650)+random.sample(ng,600);random.shuffle(ep);S=416;m.train();[q.eval() for q in froz]
        for x,t in torch.utils.data.DataLoader(DS(ep,True,S),16,num_workers=2,drop_last=True):
            f=(time.time()-T0)/(MIN*60);lr=LR*min(1,(it+1)/60)*(.03+.97*.5*(1+math.cos(math.pi*min(1,f))))
            for g in op.param_groups:g['lr']=lr*g['k']
            loss=m(x.float(),t)[0];op.zero_grad();loss.backward();torch.nn.utils.clip_grad_norm_(m.parameters(),10);op.step();it+=1;L.append(float(loss.detach()))
            d=min(.998,it/(it+30))
            with torch.no_grad():
                for a,b in zip(ema.state_dict().values(),m.state_dict().values()):
                    a.copy_(a*d+b*(1-d)) if a.is_floating_point() else a.copy_(b)
            if it%60==0:print(it,round(time.time()-T0),'loss',round(np.mean(L[-60:]),2),flush=True)
            if f>=1:break
        torch.save(ema.state_dict(),out);print('val body',ap(ema,va,0),'head',ap(ema,va,1),'coco',ap(ema,cv,0),flush=True)

# ---------- export.py ----------
import torch,sys,base64,numpy as np
from net import make
src,dst=sys.argv[1:3];m=make('../models/yolox_nano.pth')
if src!='base':m.load_state_dict(torch.load(src))
m.eval();[p.requires_grad_(False) for p in m.parameters()];S=416;g=[];st=[]
for k in(8,16,32):
    n=S//k;y,x=torch.meshgrid(torch.arange(n),torch.arange(n),indexing='ij');g.append(torch.stack([x,y],-1).view(-1,2));st.append(torch.full((n*n,1),k))
G=torch.cat(g).float()[None];K=torch.cat(st).float()[None];m.head.decode_in_inference=False
class W(torch.nn.Module):
    def __init__(s): super().__init__();s.m=m
    def forward(s,x):
        o=s.m(x);return torch.cat([(o[...,:2]+G)*K,torch.exp(o[...,2:4])*K,o[...,4:]],-1)
x=torch.rand(1,3,S,S)*255
torch.onnx.export(W().eval(),x,'../enemy.onnx',input_names=['image'],output_names=['boxes'],opset_version=13,dynamo=False)
import onnxruntime as o,time;s=o.InferenceSession('../enemy.onnx');r=s.run(None,{'image':x.numpy()})[0];print(r.shape,np.abs(r-W()(x).detach().numpy()).max())
b=open('../enemy.onnx','rb').read();open(dst,'w').write(base64.b64encode(b).decode());print(len(b))
