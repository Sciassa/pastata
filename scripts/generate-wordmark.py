# Genera src/assets/brand/wordmark.svg: il wordmark PASTATA?! del mockup approvato (milestone 03).
#
# Come è stato ottenuto: il wordmark del mockup mobile è stato tracciato e confrontato, lettera per lettera,
# con Archivo (SIL Open Font License) corsivo variabile. La combinazione più vicina è peso 900, larghezza 78,
# inclinazione aggiuntiva di 2°: sovrapposizione del 89% col riferimento, differenze di 1–2 px su 110.
# Spaziatura e larghezza di ogni lettera vengono dal mockup (tabella SPEC); i punti di ? e ! sono tondi come
# nel mockup (il carattere li ha squadrati). Il riferimento non serve per rigenerare: bastano le costanti.
#
# Uso: python scripts/generate-wordmark.py   (richiede: pip install fonttools brotli)
import math, os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.svgPathPen import SVGPathPen

ROOT = os.path.join(os.path.dirname(__file__), '..')
FONT = os.path.join(ROOT, 'node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-italic.woff2')
OUT = os.path.join(ROOT, 'src/assets/brand/wordmark.svg')
WGHT, WDTH, SKEW, SCALE = 900, 78, 2.0, 0.15443314
# lettera, scala orizzontale, x, y (linea di base) in unità del disegno
SPEC = [('P', 1.0116, 2.926, 118.0), ('A', 1.035, 82.702, 118.0), ('S', 0.9793, 174.798, 116.147),
        ('T', 0.95, 254.545, 118.0), ('A', 1.035, 321.952, 118.0), ('T', 0.95, 404.045, 118.0),
        ('A', 1.035, 471.171, 118.0), ('?', 1.0, 557.119, 118.0), ('!', 1.0, 634.684, 118.0)]
DOTS = [(593.16, 103.35, 15.98), (653.83, 103.34, 15.86)]  # punti tondi di ? e !
VIEWBOX = '3.2 8.8 686.2 110.2'

inst = instantiateVariableFont(TTFont(FONT), {'wght': WGHT, 'wdth': WDTH})
gs, cmap = inst.getGlyphSet(), inst.getBestCmap()
k = math.tan(math.radians(SKEW))
num = lambda v: f'{round(v, 2):g}'
pieces = []
for ch, sx, x, y in SPEC:
    rec = RecordingPen()
    gs[cmap[ord(ch)]].draw(TransformPen(rec, (sx * SCALE, 0, sx * SCALE * k, -SCALE, x, y)))
    contours, cur = [], []
    for op, args in rec.value:
        cur.append((op, args))
        if op in ('closePath', 'endPath'):
            contours.append(cur); cur = []
    if ch in '?!':  # via il punto del carattere (il contorno più in basso): lo sostituisce un cerchio
        lowest = max(contours, key=lambda c: sum(p[1] for _, a in c for p in a) / max(1, sum(len(a) for _, a in c)))
        contours.remove(lowest)
    for c in contours:
        pen = SVGPathPen(None, ntos=num); r = RecordingPen(); r.value = c; r.replay(pen); pieces.append(pen.getCommands())
for cx, cy, r in DOTS:
    pieces.append(f'M{num(cx - r)} {num(cy)}a{num(r)} {num(r)} 0 1 0 {num(2 * r)} 0a{num(r)} {num(r)} 0 1 0 {num(-2 * r)} 0Z')
svg = f'<svg role="img" aria-label="PASTATA?!" xmlns="http://www.w3.org/2000/svg" viewBox="{VIEWBOX}"><path d="{"".join(pieces)}" fill="currentColor"/></svg>\n'
open(OUT, 'w').write(svg)
print(OUT, len(svg), 'byte')
