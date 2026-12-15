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
import { wordmarkSvg, mascotSvg, INK_ON_LIGHT, LIGHT_ON_INK } from '../src/brand/svg.ts';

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
@font-face{font-family:Plex;src:url(data:font/woff2;base64,${font('ibm-plex-mono-latin-400-normal.woff2')}) format('woff2')}
*{box-sizing:border-box;margin:0;padding:0}
html,body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:Archivo,sans-serif;color:#111}
.page{position:relative;overflow:hidden}
.mono{font-family:Plex,monospace;letter-spacing:.08em;text-transform:uppercase}
.cond{font-weight:800;font-stretch:66%;line-height:.92;text-transform:uppercase}
svg{display:block}
`;

const wmDark = wordmarkSvg({ palette: LIGHT_ON_INK });
const wmLight = wordmarkSvg({ palette: INK_ON_LIGHT });
const mascotDark = mascotSvg('idle', LIGHT_ON_INK, 'dot');
const mascotLight = mascotSvg('idle', INK_ON_LIGHT, 'dot');

async function qrBlock(size: string): Promise<string> {
  if (!target)
    return `<div style="width:${size};height:${size};border:0.3mm dashed #A3A3A3;display:grid;place-items:center;text-align:center" class="mono"><span style="font-size:2mm;color:#6B6A66;padding:2mm">Spazio QR<br>si genera con<br>il dominio definitivo</span></div>`;
  const svg = await QRCode.toString(target, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 0,
    color: { dark: '#111111', light: '#0000' },
  });
  return `<div style="width:${size};height:${size}">${svg.replace('<svg', '<svg width="100%" height="100%"')}</div>`;
}

const host = target ? new URL(target).host : null;

const pages: Array<{ name: string; w: number; h: number; html: () => Promise<string> }> = [
  {
    name: 'cartolina-fronte',
    w: 148,
    h: 105,
    html: async () => `<div class="page" style="width:148mm;height:105mm;background:#111;color:#F4F2ED;padding:9mm 10mm;display:grid;grid-template-rows:auto 1fr auto">
      <div class="mono" style="font-size:2.6mm;color:#A3A3A3;display:flex;justify-content:space-between"><span>Edizione 001</span><span>22.12.2026</span></div>
      <div style="align-self:center">
        <div style="width:118mm">${wmDark}</div>
        <div class="cond" style="font-size:15mm;margin-top:4mm">Di Seppia.</div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:end">
        <div class="mono" style="font-size:2.4mm;color:#A3A3A3">Ricettario di pasta · App</div>
        <div style="width:30mm">${mascotDark}</div>
      </div></div>`,
  },
  {
    name: 'cartolina-retro',
    w: 148,
    h: 105,
    html: async () => `<div class="page" style="width:148mm;height:105mm;background:#F4F2ED;padding:9mm 10mm;display:grid;grid-template-columns:1fr 34mm;gap:8mm">
      <div style="display:grid;grid-template-rows:auto 1fr auto">
        <div style="width:44mm">${wmLight}</div>
        <div style="align-self:center;font-size:4.6mm;line-height:1.35;font-weight:460">
          Seppia,<br>una pastata alla volta.<br>Il resto lo aggiungiamo noi.
        </div>
        <div class="mono" style="font-size:2.3mm;color:#4A4946;border-top:0.25mm solid #111;padding-top:2.5mm;display:flex;justify-content:space-between">
          <span>Edizione 001 — 22.12.2026</span><span>${host ?? 'indirizzo in arrivo'}</span>
        </div>
      </div>
      <div style="display:grid;align-content:end;gap:3mm">
        ${await qrBlock('34mm')}
        <div class="mono" style="font-size:2.1mm;color:#4A4946">Inquadra<br>per aprire</div>
      </div></div>`,
  },
  {
    name: 'fascetta-pasta',
    w: 300,
    h: 55,
    html: async () => `<div class="page" style="width:300mm;height:55mm;background:#F4F2ED;display:grid;grid-template-columns:70mm 1fr 70mm;align-items:center;border-top:2mm solid #111;border-bottom:2mm solid #111">
      <div style="padding-left:8mm" class="mono"><div style="font-size:2.6mm">Edizione 001</div><div style="font-size:2.6mm;color:#4A4946">22.12.2026</div></div>
      <div style="display:grid;justify-items:center;gap:2mm"><div style="width:120mm">${wmLight}</div><div class="cond" style="font-size:7mm">Di Seppia.</div></div>
      <div style="display:flex;justify-content:flex-end;padding-right:8mm"><div style="width:40mm">${mascotLight}</div></div>
      </div>`,
  },
  {
    name: 'certificato',
    w: 148,
    h: 210,
    html: async () => `<div class="page" style="width:148mm;height:210mm;background:#F4F2ED;padding:14mm 13mm;display:grid;grid-template-rows:auto auto 1fr auto;gap:8mm">
      <div class="mono" style="font-size:2.6mm;display:flex;justify-content:space-between;border-bottom:0.3mm solid #111;padding-bottom:3mm"><span>Certificato simbolico</span><span>N. 001</span></div>
      <div style="width:100mm">${wmLight}</div>
      <div style="display:grid;gap:5mm;align-content:start">
        <div class="cond" style="font-size:14mm">Proprietario:<br>Seppia.</div>
        <div style="font-size:4mm;line-height:1.45;max-width:110mm">Questo ricettario, la sua seppia e tutte le pastate che verranno appartengono a Seppia. Può cambiare le ricette, aggiungerne di nuove e decidere chi entra in cucina.</div>
        <dl class="mono" style="font-size:2.6mm;display:grid;grid-template-columns:32mm 1fr;row-gap:2mm;margin-top:4mm">
          <dt style="color:#6B6A66">Edizione</dt><dd>001</dd>
          <dt style="color:#6B6A66">Consegna</dt><dd>22.12.2026</dd>
          <dt style="color:#6B6A66">Da</dt><dd>Pietro</dd>
        </dl>
      </div>
      <div style="display:grid;gap:4mm">
        <div style="width:34mm">${mascotLight}</div>
        <div style="font-size:2.6mm;line-height:1.4;color:#4A4946;border-top:0.25mm solid #A3A3A3;padding-top:3mm">Documento simbolico, senza valore legale. Il passaggio effettivo di repository, dominio e servizi si fa con le procedure descritte nella guida di consegna.</div>
      </div></div>`,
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
