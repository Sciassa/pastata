# Genera src/assets/brand/wordmark.svg da Archivo corsivo variabile (OFL).
# Uso: python scripts/generate-wordmark.py node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-italic.woff2 "PASTATA?!" 900 104 6 src/assets/brand/wordmark.svg -16
# Richiede fonttools (pip install fonttools brotli). Dopo la generazione: fill="currentColor" e role="img" aria-label="PASTATA?!".
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
src, text, wght, wdth, skew, out = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5]), sys.argv[6]
f = TTFont(src)
inst = instantiateVariableFont(f, {"wght": wght, "wdth": wdth})
gs = inst.getGlyphSet(); cmap = inst.getBestCmap(); hmtx = inst['hmtx']
upm = inst['head'].unitsPerEm
track = float(sys.argv[7]) if len(sys.argv) > 7 else -10
x = 0; paths = []; bounds = []
import math
k = math.tan(math.radians(skew))
for i, ch in enumerate(text):
    g = cmap[ord(ch)]
    pen = SVGPathPen(gs)
    # flip Y, apply extra skew, translate x
    tp = TransformPen(pen, (1, 0, k, -1, x, 0))
    gs[g].draw(tp)
    bpen = BoundsPen(gs); gs[g].draw(TransformPen(bpen, (1, 0, k, -1, x, 0)))
    if bpen.bounds: bounds.append(bpen.bounds)
    paths.append(pen.getCommands())
    x += hmtx[g][0] + track
minx=min(b[0] for b in bounds); miny=min(b[1] for b in bounds); maxx=max(b[2] for b in bounds); maxy=max(b[3] for b in bounds)
d=' '.join(paths)
w=maxx-minx; h=maxy-miny
svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{minx:.0f} {miny:.0f} {w:.0f} {h:.0f}"><path d="{d}" fill="#E50914"/></svg>'
open(out,'w').write(svg); print(w,h, len(svg))
