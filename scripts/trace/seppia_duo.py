"""Extract the seppia from the duo reference (same drawing as the monkey), cut at CUTY."""
import sys, os; sys.path.insert(0,'.')
from tr import *
from scipy.ndimage import label, binary_fill_holes, binary_dilation, binary_opening, binary_closing
import os; U=os.environ.get('REF_DIR', 'references') + '/'  # reference non versionate: vedi README.md
S=6
a=load(U+'cucinano.png',None,S)
src=np.asarray(Image.open(U+'cucinano.png').convert('RGB')).astype(int)
PAL={'bg':(252,248,245),'white':(255,250,247),'red':(229,9,20),'ink':(39,38,37),'p1':(255,240,189),'p2':(248,200,112),'p3':(240,152,32)}
names=list(PAL); C=np.array([PAL[n] for n in names],np.float32)
lab=np.argmin(((a[...,None,:]-C[None,None])**2).sum(-1),-1)
m=lambda *ns: np.isin(lab,[names.index(n) for n in ns])
sm=lambda x,s=0.55: blur(x,S*s)>0.5
red=sm(m('red')); ink=sm(m('ink'))
H,W=red.shape; yy,xx=np.mgrid[0:H,0:W]/S
CUTY=float(os.environ.get('CUTY','300'))
sred=(src[...,0]>150)&(src[...,1]<90); SL,n=label(sred)
keep_ids=[]
for i in range(1,n+1):
    ys,xs=np.nonzero(SL==i)
    if len(xs)<60: continue
    cx=xs.mean(); border= xs.min()==0 or ys.min()==0 or xs.max()==src.shape[1]-1 or ys.max()==src.shape[0]-1
    if border or cx>440: continue
    if i==SL[200,420] : continue
    if 370<cx<470 and ys.max()<80: continue  # the three motion marks
    if xs.min()>340 and xs.max()>480: continue  # swoosh piece between the two
    keep_ids.append(i)
sel=np.isin(SL,keep_ids).repeat(S,0).repeat(S,1)
sred_up=red&binary_dilation(sel,iterations=S)
keep=yy<CUTY
row=int((CUTY-2)*S); band=sred_up[row-2*S:row+1]; xsb=np.nonzero(band.any(0))[0]
closer=sred_up.copy(); closer[row-S:row+1, xsb.min():xsb.max()+1]=True
filled=binary_fill_holes(closer)&keep
fig=binary_opening(filled,iterations=S*2)
Li,_=label(ink)
win=Li[int(260*S):int(300*S),int(270*S):int(330*S)]; ids,cnt=np.unique(win[win>0],return_counts=True)
fork=(Li==ids[np.argmax(cnt)])&keep if len(ids) else np.zeros_like(ink)
FORK=os.environ.get('FORK','1')=='1'
if FORK: fig=fig|fork
ring=int(7*S)
sil=blur(binary_dilation(fig,iterations=ring),S*1.5)>0.5
sil&=keep|(yy<CUTY+7)
ys,xs=np.nonzero(sil); x0,x1,y0,y1=xs.min(),xs.max(),ys.min(),ys.max()
print('origin_src',x0/S,y0/S)
crop=lambda z: z[y0:y1+1,x0:x1+1]
out=[]
for col,mm in (('#FFFFFF',sil),('#E50914',sred_up&fig),('#272625',fork if FORK else fork&False)):
    out.append(f'<path fill="{col}" d="{path_rel(crop(mm),S,turd=S*S*3,alphamax=1.1,opttol=0.5,q=5)}"/>')
w=(x1-x0+1)/S; h=(y1-y0+1)/S
open(sys.argv[1],'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.1f} {h:.1f}">{"".join(out)}</svg>')
print(w,h)
