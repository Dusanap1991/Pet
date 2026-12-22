import sys,time; sys.path.insert(0,'/home/user/pet/scripts/clips')
import flows as F, numpy as np, cv2, torch, subprocess
S='/tmp/claude-0/s/694761858780/scratchpad/'
torch.set_num_threads(3)
C=np.load(S+'cut.npy'); P={n:C[i] for i,n in enumerate(('lado','frente','tres','paso'))}
# mismo suelo y centrado; tamaño de trabajo 448x256
W,H=448,256; s=W/1344
def small(a,dx,dy,mir=False):
    f=np.dstack([a[...,:3]*a[...,3:],a[...,3]])*255; m=np.float32([[s,0,dx*s],[0,s,dy*s]]); f=cv2.warpAffine(cv2.GaussianBlur(f,(0,0),1.2),m,(W,H),flags=cv2.INTER_LINEAR); return f[:,::-1].copy() if mir else f
def big(a,dx,dy):
    f=np.dstack([a[...,:3]*a[...,3:],a[...,3]]); return cv2.warpAffine(f,np.float32([[.5,0,dx*.5],[0,.5,dy*.5]]),(672,384),flags=cv2.INTER_AREA)
off={'lado':(0,0),'tres':(20,-6),'frente':(-2,-22)}
A={k:small(P[k],*v) for k,v in off.items()}; B={k:big(P[k],*v) for k,v in off.items()}
F.W,F.H,F.SMALL,F.GRID=W,H,(W,H),(56,32); F.FIT=(224,128)
mv=F.Mover(); t=time.time(); L={}
for a,b in (('lado','tres'),('tres','frente')):
    f,g=mv.between(A[a],A[b])
    f=F.fit([(A[a],A[b])],[f.transpose(2,0,1)])[0]; g=F.fit([(A[b],A[a])],[g.transpose(2,0,1)])[0]
    up=lambda q:cv2.resize(q.transpose(1,2,0),(672,384),interpolation=cv2.INTER_CUBIC)*1.5
    L[a,b]=(up(f),up(g))
print('mallas',round(time.time()-t,1))
np.save(S+'turnflow.npy',np.stack([x for v in L.values() for x in v]))
def mid(a,b,t):
    f,g=L[a,b]; w=np.clip((t-.25)/.5,0,1); w=w*w*(3-2*w); m=F.push(B[a],f,t)*(1-w)+F.push(B[b],g,1-t)*w; al=np.clip((m[...,3:]-.5)*3+.5,0,1); return np.dstack([m[...,:3]/np.maximum(m[...,3:],.01)*al,al])
seq=[]
e=lambda t:t*t*(3-2*t)
N=8
for i in range(2*N+1):
    u=i/N; fr=mid('lado','tres',u) if u<=1 else mid('tres','frente',u-1); seq.append(fr)
np.save(S+'turnseq.npy',np.stack(seq).astype(np.float32))
bg=np.array([.75,.83,.9]); show=[seq[i] for i in (0,3,5,8,10,11,12,13,14,16)]; o=np.concatenate([np.concatenate([(x[...,:3]+bg*(1-x[...,3:])) for x in show[r:r+5]],1) for r in (0,5)])
cv2.imwrite(S+'turn.png',cv2.resize((o*255).clip(0,255).astype(np.uint8),None,fx=.62,fy=.62,interpolation=cv2.INTER_AREA)[...,::-1])
