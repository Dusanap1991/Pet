import sys; sys.path.insert(0,'/home/user/pet/scripts/clips')
import numpy as np, cv2
from scipy import ndimage as nd
S='/tmp/claude-0/s/694761858780/scratchpad/'
C=np.load(S+'cut.npy')[3]; img=np.dstack([C[...,:3]*C[...,3:],C[...,3]]).astype(np.float32); H,W=img.shape[:2]
X,Y=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32))
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def poly(pts,soft):
    m=np.zeros((H,W),np.float32); cv2.fillPoly(m,[np.int32(pts)],1.0,lineType=cv2.LINE_AA); return cv2.GaussianBlur(m,(0,0),soft)
# Recortes (px a 1344 de ancho): cada pata y el cuerpo sin patas
front=poly([(800,470),(900,480),(945,540),(1035,590),(1035,640),(905,640),(850,590),(800,575)],7)*sm(478,560,Y)
hind=poly([(150,440),(330,440),(345,560),(300,585),(300,660),(150,660)],7)*sm(440,540,Y)*(1-sm(300,350,X))
farh=poly([(350,555),(400,572),(440,577),(560,574),(560,640),(350,640)],1.2)
farf=poly([(742,578),(842,592),(862,650),(742,650)],1.2)
keep=1-np.maximum(np.maximum(farh,farf),0)
# contorno inferior del cuerpo: lo de abajo es pata
belly=np.interp(X[0],[150,176,200,240,300,360,420,560,700,800,860,905,950,1000,1344],[430,500,545,572,584,580,576,572,575,580,568,545,520,560,700])
under=1-sm(-5,5,Y-belly[None])
body=img*(keep*under)[...,None]
def layer(m): return img*m[...,None]
L={'nf':layer(front),'nh':layer(hind),'fh':layer(farh),'ff':layer(farf)}
# las lejanas suben un poco por detrás del cuerpo
def lengthen(im,x0,x1,y,up):
    # la parte de arriba de la pata, que en la foto tapa el cuerpo
    row=im[y:y+6].mean(0); o=im.copy(); xs=np.arange(W,dtype=np.float32)
    for k in range(1,up):
        r=cv2.remap(row[None],(xs-(-0.25*k))[None].astype(np.float32),np.zeros((1,W),np.float32),cv2.INTER_LINEAR)[0]; o[y-k]=np.maximum(o[y-k],r*(1-.25*k/up))
    return o
L['ff']=lengthen(L['ff'],742,862,584,75); L['fh']=lengthen(L['fh'],350,560,580,50)
def warp(im,dx,dy,top,ankle,pivot=None,ang=0):
    # w: 0 en el hombro, 1 del tobillo para abajo
    w=sm(top,ankle,Y); qx,qy=X.copy(),Y.copy()
    for _ in range(12):
        w=sm(top,ankle,qy); qx=X-dx*w; qy=Y-dy*w
    if ang:
        w=sm(ankle-25,ankle+15,qy)*np.radians(ang); px,py=pivot; ux,uy=qx-px,qy-py; c,s=np.cos(-w),np.sin(-w); qx,qy=px+ux*c-uy*s,py+ux*s+uy*c
    return cv2.remap(im,qx.astype(np.float32),qy.astype(np.float32),cv2.INTER_CUBIC,borderValue=0).clip(0,1)
STR=150.; DUTY=.6
def foot(ph):
    """(posición -1..1, altura 0..1, inclinación) en la fase ph; 0 = recién apoyada adelante"""
    ph%=1
    if ph<DUTY: return 1-2*ph/DUTY,0,0
    u=(ph-DUTY)/(1-DUTY); e=u-np.sin(2*np.pi*u)/(2*np.pi)*.8; return -1+2*e,np.sin(np.pi*u)**1.2,np.sin(2*np.pi*u)
def over(a,b): return b+a*(1-b[...,3:])
def frame(p):
    out=np.zeros_like(img); bob=3.2*np.cos(4*np.pi*(p-.05)); sway=2*np.pi*p
    def leg(k,ph,home,top,ankle,piv,lift,dark=1):
        s,h,a=foot(ph); dx=(s-home)*STR/2; im=L[k]; r=warp(im,dx,-h*lift,top,ankle,piv,-a*16 if h else 0); return r
    # las que están lejos, detrás
    out=over(out,leg('fh',p+0.0,1,530,592,(420,600),14)); out=over(out,leg('ff',p+.5,-1,505,596,(770,610),14))
    b=body
    # cabeza con un vaivén leve y el lomo que sube y baja
    hx=sm(640,900,X); amp=bob*(1-sm(500,585,Y)*0.4)+hx*2.6*np.cos(4*np.pi*(p-.18))
    lat=1.5*np.sin(sway)*sm(560,300,Y)
    b=cv2.remap(b,X-lat.astype(np.float32),(Y-amp).astype(np.float32),cv2.INTER_CUBIC,borderValue=0).clip(0,1)
    out=over(out,b)
    out=over(out,leg('nh',p+.5+.06,-1,450,600,(215,625),18)); out=over(out,leg('nf',p+.0+.06,1,480,590,(925,600),20))
    return out
N=22; seq=[frame(i/N) for i in range(N)]
seq=[cv2.resize(f,(672,378),interpolation=cv2.INTER_AREA) for f in seq]; np.save(S+'walkseq.npy',np.stack(seq).astype(np.float32))
bg=np.array([.75,.83,.9]); o=np.concatenate([np.concatenate([(x[...,:3]+bg*(1-x[...,3:])) for x in seq[r*2:r*2+8:2]],1) for r in (0,4)][:3])
cv2.imwrite(S+'walk.png',cv2.resize((o*255).clip(0,255).astype(np.uint8),None,fx=.72,fy=.72,interpolation=cv2.INTER_AREA)[...,::-1])
