#!/usr/bin/env node
/**
 * Screenshot di QA del restyle sulla build demo (nessun dato personale: solo persone e foto di prova).
 * Uso: npm run build:demo && npx vite preview --mode demo --outDir dist-demo --port 4330 &  poi  node scripts/qa-restyle-shots.mjs
 * Output: docs/qa/restyle/*.webp (o la cartella in QA_OUT, es. QA_OUT=docs/qa/m3)
 */
import { chromium } from 'playwright';
import sharp from 'sharp';

const BASE = process.env.QA_BASE ?? 'http://localhost:4330/pastata/';
const OUT = process.env.QA_OUT ?? 'docs/qa/restyle';
const SLUG = 'mezze-maniche-ricotta-limone-ed-erbe-ju5g';
const VIEWPORTS = [
  [320, 568], [360, 800], [390, 844], [412, 915], [844, 390], [768, 1024], [1024, 768], [1440, 900], [1920, 1080],
];
const PAGES = [
  ['home', '/'], ['ricette', '/ricette'], ['ricetta', `/ricette/${SLUG}`], ['cucina', `/ricette/${SLUG}/cucina`],
  ['estrai', '/estrai'], ['spesa', '/spesa'], ['in-casa', '/in-casa?ing=limone&ing=tonno'], ['storia', '/la-nostra-storia'],
  ['diario', '/diario'], ['hall-of-fame', '/hall-of-fame'], ['pannello', '/admin'], ['regalo', '/regalo'], ['demo', '/demo'], ['profilo', '/profilo'], ['404', '/non-esiste'],
];

async function save(page, name, full) {
  const buf = await page.screenshot({ fullPage: full });
  const img = sharp(buf);
  const { width, height } = await img.metadata();
  // le pagine lunghe (catalogo) si tagliano: WebP ha un limite di 16383 px e basta l'inizio
  const out = height > 5000 ? img.extract({ left: 0, top: 0, width, height: 5000 }) : img;
  await out.webp({ quality: 72 }).toFile(`${OUT}/${name}.webp`);
}

const b = await chromium.launch();
const report = [];
// 0. stati vuoti con la persona appena entrata (nessun dato salvato) e due momenti "dopo": pastata salvata, fine cucina
for (const [tag, w, h] of [['m', 390, 844], ['d', 1440, 900]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  await p.goto(BASE + '#/demo');
  await p.getByRole('button', { name: 'Prova come Seppia' }).click();
  await p.waitForTimeout(4500);
  for (const [name, path] of [['vuoto-preferiti', '/ricette?raccolta=favorite'], ['vuoto-diario', '/diario'], ['vuoto-spesa', '/spesa'], ['vuoto-ricerca', '/ricette?q=zzzz']]) {
    await p.goto(BASE + '#' + path);
    await p.waitForLoadState('networkidle');
    await p.waitForTimeout(400);
    await save(p, `${tag}-${name}`, false);
  }
  await p.goto(BASE + '#/diario/nuova');
  await p.getByRole('radio', { name: 'Altra ricetta' }).click();
  await p.getByLabel('Nome della ricetta').fill('Pastata di prova (demo)');
  await p.getByRole('radio', { name: 'Non so' }).click();
  await p.getByRole('button', { name: 'Salva' }).click();
  await p.waitForURL(/#\/diario\/[^/]+$/);
  await p.waitForTimeout(600);
  await save(p, `${tag}-diario-salvata`, false);
  await p.goto(BASE + `#/ricette/${SLUG}/cucina`);
  for (let i = 0; i < 30; i++) {
    const next = p.getByRole('button', { name: /^(Si parte|Avanti|Finito)/ });
    if (await next.isDisabled()) break;
    await next.click();
  }
  await p.waitForTimeout(600);
  await save(p, `${tag}-cucina-fine`, false);
  await ctx.close();
}
// 1. home su tutti i viewport (solo schermata visibile)
for (const [w, h] of VIEWPORTS) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto(BASE + '#/');
  await p.waitForLoadState('networkidle');
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  report.push(`home ${w}x${h} overflow=${ov}`);
  await save(p, `home-${w}x${h}`, false);
  await p.close();
}
// 2. tutte le pagine, mobile e desktop, come Seppia (persona di prova) con una pastata di prova
for (const [tag, w, h] of [['m', 390, 844], ['d', 1440, 900]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  await p.goto(BASE + '#/demo');
  await p.getByRole('button', { name: 'Prova come Seppia' }).click();
  await p.waitForTimeout(300);
  // una pastata di prova, senza foto, perché diario e Hall of Fame non siano vuoti
  await p.goto(BASE + '#/diario/nuova');
  await p.getByRole('radio', { name: 'Altra ricetta' }).click();
  await p.getByLabel('Nome della ricetta').fill('Pastata di prova (demo)');
  await p.getByRole('radio', { name: 'Non so' }).click();
  await p.getByRole('button', { name: 'Salva' }).click();
  await p.waitForURL(/#\/diario\/[^/]+$/);
  await p.waitForTimeout(4500); // i toast spariscono prima delle foto
  for (const [name, path] of PAGES) {
    await p.goto(BASE + '#' + path);
    await p.waitForLoadState('networkidle');
    await p.waitForTimeout(name === 'regalo' ? 2500 : 400); // il regalo si apre con una breve sequenza
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    report.push(`${name} ${tag} overflow=${ov}`);
    await save(p, `${tag}-${name}`, true);
  }
  // tema scuro: home e ricetta
  await p.emulateMedia({ colorScheme: 'dark' });
  for (const [name, path] of [['home', '/'], ['ricetta', `/ricette/${SLUG}`]]) {
    await p.goto(BASE + '#' + path);
    await p.waitForLoadState('networkidle');
    await save(p, `${tag}-${name}-scuro`, false);
  }
  await ctx.close();
}
await b.close();
console.log(report.join('\n'));
