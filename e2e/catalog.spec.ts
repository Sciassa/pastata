import { expect, test } from '@playwright/test';
import { fresh, loginAs, noHorizontalOverflow, SLUG } from './helpers';

test('homepage: wordmark, mascotte, link alle ricette, ricetta del giorno', async ({ page }) => {
  await fresh(page);
  await expect(page).toHaveTitle('PASTATA?!');
  await expect(page.getByRole('img', { name: /La seppia e la scimmietta cucinano/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tutte', exact: true }).first()).toBeVisible();
  await expect(page.getByText('La pastata di oggi')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Estrai una pastata' })).toBeVisible();
  await noHorizontalOverflow(page);
});

test('catalogo: ricerca, filtri combinati, URL condivisibile, reset, risultati vuoti', async ({ page, isMobile }) => {
  await fresh(page, '/ricette');
  const count = page.locator('.results-count');
  await expect(count).toContainText(/\d+ ricette/);
  // il totale si legge quando sono arrivate anche le ricette aggiunte nell'app (qui: l'esempio di Seppia)
  await expect(page.locator('.seppia-link')).toBeVisible();
  const total = Number((await count.textContent())!.match(/\d+/)![0]);

  await page.locator('#main').getByPlaceholder('Ricetta o ingrediente').fill('limone');
  await expect(page).toHaveURL(/q=limone/);
  await expect.poll(async () => Number((await count.textContent())!.match(/\d+/)![0])).toBeLessThan(total);
  await expect(page.locator('.card').first()).toBeVisible();

  // filtro tempo massimo (sheet su mobile, colonna laterale su desktop)
  if (isMobile) await page.getByRole('button', { name: /Filtri/ }).click();
  const scope = isMobile ? page.getByRole('dialog') : page.locator('.catalog__side');
  await scope.getByRole('button', { name: '20 min' }).click();
  await expect(page).toHaveURL(/minuti=20/);
  if (isMobile) await page.getByRole('button', { name: /Mostra \d+ ricett/ }).click();

  // l'URL è condivisibile: riaprendolo i filtri tornano
  const url = page.url();
  await page.goto(url);
  await expect(page.locator('#main').getByPlaceholder('Ricetta o ingrediente')).toHaveValue('limone');
  await expect(page.getByRole('button', { name: 'Rimuovi filtro ≤ 20 min' })).toBeVisible();

  // nessun risultato → stato vuoto, poi azzera
  await page.locator('#main').getByPlaceholder('Ricetta o ingrediente').fill('zzzzqqq');
  await expect(page.getByText('Nessuna ricetta con questi filtri')).toBeVisible();
  await page.getByRole('button', { name: 'Azzera filtri' }).first().click();
  await expect(count).toHaveText(`${total} ricette`);
});

test('dettaglio: porzioni dinamiche, preferiti, spesa', async ({ page }) => {
  await fresh(page, `/ricette/${SLUG}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Mezze maniche ricotta');
  const pasta = page.locator('.ing').filter({ hasText: 'mezze maniche rigate' }).locator('.ing__qty');
  await expect(pasta).toHaveText('160 g');
  await page.getByRole('button', { name: 'Una persona in più' }).click();
  await page.getByRole('button', { name: 'Una persona in più' }).click();
  await expect(page.getByText('4 persone')).toBeVisible();
  await expect(pasta).toHaveText('320 g');
  await expect(page).toHaveURL(/porzioni=4/);
  // il sale resta q.b.
  await expect(page.locator('.ing').filter({ hasText: /^q\.b\.sale$/ }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Preferita' }).click();
  await expect(page.getByRole('button', { name: 'Preferita' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Spesa' }).click();
  await page.goto('/spesa');
  await expect(page.locator('.shop-item').filter({ hasText: 'ricotta vaccina' })).toContainText('250 g');
  // spunta e aggiunta manuale
  await page.locator('.shop-item').filter({ hasText: 'ricotta vaccina' }).locator('label').click();
  await expect(page.locator('.shop-item.is-done')).toHaveCount(1);
  await page.getByLabel('Aggiungi alla lista').fill('pane');
  await page.getByRole('button', { name: 'Aggiungi', exact: true }).click();
  await expect(page.locator('.shop-item').filter({ hasText: 'pane' })).toBeVisible();
  const wa = page.getByRole('link', { name: 'WhatsApp' });
  await expect(wa).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=Spesa/);
  // nessun importo in euro, mai
  await expect(page.locator('body')).not.toContainText('€');
});

test('estrazione: casuale e con filtri impossibili', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fresh(page, '/estrai');
  await page.getByRole('button', { name: 'Estrai una pastata', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Apri la ricetta' })).toBeVisible();
  const first = await page.locator('.draw-card h2').textContent();
  await page.getByRole('button', { name: 'Estrai di nuovo' }).click();
  await expect(page.locator('.draw-card h2')).not.toHaveText(first!);

  await page.getByRole('radio', { name: /Con filtri/ }).click();
  await page.locator('.draw__filters').getByRole('button', { name: 'Mai cucinate' }).click();
  await page.locator('.draw__filters').getByRole('button', { name: 'Preferite' }).click(); // nessuna preferita
  await page.getByRole('button', { name: /Estrai/ }).first().click();
  await expect(page.getByText('Nessuna ricetta con questi filtri')).toBeVisible();
});

test('modalità cucina: passaggi, timer, uscita protetta', async ({ page }) => {
  await fresh(page, `/ricette/${SLUG}/cucina`);
  await expect(page.getByRole('heading', { level: 1, name: 'Ingredienti' })).toBeVisible();
  await page.locator('.check').first().click();
  await expect(page.locator('.check input').first()).toBeChecked();
  await page.getByRole('button', { name: /Inizia/ }).click();
  await expect(page.getByText(/Passaggio 1 di \d+/)).toBeVisible();
  const timerBtn = page.getByRole('button', { name: /Avvia timer/ });
  // avanza fino a un passaggio con timer, se c'è
  for (let i = 0; i < 8 && !(await timerBtn.isVisible()); i++) await page.getByRole('button', { name: /Avanti|Fine/ }).click();
  if (await timerBtn.isVisible()) {
    await timerBtn.click();
    await expect(page.locator('.timer__clock').first()).toHaveText(/\d\d:\d\d/);
  }
  await page.getByRole('button', { name: 'Esci dalla modalità cucina' }).click();
  await expect(page.getByRole('dialog', { name: 'Uscire dalla modalità cucina?' })).toBeVisible();
  await page.getByRole('button', { name: 'Esci', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/ricette/${SLUG}$`));
});

test('cosa abbiamo in casa: ricette compatibili ordinate', async ({ page }) => {
  await fresh(page, '/in-casa?ing=limone&ing=ricotta');
  await expect(page.locator('.match').first()).toBeVisible();
  await expect(page.locator('.match').first()).toContainText(/ingredienti/);
});

test('il vecchio indirizzo della pagina Storia porta alla home, e nessun collegamento ci punta più', async ({ page }) => {
  await fresh(page, '/la-nostra-storia');
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(page.getByRole('link', { name: 'Vai alle ricette' })).toBeVisible();
  await expect(page.locator('a[href*="storia"]')).toHaveCount(0);
});

test('nessun testo del regalo o della prima pastata nelle pagine pubbliche', async ({ page }) => {
  await fresh(page);
  for (const p of ['/', '/ricette', '/ricette/rigatoni-con-crema-di-peperoni-robiola-e-speck-vmp4', '/le-ricette-di-seppia', '/diario', '/amici', '/profilo', '/hall-of-fame', '/guida', '/privacy', '/crediti', '/regalo']) {
    await page.goto(p);
    await expect(page.locator('#main h1, #main h2').first()).toBeVisible();
    await expect(page.locator('body'), p).not.toContainText(/#001|dove tutto è iniziato|la nostra storia|prima pastata|buon natale|cartolina|dedica|il ricettario di seppia|quaderno|edizione 001|22\.12\.2026|scarta il regalo|a tavola|in cucina\?/i);
  }
});

const RETIRED = ['Ricettario originale', 'Solo spesa semplice', 'Niente sperimentali'];

test('filtri tolti: non ci sono più in catalogo ed estrazione, e quelli salvati non nascondono ricette', async ({ page, isMobile }) => {
  await fresh(page, '/ricette');
  const count = page.locator('.results-count');
  await expect(count).toHaveText(/^\d+ ricette$/);
  const all = (await count.textContent())!;
  if (isMobile) await page.getByRole('button', { name: /Filtri/ }).click();
  const scope = isMobile ? page.getByRole('dialog') : page.locator('.catalog__side');
  await expect(scope.getByRole('group', { name: 'Provenienza' }).getByRole('button')).toHaveText(['Le ricette di Seppia']);
  await expect(scope.getByRole('group', { name: 'Spesa' })).toHaveCount(0);
  for (const name of RETIRED) await expect(page.getByRole('button', { name })).toHaveCount(0);
  for (const g of ['Tempo totale massimo', 'Preferenze', 'Tipo', 'Le tue raccolte']) await expect(scope.getByRole('group', { name: g })).toBeVisible();

  // un vecchio indirizzo mostra tutto, perde i parametri tolti e tiene quelli validi
  await page.goto('/ricette?spesa=A&da=originale');
  await expect(count).toHaveText(all);
  await expect(page).toHaveURL(/\/ricette$/);
  await page.goto('/ricette?spesa=B&minuti=20');
  await expect(page).toHaveURL(/\/ricette\?minuti=20$/);

  // filtri del catalogo salvati nella scheda da una versione precedente
  await page.evaluate(() => sessionStorage.setItem('pastata:catalog-filters', 'spesa=A&da=originale'));
  await page.goto('/ricette');
  await expect(count).toHaveText(all);
  await expect(page.locator('.active-chips')).toHaveCount(0);

  // filtri dell'estrazione salvati sul dispositivo: quelli tolti si ignorano, gli altri restano
  const total = all.match(/\d+/)![0];
  const save = (f: object) => page.evaluate((v) => localStorage.setItem('pastata:draw-filters', JSON.stringify(v)), f);
  const old = { q: '', ingredients: [], costMax: null, speedMin: null, complexityMax: null, timeMax: null, availMax: 'A', from: 'originale', categories: [], diets: [], collection: null, sort: 'numero' };
  await save(old);
  await page.goto('/estrai');
  await expect(page.getByRole('radio', { name: /Tutte/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: /Con filtri/ }).click();
  await expect(page.locator('.draw__note')).toContainText(`${total} ricette incluse.`);
  for (const name of RETIRED) await expect(page.getByRole('button', { name })).toHaveCount(0);
  await expect(page.locator('.draw__filters').getByRole('button', { name: 'Azzera' })).toHaveCount(0);
  await save({ ...old, timeMax: 20 });
  await page.goto('/estrai');
  await expect(page.getByRole('radio', { name: /Con filtri/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.draw__filters').getByRole('button', { name: '20 min' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Le ricette di Seppia' }).click();
  await expect(page.getByRole('button', { name: 'Le ricette di Seppia' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('pastata:draw-filters')!)))).not.toContain('availMax');
});

test('profilo: nessuno stato tecnico; le attribuzioni stanno nella pagina Crediti', async ({ page }) => {
  await fresh(page, '/profilo');
  for (const signedIn of [false, true]) {
    if (signedIn) await loginAs(page, 'anna@example.com', null, 'Anna');
    await expect(page.getByRole('heading', { name: 'Aspetto' })).toBeVisible();
    for (const t of [/Stato del servizio/, /Database/, /anche offline$/, /Archivo/, /Open Font/, /non risponde/]) await expect(page.locator('main').getByText(t)).toHaveCount(0);
    await expect(page.locator('main').getByRole('link', { name: signedIn ? 'Informativa' : 'Privacy' })).toBeVisible();
  }
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Altre pagine' }).getByRole('link', { name: 'Crediti' }).click();
  await expect(page.getByRole('heading', { name: 'Crediti', level: 1 })).toBeVisible();
  await expect(page.locator('main')).toContainText('SIL Open Font License');
});

test('diario vuoto: illustrazione, titolo e azione, senza spiegazioni ripetute', async ({ page }) => {
  await fresh(page, '/diario');
  await loginAs(page, 'anna@example.com', null, 'Anna');
  const empty = page.locator('.state');
  await expect(empty.getByRole('heading', { name: 'Nessun ricordo' })).toBeVisible();
  await expect(empty.locator('.state__mascot')).toBeVisible();
  await expect(empty.locator('p')).toHaveCount(0);
  await expect(page.getByText('Visibile solo a te e a chi inviti.')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Nuovo ricordo' })).toHaveCount(1);
  await empty.getByRole('link', { name: 'Nuovo ricordo' }).click();
  await expect(page).toHaveURL(/\/diario\/nuova$/);
});
