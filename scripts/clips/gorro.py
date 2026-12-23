"""Dónde va el gorro en cada cuadro de cada video: pegado a la cabeza de verdad.

Sigue puntos de la frente de un cuadro a otro, los amarra a cuadros de referencia (reconocidos por
sus detalles o marcados a mano) y lo resuelve todo junto, para que no tiemble ni se corra.

Uso: python3 scripts/clips/gorro.py [video ...]   ->  assets/{dog,cuy}/gorro.json
  [[x, y, milésimas de radián, tamaño %, lado que se ve %], ...] por cuadro, en px del video.
Demora unos 4 minutos. Necesita ffmpeg, numpy, scipy y opencv-python-headless.
"""
import json
import math
import subprocess
import sys
from multiprocessing import Pool

import cv2
import numpy as np
from scipy.ndimage import gaussian_filter1d, median_filter
from scipy.sparse import csr_matrix
from scipy.sparse.linalg import spsolve

MAN = {s: json.load(open(f'assets/{s}/manifest.json')) for s in ('dog', 'cuy')}


def load(sp, n, only=None):
    c = MAN[sp]['clips'][n]
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-c:v', 'libvpx-vp9', '-i', f'assets/{sp}/{c["file"]}', *(['-frames:v', str(only)] if only else []),
                          '-pix_fmt', 'bgra', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, c['height'], c['width'], 4)


cv2.setNumThreads(1)
SIDE={'dog':dict(clip='quieto',f=0,a=(598,23,-0.05),eye=(642,57),r=[(575,20,725,150)]),'cuy':dict(clip='quieto',f=0,a=(402,22,0.12),eye=(452,92),r=[(330,10,540,200)])}
FRONT={'dog':dict(clip='frente',f=0,a=(116,24,0),eye=(116,56),r=[(55,10,185,160)]),'cuy':dict(clip='frente',f=0,a=(166,24,0),eye=(166,96),r=[(70,10,265,220)])}
SIFT=cv2.SIFT_create(contrastThreshold=.01)
def gray(fr):
    f=np.asarray(fr); a=f[...,3:]/255.; g=cv2.cvtColor((f[...,:3]*a+128*(1-a)).astype(np.uint8),cv2.COLOR_BGR2GRAY); return g
def feats(fr,rect=None):
    g=gray(fr); m=(np.asarray(fr)[...,3]>200).astype(np.uint8)*255; m=cv2.erode(m,np.ones((5,5)))
    if rect: k=np.zeros_like(m); x0,y0,x1,y1=rect; k[max(0,y0):y1,max(0,x0):x1]=1; m*=k
    return SIFT.detectAndCompute(g,m)
def fit(k1,d1,k2,d2):
    if d1 is None or d2 is None or len(d2)<4: return None,0
    mm=cv2.BFMatcher().knnMatch(d1,d2,k=2); ok=[p[0] for p in mm if len(p)==2 and p[0].distance<.78*p[1].distance]
    if len(ok)<5: return None,0
    A,i=cv2.estimateAffinePartial2D(np.float32([k1[m.queryIdx].pt for m in ok]),np.float32([k2[m.trainIdx].pt for m in ok]),ransacReprojThreshold=4,maxIters=4000)
    return A,(0 if A is None else int(i.sum()))
def ref(sp,R):
    d=R[sp]; return d,feats(load(sp,d['clip'],1)[0],d['r'][0])
def ang(A): return math.atan2(A[1,0],A[0,0])
def scl(A): return math.hypot(A[1,0],A[0,0])
D=math.radians
# A mano, donde el perro cambia de pose: cuadro -> (x, y, grados, tamaño, mira)
MANUAL={'dog':{
 'dormir':{0:(582,19,25,1.2)},'olfatear':{0:(734,42,48,1.2),29:(727,53,45,1.2)},'comer':{0:(603,13,6,1),67:(582,38,3,1),120:(600,23,2,1)},
 'feliz':{0:(598,38,0,1)},'ladrar':{0:(595,13,-3,1),60:(594,13,-4,1)},'estirarse':{0:(491,57,9,1.05),15:(532,182,10,1.05),30:(531,177,8,1.05),45:(487,24,6,1.05)},
 'sacudirse':{0:(535,18,2,1.05),16:(534,30,-12,1.05)},'echarse':{0:(492,10,0,1.05),35:(534,62,4,1.05),69:(551,117,5,1.05)},
 'girar':{8:(217,37,-10,1.05),14:(239,16,-8,1.05),20:(248,12,-5,1.05),26:(238,13,4,1.05),32:(247,27,8,1.05),42:(347,65,10,1.05)},
 'atrapar':{0:(624,12,20,1.05),25:(637,178,35,1.05),38:(654,168,40,1.05)},'quieto':{60:(570,15,-14,1),120:(591,30,5,1)},'sentado':{0:(536,33,6,1),150:(539,32,8,1)},
 'mirar':{22:(572,27,-3,1)},'bostezar':{0:(118,24,3,1),24:(132,24,5,1)}},'cuy':{}}
