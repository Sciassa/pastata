/**
 * Materiali stampabili del regalo: cartolina fronte/retro (A6), fascetta per pacco di pasta, certificato simbolico (A5).
 * Generati da HTML con gli stessi caratteri e lo stesso wordmark del sito, in PDF (vettoriale) e PNG di anteprima.
 *
 * Uso:
 *   npm run print:postcard                                        # bozza: spazio QR vuoto e dichiarato, nessun QR finto
 *   npm run print:postcard -- --url https://www.dominio.it/regalo # QR vero verso la pagina del regalo
 *   npm run print:postcard -- --url https://… --with-code         # chiede il codice e lo stampa nelle caselle
 *   npm run print:postcard -- --url https://… --message "Testo breve"
 *
 * Regole del regalo:
 * - il QR è statico e contiene SOLO l'indirizzo pubblico della pagina regalo: mai il codice, mai parametri;
 * - dopo la generazione il QR viene riletto dall'immagine stampabile e confrontato con l'indirizzo: se non torna, errore;
 * - il codice segreto, di norma, si scrive a mano nelle quattro caselle. Con --with-code viene chiesto qui
 *   (non passa dalla riga di comando, così non resta nella cronologia) e i file finiscono in private/stampa/,
 *   cartella ignorata da git: nel repository pubblico non entra mai.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { wordmarkSvg, mascotSvg, RED, WARM, INK } from './brand.mts';
import { scriptArgs } from './lib/npm-args.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = scriptArgs();
const value = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const stop = (msg: string): never => {
  console.error(`\n✖ ${msg}`);
  process.exit(1);
};

const target = value('--url');
if (argv.includes('--url') && !target) stop('Dopo --url serve l’indirizzo, per esempio https://www.dominio.it/regalo');
// Solo la pagina pubblica del regalo: niente parametri né frammenti, così nel QR non può finire un codice.
if (target && !/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+\/regalo$/.test(target))
  stop('Il QR può puntare solo alla pagina del regalo: https://dominio/regalo (minuscolo, senza parametri).');

const withCode = argv.includes('--with-code');
if (withCode && !target) stop('--with-code ha senso solo insieme a --url (la cartolina definitiva).');
const CODE_RE = /^[2-9A-HJ-NP-Z]{5}(-[2-9A-HJ-NP-Z]{5}){3}$/;
let code: string[] | null = null;
if (withCode) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const typed = await new Promise<string>((r) => rl.question('Codice regalo da stampare (quello mostrato dal pannello): ', r));
  rl.close();
  const clean = typed.trim().toUpperCase().replace(/\s+/g, '');
  if (/^TEST-/.test(clean)) stop('Questo è un codice di PROVA (inizia con TEST-): non vale sul sito vero e non va stampato.');
  if (!CODE_RE.test(clean)) stop('Il codice non ha la forma attesa (quattro gruppi di cinque caratteri). Non ho generato nulla.');
  code = clean.split('-');
}

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const message = value('--message')?.trim();
if (message !== undefined && (message.length < 3 || message.length > 110)) stop('Il messaggio deve stare tra 3 e 110 caratteri.');

// Con il codice stampato i file sono privati; senza, restano nella cartella print/ del repository.
const outDir = join(root, ...(code ? ['private', 'stampa'] : ['print']));
mkdirSync(outDir, { recursive: true });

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
const duoHero = mascotSvg('cucinano-hero'); // la stessa scena, con le fasce rosse che escono dai bordi
const seppia = mascotSvg('seppia');
const scimmia = mascotSvg('scimmia');

async function qrBlock(size: string): Promise<string> {
  if (!target)
    return `<div style="width:${size};height:${size};border:0.35mm dashed ${RED};border-radius:3mm;display:grid;place-items:center;text-align:center;background:#fff"><span class="kicker" style="font-size:1.9mm;color:#6B665F;display:block;padding:2mm;letter-spacing:.1em">Spazio QR<br>si genera con<br>il dominio definitivo</span></div>`;
  // Livello Q (recupera fino al 25% di danni: pieghe, macchie) e bordo bianco di oltre 4 moduli, nero pieno su bianco.
  const svg = await QRCode.toString(target, { type: 'svg', errorCorrectionLevel: 'Q', margin: 0, color: { dark: '#000000', light: '#FFFFFF' } });
  return `<div data-qr style="width:${size};height:${size};background:#fff;border-radius:2mm;padding:4mm">${svg.replace('<svg', '<svg width="100%" height="100%" shape-rendering="crispEdges"')}</div>`;
}

/** Quattro caselle per il codice: vuote (si scrive a mano) oppure riempite con --with-code. */
const codeBlock = () => `<div style="display:grid;gap:1.6mm">
    <div class="kicker" style="font-size:2mm;color:#46423E">Codice regalo</div>
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:1.6mm">
      ${[0, 1, 2, 3].map((i) => `<div style="height:8.5mm;background:#fff;border:0.35mm solid ${INK};border-radius:1.5mm;display:grid;place-items:center;font-weight:750;font-size:4.3mm;letter-spacing:.14em;padding-left:.14em;font-variant-numeric:tabular-nums">${code ? code[i] : ''}</div>`).join('')}
    </div>
    <div style="font-size:2.1mm;color:#46423E;font-weight:600">Inquadra il QR, entra con Google e scrivi il codice: il ricettario diventa tuo.</div>
  </div>`;

