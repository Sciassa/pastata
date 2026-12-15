# Tracciamento delle mascotte

Script usati una volta (milestone 03) per ricavare i vettori in `brand/parts/` dalle due illustrazioni approvate
da Pietro: la coppia che cucina (770×428) e la seppia singola (192×192). Le immagini di partenza **non sono
nel repository**: per rieseguire gli script mettile in una cartella e passala con `REF_DIR`
(`cucinano.png`, `seppia.png`).

Servono Python 3 con `potracer`, `numpy`, `scipy`, `pillow` (non sono dipendenze del progetto).

| Script | Uscita |
|---|---|
| `art.py <src> <out> duo\|single [crop] [S]` | tracciato a livelli (bianco, gialli, rosso, inchiostro) |
| `EXL=1000 duo_ext.py <out>` | `cucinano-esteso.svg`: la coppia con le fasce rosse prolungate ai lati (1000 a sinistra, 600 a destra, 120 sopra) |
| `monkey.py <out>` (`FORK=0/1`) | `scimmia.svg` / `scimmia-mano.svg` |
| `seppia_duo.py <out>` | `seppia-duo.svg` / `seppia-duo-mano.svg` |

Le pose 04–12 non sono tracciate: le compone `scripts/generate-mascots.mts` da queste parti più oggetti disegnati
in codice con lo stesso spessore di linea. Il wordmark non è tracciato: è Archivo (OFL) ricostruito da
`scripts/generate-wordmark.py`.
