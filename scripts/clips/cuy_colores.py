"""Borrador: otros colores para el cuy realista, cambiando el pelo de las mismas fotos.

    python3 scripts/clips/cuy_colores.py muestra.png
"""
import sys; import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import cuy_build as B, numpy as np, cv2
sm=B.sm
# (color de lo naranjo, contraste, color de lo oscuro, contraste)
COL={'canela':((.70,.40,.21),.95,(.40,.215,.125),.7),'dorado':((.86,.68,.45),.62,(.56,.40,.26),.55),'negro':((.12,.108,.105),.9,(.10,.09,.088),.8),'gris':((.55,.55,.57),.75,(.24,.24,.26),.8)}
def tint(pose,name):
    im=B.photo(pose); a=im[...,3:]; rgb=(im[...,:3]/np.maximum(a,1e-3)).clip(0,1).astype(np.float32); al=a[...,0]
    lin=rgb**2.2; Y=lin@np.float32([.2126,.7152,.0722]); lab=cv2.cvtColor(rgb,cv2.COLOR_RGB2LAB); L,A,Bb=[lab[...,k] for k in range(3)]
    bl=lambda v,s:cv2.GaussianBlur(v.astype(np.float32),(0,0),s); nb=lambda v,s:bl(v*al,s)/np.maximum(bl(al,s),1e-3)
    # cuánto naranjo hay en cada pelo: por saturación, así los bordes se mezclan solos
    s=np.maximum(Bb,0)*.6+np.maximum(A,0)*.9; s=s/np.maximum(L,14)
    org=sm(.10,.80,.6*s+.4*nb(s,1.0)); dark=(1-org)*sm(52,26,.45*L+.55*nb(L,1.5))
    # la piel: nariz, boca, patas y ojos se quedan como son
    keep=np.zeros_like(L); eyes=B.mark(pose,'eyes'); n=len(eyes)
    for ex,ey in eyes: keep=np.maximum(keep,sm(1.25,.95,np.hypot((B.X-ex)/(24 if n==1 else 16),(B.Y-ey-3)/23)))
    nx,ny=B.mark(pose,'nose'); mx,my=B.mark(pose,'mouth')
    near=np.maximum(sm(1.3,.8,np.hypot((B.X-nx)/(42 if n==2 else 34),(B.Y-ny)/30)),sm(1.3,.8,np.hypot((B.X-mx)/(46 if n==2 else 34),(B.Y-my)/(36 if n==2 else 24))))
    keep=np.maximum(keep,near*sm(.95,.6,nb(s,3)))
    keep=np.maximum(keep,sm(B.GROUND-60,B.GROUND-40,B.Y)*sm(.62,.42,nb(s,2.5))*sm(26,40,nb(L,2.5)))
    # sombra cálida en lo blanco (panza): no es mancha
    keep=np.maximum(keep,sm(.50,.34,nb(s,9))*sm(34,46,nb(L,9)))
    org,dark=org*(1-keep),dark*(1-keep)
    T,g,D,h=COL[name]; T,D=np.float32(T)**2.2,np.float32(D)**2.2
    core=(org>.9)*al; mo=(Y*core).sum()/core.sum(); core=(dark>.9)*al; md=(Y*core).sum()/(core.sum()+1e-6)
    o=T*(np.minimum(np.maximum(Y,1e-4)/mo,3)**g)[...,None]; d=D*(np.minimum(np.maximum(Y,1e-4)/md,4)**h)[...,None]
    # lo que no es mancha pierde el resto de naranjo del borde
    edge=(np.clip(nb(np.maximum(org,dark),4),0,1)*(1-keep))[...,None]; white=lin*(1-edge)+(Y[...,None]*np.float32([1.02,1,.97]))*edge
    w=np.stack([org,dark],0); r=white*(1-w.sum(0)).clip(0,1)[...,None]+o*w[0][...,None]+d*w[1][...,None]
    r=np.where(r>.7,.7+.3*np.tanh((r-.7)/.3),r).clip(0,1)**(1/2.2)
    return np.dstack([r*a,a])
if __name__=='__main__':
    bg=np.array([.80,.86,.93]); out=[]
    for n in COL:
        row=[]
        for pose in ['perfil','frente','parado','dormido']:
            im=tint(pose,n)[180:830,190:1150]; o=((im[...,:3]+bg*(1-im[...,3:]))*255).clip(0,255).astype(np.uint8); o=cv2.resize(o,(640,433),interpolation=cv2.INTER_AREA); row.append(o)
        cv2.putText(row[0],n.capitalize(),(14,36),0,1.0,(30,30,40),2); out.append(np.concatenate(row,1))
    cv2.imwrite(sys.argv[1],np.concatenate(out)[...,::-1])