const host = target ? new URL(target).host : null;

const pages: Array<{ name: string; w: number; h: number; html: () => Promise<string> }> = [
  {
    name: 'cartolina-fronte',
    w: 148,
    h: 105,
    // La coppia occupa 96 mm (riquadro dei personaggi 770 unità su 1670: le fasce escono dalla pagina ai lati).
    html: async () => `<div class="page" style="width:148mm;height:105mm;padding:7mm 9mm">
      <div style="position:absolute;left:-95.3mm;bottom:-3mm;width:295.5mm">${duoHero}</div>
      <div class="kicker" style="font-size:2.3mm;position:relative">Edizione 001 — 22.12.2026</div>
      <div style="position:relative;width:62mm;margin-top:3.5mm">${wmRed}</div>
      <div class="it" style="position:relative;font-size:8mm;margin-top:1.5mm">DI SEPPIA.</div>
    </div>`,
  },
  {
    name: 'cartolina-retro',
    w: 148,
    h: 105,
    html: async () => `<div class="page" style="width:148mm;height:105mm;padding:8mm 9mm;display:grid;grid-template-columns:1fr 38mm;gap:7mm">
      <div style="display:grid;grid-template-rows:auto 1fr auto auto;gap:3mm">
        <div style="width:42mm">${wmRed}</div>
        <div class="it" style="align-self:center;font-size:${message ? '5' : '6'}mm;line-height:1.2">
          ${message ? esc(message) : `Seppia,<br>una pastata alla volta.<br><span style="color:${RED}">Il resto lo aggiungiamo noi.</span>`}
        </div>
        ${codeBlock()}
        <div style="font-size:2.3mm;color:#46423E;border-top:0.5mm solid ${RED};padding-top:2.2mm;display:flex;justify-content:space-between;font-weight:650">
          <span>Edizione 001 — 22.12.2026</span><span>${host ? `${host}/regalo` : 'indirizzo in arrivo'}</span>
        </div>
      </div>
      <div style="display:grid;align-content:end;justify-items:center;gap:2.5mm">
        <div style="width:22mm">${seppia}</div>
        ${await qrBlock('38mm')}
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

const browser = await chromium.launch().catch((e: unknown) => {
  if (/Executable doesn't exist|playwright install/i.test(String(e)))
    stop('Manca il browser che disegna i PDF. Esegui una volta:  npx playwright install chromium  e poi ripeti il comando.');
  throw e;
});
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

// Controllo prima della stampa: il QR si rilegge dall'immagine a 300 dpi del retro e deve dare l'indirizzo esatto.
if (target) {
  const back = pages.find((p) => p.name === 'cartolina-retro')!;
  await page.setViewportSize({ width: Math.round(back.w * 3.78), height: Math.round(back.h * 3.78) });
  await page.setContent(readFileSync(join(outDir, 'cartolina-retro.html'), 'utf8'), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const shot = await page.locator('[data-qr]').screenshot({ scale: 'device' });
  for (const side of [900, 300]) {
    const { data, info } = await sharp(shot).resize({ width: side }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const read = jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), info.width, info.height)?.data;
    if (read !== target) {
      await browser.close();
      stop(`Il QR generato non si rilegge correttamente a ${side} px (letto: ${read ?? 'niente'}). NON stampare: rilancia il comando.`);
    }
  }
  console.log(`✔ QR riletto dall'immagine (grande e piccolo): porta a ${target}`);
}
await browser.close();
console.log(`Materiali in ${code ? 'private/stampa/ (privati: contengono il codice, non finiscono su GitHub)' : 'print/'} ${target ? `con QR verso ${target}` : 'con spazio QR vuoto (nessun indirizzo indicato)'}.`);
if (target && !code) console.log('Le quattro caselle del codice sono vuote: scrivilo a mano, oppure rilancia con --with-code.');
