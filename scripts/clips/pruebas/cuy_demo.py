import sys; sys.path.insert(0,'/home/user/pet/scripts/clips')
import flows as F, numpy as np, cv2, subprocess
S='/tmp/claude-0/s/694761858780/scratchpad/'; walk=np.load(S+'walkseq.npy'); turn=np.load(S+'turnseq.npy'); C=np.load(S+'cut.npy')
walk=np.stack([np.pad(w,((0,6),(0,0),(0,0))) for w in walk]); N=len(walk); H,W=384,672
# paso → de pie
a=walk[14]; b=turn[0]; sm=lambda f:cv2.resize(cv2.GaussianBlur(f,(0,0),.8),(448,256),interpolation=cv2.INTER_AREA)*255
F.W,F.H,F.SMALL,F.GRID,F.FIT=448,256,(448,256),(56,32),(224,128)
f,g=F.Mover().between(sm(a),sm(b)); f=F.fit([(sm(a),sm(b))],[f.transpose(2,0,1)])[0]; g=F.fit([(sm(b),sm(a))],[g.transpose(2,0,1)])[0]
up=lambda q:cv2.resize(q.transpose(1,2,0),(W,H),interpolation=cv2.INTER_CUBIC)*1.5; f,g=up(f),up(g)
def morph(t):
    w=np.clip((t-.25)/.5,0,1); m=F.push(a,f,t)*(1-w)+F.push(b,g,1-t)*w; al=np.clip((m[...,3:]-.5)*3+.5,0,1); return np.dstack([m[...,:3]/np.maximum(m[...,3:],.01)*al,al])
Y,X=np.mgrid[0:H,0:W].astype(np.float32)
def breathe(im,t):
    k=np.float32(np.sin(t*2*np.pi/1.3)*1.1); w=np.exp(-((Y-190)/70)**2)*np.clip((320-Y)/60,0,1); return cv2.remap(im,X,(Y+k*w*np.clip((230-Y)/90,-.2,1)).astype(np.float32),cv2.INTER_CUBIC,borderValue=0).clip(0,1)
e=lambda t:t*t*(3-2*t); T=[]; step=125/N; n=3*N+14; x=-step*n-40
for i in range(n+1): T.append((walk[i%N],x)); x+=step
for i in range(1,8): T.append((morph(e(i/7)),x+0*i)); 
hold=lambda im,n:[T.append((breathe(im,i/24),x)) for i in range(n)]
hold(turn[0],24); order=[1,2,3,4,5,6,7,8,8,9,10,11,13,14,15,16]
for i in order: T.append((turn[i],x))
hold(turn[16],40)
for i in order[::-1]+[0]: T.append((turn[i],x))
hold(turn[0],24)
VW,VH=900,420; p=subprocess.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{VW}x{VH}','-r','24','-i','-','-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',S+'cuy-prueba.mp4'],stdin=subprocess.PIPE)
gy=np.linspace(0,1,VH)[:,None,None]; bg=np.float32([.70,.80,.90])*(1-gy)+np.float32([.90,.91,.90])*gy; bg=np.repeat(bg,VW,1).astype(np.float32)
for k,(im,dx) in enumerate(T):
    al=im[...,3]; cols=al[200:].max(0); fr=bg.copy()
    m=np.float32([[1,0,dx+130],[0,1,30]]); sh=np.zeros((H,W),np.float32); xs=np.nonzero(cols>.5)[0]; cv2.ellipse(sh,(int((xs.min()+xs.max())/2),316),(int((xs.max()-xs.min())*.44),9),0,0,360,.42,-1); sh=cv2.GaussianBlur(sh,(0,0),7)
    fr*=1-cv2.warpAffine(sh,m,(VW,VH))[...,None]; L=cv2.warpAffine(im,m,(VW,VH),flags=cv2.INTER_LINEAR); fr=L[...,:3]+fr*(1-L[...,3:]); p.stdin.write((fr*255).clip(0,255).astype(np.uint8).tobytes())
p.stdin.close(); p.wait(); print(len(T)/24,'s')
