#!/usr/bin/env node
/**
 * QA della milestone 07 sulla build demo: overflow orizzontale, errori in console, slider delle persone e
 * schede dei nuovi formati, su sei viewport. Nessun dato personale: solo la persona di prova.
 * Uso: npm run build:demo && npx vite preview --mode demo --outDir dist-demo --port 4330 &  poi  node scripts/qa-m7-shots.mjs
 * Output: docs/qa/m7/*.webp e docs/qa/m7/report.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import sharp from 'sharp';

const BASE = process.env.QA_BASE ?? 'http://localhost:4330/pastata/';
const OUT = process.env.QA_OUT ?? 'docs/qa/m7';
mkdirSync(OUT, { recursive: true });
const VIEWPORTS = [[320, 568], [360, 800], [390, 844], [412, 915], [768, 1024], [1440, 900]];
const RECIPES = {
  storica: 'mezze-maniche-ricotta-limone-ed-erbe-ju5g',
  agnolotti: 'agnolotti-del-plin-fatti-a-mano-burro-e-salvia-y0sf',
  culurgiones: 'culurgiones-ogliastrini-fatti-a-mano-78oz',
  anelletti: 'timballo-di-anelletti-siciliani-con-melanzane-e-p8hq',
  fusion: 'harak-osbao-pasta-e-lenticchie-siriana-con-09gi',
};
const PAGES = [['home', '/'], ['ricette', '/ricette'], ['guida', '/guida'], ...Object.entries(RECIPES).map(([k, s]) => [`ricetta-${k}`, `/ricette/${s}`])];

async function save(page, name, full = false) {
  const buf = await page.screenshot({ fullPage: full });
  const img = sharp(buf);
  const { width, height } = await img.metadata();
  const out = height > 5000 ? img.extract({ left: 0, top: 0, width, height: 5000 }) : img;
  await out.webp({ quality: 72 }).toFile(`${OUT}/${name}.webp`);
}

const b = await chromium.launch();
const report = { overflow: [], consoleErrors: [], slider: [], admin: null };
for (const [w, h] of VIEWPORTS) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('console', (m) => m.type() === 'error' && report.consoleErrors.push(`${w}x${h} ${m.text()}`));
  p.on('pageerror', (e) => report.consoleErrors.push(`${w}x${h} ${e.message}`));
  for (const [name, path] of PAGES) {
    await p.goto(BASE + '#' + path);
    await p.waitForLoadState('networkidle');
    await p.waitForTimeout(400);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 0) report.overflow.push(`${name} ${w}x${h}: ${over}px`);
    if ([320, 390, 1440].includes(w)) await save(p, `${name}-${w}`, name !== 'ricette');
  }
  await p.close();
}

// Slider: dosi per 1, 2, 4 persone sulla scheda storica (dosi originali per 4)
{
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(BASE + `#/ricette/${RECIPES.storica}`);
  await p.waitForLoadState('networkidle');
  const read = async () => {
    const pasta = await p.locator('.ing').filter({ hasText: 'mezze maniche' }).first().innerText();
    const people = await p.locator('.stepper__value').first().innerText();
    return { people: people.replace(/\s+/g, ' ').trim(), pasta: pasta.replace(/\s+/g, ' ').trim() };
  };
  report.slider.push(await read());
  await p.getByRole('button', { name: 'Una persona in meno' }).click();
  await p.locator('.stepper__value').first().filter({ hasText: '1 persona' }).waitFor();
  report.slider.push(await read());
  await save(p, 'slider-1-persona');
  for (const n of [2, 3, 4]) {
    await p.getByRole('button', { name: 'Una persona in più' }).click();
    await p.locator('.stepper__value').first().filter({ hasText: `${n} persone` }).waitFor();
  }
  report.slider.push(await read());
  await save(p, 'slider-4-persone');
  await p.close();
}

// Pannello: candidate in coda, come persona di prova proprietaria
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.goto(BASE + '#/demo');
  await p.getByRole('button', { name: 'Prova come Seppia' }).click();
  await p.waitForTimeout(2500);
  await p.goto(BASE + '#/admin');
  await p.getByRole('tab', { name: 'Candidate' }).click();
  await p.waitForTimeout(800);
  report.admin = { candidates: await p.locator('.queue-card').count() };
  await save(p, 'pannello-candidate', true);
  await ctx.close();
}

await b.close();
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
