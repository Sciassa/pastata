/**
 * Materiali stampabili del regalo: cartolina fronte/retro (A6), fascetta per pacco di pasta, certificato simbolico (A5).
 * Generati da HTML con gli stessi caratteri e lo stesso wordmark del sito, in PDF (vettoriale) e PNG di anteprima.
 *
 * Uso:
 *   npm run print:postcard                          # senza dominio: spazio QR vuoto e dichiarato, nessun QR finto
 *   npm run print:postcard -- --url https://dominio.it/regalo   # QR reale verso l'indirizzo definitivo
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { chromium } from 'playwright';
import { wordmarkSvg, mascotSvg, RED, WARM, INK } from './brand.mts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'print');
mkdirSync(outDir, { recursive: true });

const urlArg = process.argv.indexOf('--url');
const target = urlArg > 0 ? process.argv[urlArg + 1] : undefined;
if (target && !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[\w\-./?=&]*)?$/i.test(target))
  throw new Error('URL non valido: usa https://dominio/percorso');

const font = (f: string) => readFileSync(join(root, 'src/assets/fonts', f)).toString('base64');
const CSS = `
@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${font('archivo-latin-wdth-normal.woff2')}) format('woff2');font-weight:100 900;font-stretch:62% 125%}
@font-face{font-family:Archivo;font-style:italic;src:url(data:font/woff2;base64,${font('archivo-latin-wdth-italic.woff2')}) format('woff2');font-weight:100 900;font-stretch:62% 125%}
*{box-sizing:border-box;margin:0;padding:0}
html,body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:Archivo,sans-serif;color:${INK}}
.page{position:relative;overflow:hidden;background:${WARM}}
.kicker{font-weight:750;letter-spacing:.18em;text-transform:uppercase;display:flex;align-items:center;gap:2mm}
.kicker::before{content:'';width:5mm;height:.7mm;background:${RED}}
.it{font-style:italic;font-weight:800;line-height:.98;letter-spacing:-.01em}
.swoosh{position:absolute;pointer-events:none}
svg{display:block;width:100%;height:auto}
`;

// Stessa fascia rossa del sito (src/components/Swoosh.tsx), qui come SVG statico.
const swoosh = (style: string) =>
  `<svg class="swoosh" style="${style}" viewBox="0 0 600 520" preserveAspectRatio="none"><path d="M-40,500 C60,420 140,390 240,372 C380,345 470,250 520,90 C540,30 580,0 640,-10 L640,150 C600,180 580,250 545,330 C480,450 370,490 250,492 C150,494 60,510 -40,580 Z" fill="${RED}"/><path d="M-40,525 C60,450 150,420 245,408 C385,388 490,290 545,140 C565,85 595,50 640,35" stroke="#fff" stroke-width="4" fill="none"/></svg>`;

const wmRed = wordmarkSvg({ color: RED });
const wmWhite = wordmarkSvg({ color: '#FFFFFF' });
const duo = mascotSvg('cucinano');
const seppia = mascotSvg('seppia-cheer');
const scimmia = mascotSvg('scimmia-cheer');

async function qrBlock(size: string): Promise<string> {
  if (!target)
    return `<div style="width:${size};height:${size};border:0.35mm dashed ${RED};border-radius:3mm;display:grid;place-items:center;text-align:center;background:#fff"><span class="kicker" style="font-size:1.9mm;color:#6B665F;display:block;padding:2mm;letter-spacing:.1em">Spazio QR<br>si genera con<br>il dominio definitivo</span></div>`;
  const svg = await QRCode.toString(target, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 0,
    color: { dark: INK, light: '#0000' },
  });
  return `<div style="width:${size};height:${size};background:#fff;border-radius:3mm;padding:2.5mm">${svg.replace('<svg', '<svg width="100%" height="100%"')}</div>`;
}

const host = target ? new URL(target).host : null;

const pages: Array<{ name: string; w: number; h: number; html: () => Promise<string> }> = [
  {
    name: 'cartolina-fronte',
    w: 148,
    h: 105,
    html: async () => `<div class="page" style="width:148mm;height:105mm;padding:8mm 9mm">
      ${swoosh('right:-14mm;bottom:-10mm;width:120mm;height:90mm')}
      <div class="kicker" style="font-size:2.4mm;position:relative">Edizione 001 — 22.12.2026</div>
      <div style="position:relative;width:92mm;margin-top:5mm">${wmRed}</div>
      <div class="it" style="position:relative;font-size:11mm;margin-top:2mm">DI SEPPIA.</div>
      <div style="position:absolute;right:6mm;bottom:5mm;width:78mm">${duo}</div>
      <div style="position:absolute;left:9mm;bottom:8mm;font-size:2.6mm;line-height:1.35;color:#46423E;max-width:48mm">Il ricettario di pasta.<br>Veloci, sfiziose, da rifare insieme.</div>
    </div>`,
  },
  {
    name: 'cartolina-retro',
    w: 148,
    h: 105,
    html: async () => `<div class="page" style="width:148mm;height:105mm;padding:9mm 10mm;display:grid;grid-template-columns:1fr 36mm;gap:8mm">
      <div style="display:grid;grid-template-rows:auto 1fr auto">
        <div style="width:42mm">${wmRed}</div>
        <div class="it" style="align-self:center;font-size:6mm;line-height:1.2">
          Seppia,<br>una pastata alla volta.<br><span style="color:${RED}">Il resto lo aggiungiamo noi.</span>
        </div>
        <div style="font-size:2.3mm;color:#46423E;border-top:0.5mm solid ${RED};padding-top:2.5mm;display:flex;justify-content:space-between;font-weight:650">
          <span>Edizione 001 — 22.12.2026</span><span>${host ?? 'indirizzo in arrivo'}</span>
        </div>
      </div>
      <div style="display:grid;align-content:end;justify-items:center;gap:3mm">
        <div style="width:24mm">${seppia}</div>
        ${await qrBlock('34mm')}
        <div class="kicker" style="font-size:1.9mm;color:#46423E">Inquadra per aprire</div>
      </div></div>`,
  },
  {
    name: 'fascetta-pasta',
    w: 300,
    h: 55,
    html: async () => `<div class="page" style="width:300mm;height:55mm;background:${RED};color:#fff;display:grid;grid-template-columns:62mm 1fr 62mm;align-items:center">
      <div style="padding-left:9mm;font-weight:750;letter-spacing:.16em;text-transform:uppercase;font-size:2.6mm;line-height:1.6">Edizione 001<br>22.12.2026</div>
      <div style="display:grid;justify-items:center;gap:1.5mm"><div style="width:118mm">${wmWhite}</div><div class="it" style="font-size:7mm">DI SEPPIA.</div></div>
      <div style="display:flex;justify-content:flex-end;padding-right:6mm"><div style="width:50mm;background:${WARM};border-radius:4mm;padding:1.5mm 2mm">${duo}</div></div>
      </div>`,
  },
  {
    name: 'certificato',
    w: 148,
    h: 210,
    html: async () => `<div class="page" style="width:148mm;height:210mm;padding:14mm 13mm;display:grid;grid-template-rows:auto auto 1fr auto;gap:7mm">
      ${swoosh('left:-20mm;bottom:-14mm;width:190mm;height:95mm;opacity:.95')}
      <div class="kicker" style="font-size:2.5mm;justify-content:space-between;position:relative"><span>Certificato simbolico</span><span style="color:${RED}">N° 001</span></div>
      <div style="width:96mm;position:relative">${wmRed}</div>
      <div style="display:grid;gap:5mm;align-content:start;position:relative">
        <div class="it" style="font-size:12mm">Proprietario:<br><span style="color:${RED}">Seppia.</span></div>
        <div style="font-size:3.9mm;line-height:1.45;max-width:108mm">Questo ricettario, la sua seppia e tutte le pastate che verranno appartengono a Seppia. Può cambiare le ricette, aggiungerne di nuove e decidere chi entra in cucina.</div>
        <dl style="font-size:2.7mm;display:grid;grid-template-columns:30mm 1fr;row-gap:2mm;margin-top:3mm;font-weight:650">
          <dt style="color:#6B665F">Edizione</dt><dd>001</dd>
          <dt style="color:#6B665F">Consegna</dt><dd>22.12.2026</dd>
          <dt style="color:#6B665F">Da</dt><dd>Pietro</dd>
        </dl>
        <div style="display:flex;gap:6mm;align-items:end;margin-top:2mm"><div style="width:30mm">${seppia}</div><div style="width:26mm">${scimmia}</div></div>
      </div>
      <div style="position:relative;font-size:2.5mm;line-height:1.4;color:#fff;background:${RED};border-radius:2mm;padding:3mm">Documento simbolico, senza valore legale. Il passaggio effettivo di repository, dominio e servizi si fa con le procedure descritte nella guida di consegna.</div>
    </div>`,
  },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const p of pages) {
  const html = `<!doctype html><html lang="it"><head><meta charset="utf-8"><style>${CSS}@page{size:${p.w}mm ${p.h}mm;margin:0}</style></head><body>${await p.html()}</body></html>`;
  writeFileSync(join(outDir, `${p.name}.html`), html);
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({
    path: join(outDir, `${p.name}.pdf`),
    width: `${p.w}mm`,
    height: `${p.h}mm`,
    printBackground: true,
    pageRanges: '1',
  });
  // PNG di anteprima a ~150 dpi
  await page.setViewportSize({ width: Math.round(p.w * 3.78), height: Math.round(p.h * 3.78) });
  await page.screenshot({
    path: join(outDir, `${p.name}.png`),
    clip: { x: 0, y: 0, width: Math.round(p.w * 3.78), height: Math.round(p.h * 3.78) },
    scale: 'device',
  });
}
await browser.close();
console.log(
  `Materiali in print/ ${target ? `con QR verso ${target}` : 'con spazio QR vuoto (nessun dominio indicato)'}.`,
);
