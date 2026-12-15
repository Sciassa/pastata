"""Duo with the red swoosh bands extended beyond the left/right/top edges (for a bleeding hero)."""
import sys, os; sys.path.insert(0,'.')
from tr import *
from scipy.ndimage import binary_opening, binary_dilation
import os; U=os.environ.get('REF_DIR', 'references') + '/'  # reference non versionate: vedi README.md
S=5
EXL=int(os.environ.get('EXL','300')); EXR=int(os.environ.get('EXR','600')); TOP=int(os.environ.get('TOP','120')); EX=max(EXL,EXR)
a=load(U+'cucinano.png',None,S)
PAL={'bg':(252,248,245),'white':(255,250,247),'red':(229,9,20),'ink':(39,38,37),'p1':(255,240,189),'p2':(248,200,112),'p3':(240,152,32)}
names=list(PAL); C=np.array([PAL[k] for k in names],np.float32)
lab=np.argmin(((a[...,None,:]-C[None,None])**2).sum(-1),-1)
m=lambda *ns: np.isin(lab,[names.index(k) for k in ns])
sm=lambda x,s=0.55: blur(x,S*s)>0.5
H,W=lab.shape; EL=EXL*S; ER=EXR*S; T=TOP*S; E=EL
def canvas(mask):
    c=np.zeros((H+T,W+EL+ER),bool); c[T:,EL:EL+W]=mask; return c
red=canvas(sm(m('red')))
def runs(col):
    r=[];inr=False
    for y,v in enumerate(col):
        if v and not inr: s=y;inr=True
        if not v and inr: r.append((s,y-1));inr=False
    if inr: r.append((s,len(col)-1))
    return r
K=12*S  # fit window
def extend_side(side):
    x0 = E if side<0 else E+W-1
    xk = x0 - side*K
    for (s,e) in runs(red[:,x0]):
        if e-s < 3*S: continue
        # match the run at xk overlapping the middle
        mid=(s+e)//2
        cand=[r for r in runs(red[:,xk]) if r[0]-4*S<=mid<=r[1]+4*S]
        if not cand: continue
        s2,e2=cand[0]
        st=(s-s2)/K; se=(e-e2)/K   # change per pixel moving outward
        for i in range(1,(EL if side<0 else ER)+1):
            x=x0+side*i
            ys=int(round(s+st*i)); ye=int(round(e+se*i))
            ys=max(0,ys); ye=min(red.shape[0]-1,ye)
            if ye>ys: red[ys:ye+1,x]=True
def extend_top():
    y0=T; yk=T+K
    for (s,e) in runs(red[y0,:]):
        if e-s<3*S: continue
        mid=(s+e)//2
        cand=[r for r in runs(red[yk,:]) if r[0]-4*S<=mid<=r[1]+4*S]
        if not cand: continue
        s2,e2=cand[0]; st=(s-s2)/K; se=(e-e2)/K
        for i in range(1,T+1):
            y=y0-i; xs=int(round(s+st*i)); xe=int(round(e+se*i))
            xs=max(0,xs); xe=min(red.shape[1]-1,xe)
            if xe>xs: red[y,xs:xe+1]=True
extend_side(-1); extend_side(1); extend_top()
# the right side bands may also need extending after the top extension: run sides again on the new top rows
sil=canvas(sm(~m('bg'),0.4))|red
layers=[('#FFFFFF',sil),('#FFF0BD',canvas(sm(m('p1','p2','p3')))),('#F8C870',canvas(sm(m('p2','p3')))),('#F09820',canvas(sm(m('p3')))),('#E50914',red),('#272625',canvas(sm(m('ink'))))]
paths=[]
for col,mask in layers:
    if col!='#FFFFFF': mask=binary_dilation(mask,iterations=max(1,S//4))
    mask=binary_opening(mask,iterations=max(1,S//3))
    paths.append(f'<path fill="{col}" d="{path_rel(mask,S,turd=S*S*3,alphamax=1.1,opttol=0.6,q=5)}"/>')
w=red.shape[1]/S; h=red.shape[0]/S
open(sys.argv[1],'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}">{"".join(paths)}</svg>')
print(w,h)
