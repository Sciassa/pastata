/**
 * QA visiva M09 sullo stack vero in locale (npm run dev:stack in un altro terminale):
 * 10 stati delle pagine nuove (regalo, pannello, profilo, privacy) × 8 larghezze; controlla overflow, elementi
 * fuori schermo, sezione aperta visibile, codice su una riga, errori in console. Screenshot in docs/qa/m09/.
 *   NODE_PATH=$(npm root -g) node scripts/qa-m09-shots.cjs
 */
const { chromium } = require('playwright');
const B = 'http://localhost:8788';
const WIDTHS = [320, 360, 390, 412, 430, 768, 1024, 1440];
const OUT = require('node:path').join(__dirname, '..', 'docs', 'qa', 'm09') + '/';
(async () => {
  const browser = await chromium.launch();
  const problems = [];
  const signIn = async (page, acc) => { await page.getByRole('button', { name: 'Accedi con Google' }).first().click(); await page.locator(`a[data-account="${acc}"]`).click(); };
  const mk = async () => { const c = await browser.newContext({ baseURL: B, locale: 'it-IT', viewport: { width: 412, height: 915 } }); return c; };
  const check = async (page, name, shots = [390, 1440]) => {
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: w < 768 ? 844 : 900 });
      await page.waitForTimeout(250);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 0) problems.push(`${name} @${w}: overflow ${over}px`);
      const clipped = await page.evaluate(() => [...document.querySelectorAll('main button:not(.tab), main a.btn, main input, main .gift-code, main h1, main h2')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1); }).map((e) => e.className + ':' + (e.textContent || '').slice(0, 30)));
      if (clipped.length) problems.push(`${name} @${w}: fuori schermo ${clipped.join(' | ')}`);
      const tabOff = await page.evaluate(() => { const t = document.querySelector('.tab.is-on'); if (!t) return false; const r = t.getBoundingClientRect(); return r.left < -1 || r.right > window.innerWidth + 1; });
      if (tabOff) problems.push(`${name} @${w}: la sezione aperta non è visibile nella barra`);
      const codeClip = await page.evaluate(() => { const i = document.querySelector('#gift-code'); return i && i.value.length === 23 ? i.scrollWidth - i.clientWidth : 0; });
      if (codeClip > 0) problems.push(`${name} @${w}: codice tagliato nel campo (${codeClip}px)`);
      const lines = await page.evaluate(() => { const c = document.querySelector('.gift-code'); if (!c) return 1; return Math.round(c.getBoundingClientRect().height / parseFloat(getComputedStyle(c).lineHeight)); });
      if (lines > 2) problems.push(`${name} @${w}: codice su ${lines} righe`);
      if (shots.includes(w)) await page.screenshot({ path: `${OUT}${name}-${w}.png`, fullPage: true });
    }
  };
  const watch = (page, name) => { page.on('console', (m) => { if (m.type() === 'error' && !/401|403|409|Failed to load resource/.test(m.text())) problems.push(`${name}: console ${m.text().slice(0, 160)}`); }); page.on('pageerror', (e) => problems.push(`${name}: pageerror ${e.message.slice(0, 160)}`)); };

  // Pietro: proprietario, voce #001 e codice
  const pc = await mk(); const pp = await pc.newPage(); watch(pp, 'pietro');
  await pp.goto('/admin'); await signIn(pp, 'prova-pietro'); await pp.getByRole('tab', { name: 'Regalo' }).waitFor();
  await pp.goto('/admin?tab=regalo'); await pp.getByRole('button', { name: 'Crea il codice regalo' }).click();
  const code = (await pp.getByTestId('gift-code').textContent()).trim();
  await check(pp, 'pannello-regalo-codice');
  await pp.goto('/admin?tab=dati'); await pp.getByRole('region', { name: 'Foto del diario' }).waitFor(); await check(pp, 'pannello-dati-foto');
  await pp.goto('/profilo'); await pp.getByRole('button', { name: 'Esci', exact: true }).waitFor(); await check(pp, 'profilo');

  // Ospite
  const gc = await mk(); const gp = await gc.newPage(); watch(gp, 'ospite');
  await gp.goto('/regalo'); await gp.getByRole('button', { name: 'Scarta il regalo' }).waitFor(); await check(gp, 'regalo-ospite');
  await gp.getByRole('button', { name: 'Scarta il regalo' }).click(); await gp.getByText('Primo passo: entra con Google.').waitFor(); await check(gp, 'regalo-accesso');
  await gp.goto('/privacy'); await gp.locator('h1').waitFor(); await check(gp, 'privacy');

  // Seppia
  const sc = await mk(); const sp = await sc.newPage(); watch(sp, 'seppia');
  await sp.goto('/regalo?scarta=1'); await signIn(sp, 'prova-seppia');
  const input = sp.getByLabel('Scrivi il codice della cartolina'); await input.waitFor(); await check(sp, 'regalo-codice');
  await input.fill('22222-22222-22222-22222'); await check(sp, 'regalo-codice-pieno', []); await input.fill('TEST-WWWWW-WWWWW-WWWWW-WWWWW'); await sp.getByRole('button', { name: 'Scarta', exact: true }).click(); await sp.getByRole('alert').waitFor(); await check(sp, 'regalo-codice-errato');
  await input.fill(code); await sp.getByRole('button', { name: 'Scarta', exact: true }).click(); await sp.getByText('Scartato. Questo ricettario adesso è tuo.').waitFor(); await check(sp, 'regalo-scartato');
  await sp.goto('/admin?tab=regalo'); await sp.getByText(/Regalo scartato il/).waitFor(); await check(sp, 'pannello-regalo-scartato', [390]);
  await browser.close();
  console.log(problems.length ? 'PROBLEMI:\n' + problems.join('\n') : 'QA: nessun overflow, nessun elemento fuori schermo, nessun errore in console (10 stati × 8 larghezze)');
})().catch((e) => { console.error(e); process.exit(1); });
