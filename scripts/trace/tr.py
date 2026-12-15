"""Vector tracing helpers: color masks from a reference raster -> potrace -> SVG path data."""
import numpy as np, potrace
from PIL import Image

def load(path, box=None, scale=8):
    im = Image.open(path).convert('RGB')
    if box: im = im.crop(box)
    im = im.resize((im.width*scale, im.height*scale), Image.LANCZOS)
    return np.asarray(im).astype(np.float32)

def blur(m, sigma):
    from scipy.ndimage import gaussian_filter
    return gaussian_filter(m.astype(np.float32), sigma)

def redness(a):  # how "red" a pixel is: 0 on white/grey/black, ~1 on pure red
    r,g,b = a[...,0],a[...,1],a[...,2]
    return np.clip((r - np.maximum(g,b)) / 200.0, 0, 1)

def path_d(mask, scale=8, ox=0.0, oy=0.0, turd=20, alphamax=1.0, opttol=0.2, prec=1):
    bm = potrace.Bitmap(~mask.astype(bool))
    pl = bm.trace(turdsize=turd, alphamax=alphamax, opticurve=True, opttolerance=opttol)
    f = lambda v: f"{round(v,prec):g}"
    P = lambda p: f"{f(p.x/scale+ox)} {f(p.y/scale+oy)}"
    out = []
    for c in pl:
        s = [f"M{P(c.start_point)}"]
        for seg in c.segments:
            if seg.is_corner: s.append(f"L{P(seg.c)}L{P(seg.end_point)}")
            else: s.append(f"C{P(seg.c1)} {P(seg.c2)} {P(seg.end_point)}")
        out.append(''.join(s)+'Z')
    return ''.join(out)

def contours(mask, scale=8, turd=20, alphamax=1.0, step=0.5):
    """Trace and return dense polylines (in source px units), one per potrace curve."""
    bm = potrace.Bitmap(~mask.astype(bool))
    pl = bm.trace(turdsize=turd, alphamax=alphamax, opticurve=True, opttolerance=0.2)
    res = []
    for c in pl:
        pts = []; cur = np.array([c.start_point.x, c.start_point.y])
        for seg in c.segments:
            if seg.is_corner:
                for q in (seg.c, seg.end_point):
                    q = np.array([q.x, q.y]); n = max(2, int(np.linalg.norm(q-cur)/scale/step))
                    for t in np.linspace(0,1,n,endpoint=False): pts.append(cur+(q-cur)*t)
                    cur = q
            else:
                p1=np.array([seg.c1.x,seg.c1.y]); p2=np.array([seg.c2.x,seg.c2.y]); p3=np.array([seg.end_point.x,seg.end_point.y])
                L = np.linalg.norm(p1-cur)+np.linalg.norm(p2-p1)+np.linalg.norm(p3-p2)
                n = max(3,int(L/scale/step))
                for t in np.linspace(0,1,n,endpoint=False):
                    u=1-t; pts.append(u**3*cur+3*u*u*t*p1+3*u*t*t*p2+t**3*p3)
                cur = p3
        res.append(np.array(pts)/scale)
    return res

def dp(pts, eps):
    """Douglas-Peucker on an open polyline."""
    if len(pts) < 3: return pts
    a, b = pts[0], pts[-1]; ab = b-a; L = np.linalg.norm(ab)
    if L == 0: d = np.linalg.norm(pts-a, axis=1)
    else: q = pts-a; d = np.abs(ab[0]*q[:,1]-ab[1]*q[:,0])/L
    i = int(np.argmax(d))
    if d[i] > eps:
        return np.vstack([dp(pts[:i+1], eps)[:-1], dp(pts[i:], eps)])
    return np.array([a, b])

def dp_closed(pts, eps):
    # split at the farthest pair to make two open runs
    i = int(np.argmax(np.linalg.norm(pts-pts[0],axis=1)))
    a = dp(np.vstack([pts[:i+1]]), eps); b = dp(np.vstack([pts[i:], pts[:1]]), eps)
    return np.vstack([a[:-1], b[:-1]])

def smooth_d(poly, corner_deg=40, tension=1/6, prec=2):
    """Closed polygon -> path: straight lines between corners, Catmull-Rom cubic through smooth vertices."""
    n = len(poly); P = poly
    def ang(i):
        v1 = P[i]-P[i-1]; v2 = P[(i+1)%n]-P[i]
        c = np.dot(v1,v2)/(np.linalg.norm(v1)*np.linalg.norm(v2)+1e-9)
        return np.degrees(np.arccos(np.clip(c,-1,1)))
    corner = [ang(i) > corner_deg for i in range(n)]
    f = lambda v: f"{round(float(v),prec):g}"
    pt = lambda p: f"{f(p[0])} {f(p[1])}"
    out = [f"M{pt(P[0])}"]
    for i in range(n):
        j = (i+1)%n
        if corner[i] and corner[j]:
            out.append(f"L{pt(P[j])}"); continue
        # tangent at i and j
        t_i = np.zeros(2) if corner[i] else (P[j]-P[i-1])*tension
        t_j = np.zeros(2) if corner[j] else (P[(j+1)%n]-P[i])*tension
        if corner[i]: t_i = (P[j]-P[i])*tension*0.0
        out.append(f"C{pt(P[i]+t_i)} {pt(P[j]-t_j)} {pt(P[j])}")
    return ''.join(out)+'Z'

def path_rel(mask, scale=8, turd=20, alphamax=1.0, opttol=0.2, q=10):
    """Like path_d but compact: coordinates snapped to 1/q px, relative commands, no repeated letters."""
    bm = potrace.Bitmap(~mask.astype(bool))
    pl = bm.trace(turdsize=turd, alphamax=alphamax, opticurve=True, opttolerance=opttol)
    R = lambda p: (round(p.x/scale*q), round(p.y/scale*q))
    def num(v):
        s = f"{v/q:g}"
        return s.replace('0.', '.', 1) if s.startswith('0.') else (s.replace('-0.', '-.', 1) if s.startswith('-0.') else s)
    def pair(a, b):
        return num(a[0]-b[0]) + ('' if num(a[1]-b[1]).startswith('-') else ' ') + num(a[1]-b[1])
    out = []
    for c in pl:
        cur = R(c.start_point); start = cur
        s = [f"M{num(cur[0])} {num(cur[1])}"]; last = 'M'
        for seg in c.segments:
            if seg.is_corner:
                for pt in (R(seg.c), R(seg.end_point)):
                    tok = pair(pt, cur); s.append(('l' if last != 'l' else ('' if tok.startswith('-') else ' ')) + tok); last = 'l'; cur = pt
            else:
                p1, p2, p3 = R(seg.c1), R(seg.c2), R(seg.end_point)
                toks = [pair(p1, cur), pair(p2, cur), pair(p3, cur)]
                body = ''.join((t if (i == 0 or t.startswith('-')) else ' ' + t) for i, t in enumerate(toks))
                s.append(('c' if last != 'c' else ('' if body.startswith('-') else ' ')) + body); last = 'c'; cur = p3
        out.append(''.join(s) + 'z')
    return ''.join(out)
