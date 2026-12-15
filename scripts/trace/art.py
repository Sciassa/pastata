"""Trace a flat-colour reference illustration into layered SVG.
usage: art.py <src> <out.svg> <mode: duo|single> [crop x0,y0,x1,y1] [S]"""
import sys; sys.path.insert(0,'.')
from tr import *
from scipy.ndimage import label, binary_dilation, binary_fill_holes
src,out,mode=sys.argv[1:4]
box=tuple(int(v) for v in sys.argv[4].split(',')) if len(sys.argv)>4 and sys.argv[4]!='-' else None
S=int(sys.argv[5]) if len(sys.argv)>5 else 6
a=load(src,box,S)
PAL={'bg':(252,248,245),'white':(255,250,247),'red':(229,9,20),'ink':(39,38,37),
     'p1':(255,240,189),'p2':(248,200,112),'p3':(240,152,32)}
if mode=='single': PAL={k:PAL[k] for k in ('bg','red')}
names=list(PAL); C=np.array([PAL[n] for n in names],np.float32)
# weighted distance (white vs bg differ only slightly: weight R and B heavier near the light end)
d=((a[...,None,:]-C[None,None])**2).sum(-1)
lab=np.argmin(d,-1)
def m(*ns): return np.isin(lab,[names.index(n) for n in ns])
def sm(mask,s=0.55): return blur(mask,S*s)>0.5
H,W=lab.shape
layers=[]
if mode=='single':
    red=sm(m('red'))
    nonred=~red; L,n=label(nonred)
    border=set(np.unique(np.r_[L[0],L[-1],L[:,0],L[:,-1]]))-{0}
    outside=np.isin(L,list(border))
    sil=sm(~outside,0.3)
    layers=[('#FFFFFF',sil),('#E50914',red)]
else:
    sil=sm(~m('bg'),0.4)
    layers=[('#FFFFFF',sil),
            ('#FFF0BD',sm(m('p1','p2','p3'))),('#F8C870',sm(m('p2','p3'))),('#F09820',sm(m('p3'))),
            ('#E50914',sm(m('red'))),('#272625',sm(m('ink')))]
sil_m=layers[0][1]; ys,xs=np.nonzero(sil_m)
pad=S
if mode=='single':
    y0,y1,x0,x1=max(0,ys.min()-pad),min(H,ys.max()+pad+1),max(0,xs.min()-pad),min(W,xs.max()+pad+1)
    layers=[(c,mm[y0:y1,x0:x1]) for c,mm in layers]; H,W=y1-y0,x1-x0
paths=[]
for col,mask in layers:
    mask=binary_dilation(mask,iterations=max(1,S//4)) if col!='#FFFFFF' else mask
    from scipy.ndimage import binary_opening
    mask=binary_opening(mask,iterations=max(1,S//3))
    dd=path_rel(mask,S,turd=S*S*3,alphamax=1.1,opttol=float(__import__("os").environ.get("OPT","0.6")),q=int(__import__("os").environ.get("Q","5")))
    paths.append(f'<path fill="{col}" d="{dd}"/>')
    print(col,len(dd))
w,h=W/S,H/S
open(out,'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}">{"".join(paths)}</svg>')
