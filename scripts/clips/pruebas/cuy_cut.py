import sys; sys.path.insert(0,'/home/user/pet/scripts/clips')
from cuy_fotos import cutout; import numpy as np; from PIL import Image; from multiprocessing import Pool
S='/tmp/claude-0/s/694761858780/scratchpad/'
N=['01-perfil','02-frente','03-tres-cuartos','10-paso-a']
if __name__=='__main__':
    with Pool(4) as p: R=p.map(cutout,N)
    np.save(S+'cut.npy',np.stack(R).astype(np.float32)); o=Image.new('RGB',(1344*2//1,756*2))
    for i,a in enumerate(R):
        bg=np.array([[60,70,90],[235,238,242]][i%2])/255 if i<2 else np.array([190,205,225])/255
        im=a[...,:3]*a[...,3:]+bg*(1-a[...,3:]); o.paste(Image.fromarray((im*255).astype(np.uint8)),(i%2*1344,i//2*756)); ys,xs=np.nonzero(a[...,3]>.5); print(N[i],xs.min(),xs.max(),ys.min(),ys.max())
    o.save(S+'cut.png'); o.crop((150,480,1000,756)).save(S+'cutz.png')
