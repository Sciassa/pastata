import sys, os; sys.path.insert(0,'.')
from tr import *
from scipy.ndimage import label, binary_fill_holes, binary_dilation, binary_erosion, binary_opening
import os; U=os.environ.get('REF_DIR', 'references') + '/'  # reference non versionate: vedi README.md
S=6
a=load(U+'cucinano.png',None,S)
PAL={'bg':(252,248,245),'white':(255,250,247),'red':(229,9,20),'ink':(39,38,37),'p1':(255,240,189),'p2':(248,200,112),'p3':(240,152,32)}
names=list(PAL); C=np.array([PAL[n] for n in names],np.float32)
lab=np.argmin(((a[...,None,:]-C[None,None])**2).sum(-1),-1)
def m(*ns): return np.isin(lab,[names.index(n) for n in ns])
sm=lambda x,s=0.55: blur(x,S*s)>0.5
red=sm(m('red')); ink=sm(m('ink'))
L,n=label(red)
H,W=red.shape
# monkey body = the red component containing source point (650,120)
src=np.asarray(Image.open(U+'cucinano.png').convert('RGB')).astype(int)
sred=(src[...,0]>150)&(src[...,1]<90); SL,_=label(sred)
comp=(SL==SL[120,650]).repeat(S,0).repeat(S,1)
body=red&binary_dilation(comp,iterations=S)
CUTY=float(os.environ.get('CUTY','300'))
yy,xx=np.mgrid[0:H,0:W]/S
# keep region: above the cut, and outside pan/pasta zone
keep=(yy<CUTY)
row=int((CUTY-2)*S); band=body[row-2*S:row+1]
xsb=np.nonzero(band.any(0))[0]
closer=body.copy(); closer[row-S:row+1, xsb.min():xsb.max()+1]=True
filled=binary_fill_holes(closer)&keep
# fork: ink component near (520,230)
Li,ni=label(ink)
win=Li[int(200*S):int(260*S),int(470*S):int(540*S)]; ids,cnt=np.unique(win[win>0],return_counts=True)
fork=(Li==ids[np.argmax(cnt)])&(yy<CUTY+40)
inner_red=red&filled
fig=filled|fork
# close the cut: round the bottom of the figure
fig=binary_opening(fig,iterations=S*2)|fork
FORK=os.environ.get('FORK','1')=='1'
if not FORK:
    fig=binary_opening(filled,iterations=S*2)
ring=int(float(os.environ.get('RING','7'))*S)
sil=binary_dilation(fig,iterations=ring)
sil=blur(sil,S*1.5)>0.5
redl=inner_red&binary_erosion(fig,iterations=S)|(inner_red&~keep)
sil_f=blur(binary_dilation(binary_opening(fig if FORK else filled,iterations=S*2)|fork,iterations=ring),S*1.5)>0.5
ys,xs=np.nonzero(sil_f); x0,x1,y0,y1=xs.min(),xs.max(),ys.min(),ys.max()
print('origin_src',x0/S,y0/S)
crop=lambda z: z[y0:y1+1,x0:x1+1]
out=[]
for col,mm in (('#FFFFFF',sil),('#E50914',inner_red&fig),('#272625',fork if FORK else fork&False)):
    mm=crop(mm)
    out.append(f'<path fill="{col}" d="{path_rel(mm,S,turd=S*S*3,alphamax=1.1,opttol=0.5,q=5)}"/>')
w=(x1-x0+1)/S; h=(y1-y0+1)/S
open(sys.argv[1],'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.1f} {h:.1f}">{"".join(out)}</svg>')
print(w,h)