MANUAL['dog']['pararse']={69-f:v for f,v in MANUAL['dog']['echarse'].items()}
FRONTC={'frente','colgando','bostezar','ladear'}
# Zona rígida de la cabeza, relativa al gorro: x0, y0, x1, y1
BOX={'dog':((-12,-8,85,62),(-52,-10,52,75)),'cuy':((-25,-8,110,100),(-75,-10,75,120))}
TURN={'girar','mirar','mirarSentado','mirarEchado'}
L=100.
def H(x,y,a,s=1): c,n=math.cos(a)*s,math.sin(a)*s; return np.array([[c,-n,x],[n,c,y],[0,0,1.]])
def pq(M): return np.r_[M[:2]@[0,0,1],M[:2]@[0,L,1]]
def fromPQ(z):
    d=z[2:]-z[:2]; a=math.atan2(-d[0],d[1]); return z[0],z[1],a,math.hypot(*d)/L
def solve(a):
    sp,n=a; v=load(sp,n); N=len(v); G=[gray(f) for f in v]; AL=[np.asarray(f)[...,3] for f in v]
    ab={}  # medidas absolutas: f -> [(pq, peso)]
    for R,front in((SIDE,0),(FRONT,1),(SIDE,-1)):
        if front==-1 and n!='girar': continue
        d,(k1,d1)=ref(sp,R); base=H(d['a'][0],d['a'][1],d['a'][2])
        if front==-1:
            im=np.asarray(load(sp,d['clip'],1)[0])[:,::-1]; w0=im.shape[1]; r0=d['r'][0]; k1,d1=feats(im,(w0-r0[2],r0[1],w0-r0[0],r0[3])); base=H(w0-1-d['a'][0],d['a'][1],-d['a'][2])
        for f in range(0,N,1 if N<60 else N//30):
            A,i=fit(k1,d1,*feats(v[f]))
            if A is None or i<(12 if sp=='dog' else 14) : continue
            if not(.6<scl(A)<1.35) or abs(ang(A))>.7: continue
            ab.setdefault(f,[]).append((pq(np.vstack([A,[0,0,1]])@base),min(i,60)/60))
    for f in list(ab): ab[f]=[max(ab[f],key=lambda t:t[1])]
    man=MANUAL[sp].get(n,{})
    for f,(x,y,g,s) in man.items(): ab[f]=[(pq(H(x,y,D(g),s)),1.5)]
    if sp=='dog' and ab:
        S0=float(np.median([fromPQ(l[0][0])[3] for f,l in ab.items() if f in man])) if man else float(np.median([fromPQ(l[0][0])[3] for l in ab.values()]))
        for f in ab: x,y,g,_=fromPQ(ab[f][0][0]); ab[f]=[(pq(H(x,y,g,S0)),ab[f][0][1])]
    # propagación
    def pts(i,z,fr):
        x,y,an,s=fromPQ(z); M=H(x,y,an,s); b=BOX[sp][fr]; q=np.array([[b[0],b[1]],[b[2],b[1]],[b[2],b[3]],[b[0],b[3]]],float)
        m=np.zeros_like(G[i]); cv2.fillConvexPoly(m,(q@M[:2,:2].T+M[:2,2]).astype(np.int32),255); m[cv2.erode((AL[i]>200).astype(np.uint8),np.ones((5,5)))==0]=0
        return cv2.goodFeaturesToTrack(G[i],150,.004,4,mask=m)
    def step(i,j,z,fr):
        p=pts(i,z,fr)
        if p is None or len(p)<8: return None,0,None
        q,st,_=cv2.calcOpticalFlowPyrLK(G[i],G[j],p,None,winSize=(21,21),maxLevel=3); r,s2,_=cv2.calcOpticalFlowPyrLK(G[j],G[i],q,None,winSize=(21,21),maxLevel=3)
        ok=(st[:,0]&s2[:,0]).astype(bool)&(np.abs(r-p).reshape(-1,2).max(1)<1.2)
        if ok.sum()<6: return None,0,None
        A,i_=cv2.estimateAffinePartial2D(p[ok],q[ok],ransacReprojThreshold=2.5)
        if A is None or abs(scl(A)-1)>.12*abs(j-i): return None,0,None
        if sp=='dog':  # la cabeza no cambia de tamaño: solo gira y se mueve
            w=i_[:,0].astype(bool); a,b_=p[ok][w].reshape(-1,2),q[ok][w].reshape(-1,2); ca,cb=a.mean(0),b_.mean(0); h=(a-ca).T@(b_-cb); t=math.atan2(h[0,1]-h[1,0],h[0,0]+h[1,1]); R_=H(0,0,t)[:2,:2]; A=np.c_[R_,cb-R_@ca]
        w=i_[:,0].astype(bool); return np.vstack([A,[0,0,1]]),int(i_.sum()),(p[ok][w].reshape(-1,2).mean(0),q[ok][w].reshape(-1,2).mean(0))
    def ap(A,z): return np.r_[A[:2]@[z[0],z[1],1],A[:2]@[z[2],z[3],1]]
    fr=1 if n in FRONTC else 0
    if not ab: return sp,n,None,'sin referencia'
    init=[None]*N; 
    for f in ab: init[f]=ab[f][0][0]
    keys=sorted(ab); miss=0
    for f in range(keys[0],N):
        if init[f] is None: A,*_=step(f-1,f,init[f-1],fr); miss+=A is None; init[f]=init[f-1] if A is None else ap(A,init[f-1])
    for f in range(keys[-1]-1,-1,-1):
        if init[f] is None: A,*_=step(f+1,f,init[f+1],fr); miss+=A is None; init[f]=init[f+1] if A is None else ap(A,init[f+1])
    loop=MAN[sp]['clips'][n]['loop']; E=[]
    for i in range(N):
        for d in(1,3):
            j=i+d
            if j>=N:
                if not loop: continue
                j%=N
            A,k,c=step(i,j,init[i],fr)
            if A is not None: E.append((i,j,A,min(k,60)/60/d**.5,c))
            elif d==1: E.append((i,j,np.eye(3),.02,(init[i][:2],init[i][:2])))
    # Mínimos cuadrados robustos: primero el ángulo y el tamaño, después la posición.
    def ls(edges,meas,nc,wabs,th):
        z=None
        for it in range(8):
            I=[];J_=[];V=[];B=[];r=0
            for i,j,K,t,w in edges:   # z_j = K z_i + t
                e=0 if z is None else np.abs(K@z[i]+t-z[j]).max(); w=w*3/max(1,e/th[0])**.5
                for c in range(nc):
                    for d in range(nc): I.append(r);J_.append(nc*i+d);V.append(K[c,d]*w)
                    I.append(r);J_.append(nc*j+c);V.append(-w);B.append(-t[c]*w);r+=1
            for f,m,w in meas:
                e=0 if z is None else np.abs(m-z[f]).max(); w=w*wabs*(6 if sp=='cuy' else 1)/(max(1,e/(th[1]*(3 if sp=='cuy' else 1)))**.75 if w<1.5 else 1)
                for c in range(nc): I.append(r);J_.append(nc*f+c);V.append(w);B.append(m[c]*w);r+=1
            S=csr_matrix((V,(I,J_)),shape=(r,nc*N)); n_=spsolve((S.T@S).tocsc(),S.T@np.array(B)).reshape(N,nc)
            if z is not None and np.abs(n_-z).max()<.02*th[0]: z=n_; break
            z=n_
        return z
    M=[(f,np.array(fromPQ(m)),w) for f,l in ab.items() for m,w in l]
    I1=np.eye(1); th=ls([(i,j,I1,np.array([ang(A)]),w) for i,j,A,w,c in E],[(f,m[2:3],w) for f,m,w in M],1,.35,(.02,.08))
    sc=ls([(i,j,I1,np.array([math.log(scl(A))]),w) for i,j,A,w,c in E],[(f,np.log(m[3:4]),w) for f,m,w in M],1,.35,(.01,.04))
    def rot(i,j,c):
        K=H(0,0,th[j,0]-th[i,0],math.exp(sc[j,0]-sc[i,0]))[:2,:2]; return K,c[1]-K@c[0]
    xy=ls([(i,j,*rot(i,j,c),w) for i,j,A,w,c in E],[(f,m[:2],w) for f,m,w in M],2,.35,(1.5,4))
    T=np.c_[xy,th,np.exp(sc)]; mode='wrap' if loop else 'nearest'
    T[:,2]=np.unwrap(T[:,2])
    # Con la cabeza muy abajo, un gorro de verdad no se inclina tanto.
    if sp=='dog': T[:,2]=np.where(T[:,2]>D(18),D(18)+(T[:,2]-D(18))*.5,T[:,2])
    # Centrado en la coronilla: lo alto de la cabeza visto derecho, sin que lo muevan las orejas ni el lomo.
    off=[]
    for f in range(N):
        x,y,g,k=T[f]; M_=np.linalg.inv(H(x,y,g,k)@H(-90,-90,0)); im=cv2.warpAffine(AL[f],M_[:2],(180,180)); x0,x1=(35,165) if sp=='dog' else (50,130)
        col=im[:,x0:x1]>128; has=col.any(0); top=np.where(has,col.argmax(0),999); m_=top.min()
        if m_>=170 or m_==0: off.append((np.nan,np.nan)); continue
        w_=np.where(top<=m_+7)[0]; off.append((x0+(w_.min()+w_.max())/2-90,m_-90))
    off=np.array(off); 
    for c in(0,1):
        b_=np.isnan(off[:,c]); off[b_,c]=np.interp(np.where(b_)[0],np.where(~b_)[0],off[~b_,c]) if (~b_).any() else 0
        off[:,c]=gaussian_filter1d(median_filter(off[:,c],3 if n=='sacudirse' else 9,mode=mode),1 if n=='sacudirse' else 3,mode=mode)
    RAW=T.copy()
    if sp=='dog':
        for f in range(N): T[f,:2]=(H(*T[f])@[off[f,0],off[f,1]+2,1])[:2]
    sg=(.7,.7,1.1,4)
    T=np.stack([gaussian_filter1d(T[:,c],sg[c],mode=mode) for c in range(4)],1)
    res=[np.abs(m[:2]-RAW[f,:2]).max() for f,m,w in M]
    return sp,n,T,f'abs={len(ab)}/{N} fallas={miss} dif med={np.median(res):.1f} max={np.max(res):.0f} esc={T[:,3].min():.2f}-{T[:,3].max():.2f} off={np.abs(off[:,0]).max():.0f},{np.abs(off[:,1]).max():.0f} ang={math.degrees(T[:,2].min()):.0f}..{math.degrees(T[:,2].max()):.0f}'


# De qué lado se ve la cabeza: 1 a la derecha, 0 de frente, -1 a la izquierda.
def ramp(f,*p): return float(np.interp(f,[a for a,_ in p],[b for _,b in p]))


def VIEW(sp,n,f):
    if n in('frente','colgando','ladear'): return 0
    if sp=='dog': return ramp(f,(21,-1),(24,1)) if n=='girar' else ramp(f,(28,0),(36,1)) if n=='bostezar' else 1
    return 0 if n=='bostezar' else ramp(f,(7,-1),(10,0),(29,0),(33,1)) if n=='girar' else ramp(f,(9,1),(13,0),(31,0),(35,1)) if n=='mirar' else 1


if __name__ == '__main__':
    only = sys.argv[1:]
    out = {s: (json.load(open(f'assets/{s}/gorro.json')) if only else {}) for s in ('dog', 'cuy')}
    jobs = sorted(((s, n) for s in out for n in MAN[s]['clips'] if not only or n in only), key=lambda j: -MAN[j[0]]['clips'][j[1]]['frames'])
    with Pool(4) as pool:
        for sp, n, T, msg in pool.imap_unordered(solve, jobs):
            print(sp, n, msg, flush=True)
            out[sp][n] = [[round(x, 1), round(y, 1), round(a * 1000), round(k * 100), round(VIEW(sp, n, f) * 100)] for f, (x, y, a, k) in enumerate(T.tolist())]
    for s, d in out.items():
        json.dump({n: d[n] for n in MAN[s]['clips']}, open(f'assets/{s}/gorro.json', 'w'), separators=(',', ':'))
