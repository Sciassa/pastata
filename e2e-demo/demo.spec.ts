import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
// Solo le attive: le archiviate restano nel file per diario e preferiti ma non compaiono nel catalogo.
const CATALOG_SIZE = (JSON.parse(readFileSync(new URL('../data/recipes.json', import.meta.url), 'utf8')) as { recipes: Array<{ status: string }> }).recipes.filter((r) => r.status === 'active').length;

const SLUG = 'mezze-maniche-ricotta-limone-ed-erbe-ju5g';
const ORIGIN = 'http://localhost:4322';
const go = (page: Page, path = '/') => page.goto(`/pastata/#${path}`);

/** Ogni test parte da una demo vuota e registra le richieste: nessuna deve uscire dall'origine. */
async function start(page: Page, path = '/') {
  const outside: string[] = [];
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(ORIGIN) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u);
  });
  await go(page, path);
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((res) => {
      const r = indexedDB.deleteDatabase('pastata-demo');
      r.onsuccess = r.onerror = r.onblocked = () => res();
    });
  });
  await page.reload();
  return outside;
}

async function enterAs(page: Page, who: 'Seppia' | 'Pietro' | 'Ospite') {
  await go(page, '/demo');
  await page.getByRole('button', { name: `Prova come ${who}` }).click();
  await expect(page.locator('.persona.is-on')).toContainText(who);
}

async function syntheticPhoto(page: Page) {
  const png = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 480;
    const x = c.getContext('2d')!;
    x.fillStyle = '#f4c45b';
    x.fillRect(0, 0, 640, 480);
    x.fillStyle = '#e50914';
    x.fillRect(80, 80, 200, 200);
    const b: Blob = await new Promise((r) => c.toBlob((bb) => r(bb!), 'image/png'));
    return Array.from(new Uint8Array(await b.arrayBuffer()));
  });
  return { name: 'prova.png', mimeType: 'image/png', buffer: Buffer.from(png) };
}

test('demo: banner, catalogo senza Supabase, deep link e routing sotto /pastata/', async ({ page }) => {
  const outside = await start(page, `/ricette/${SLUG}`);
  await expect(page.getByRole('note')).toContainText(/Modalità demo/i);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Mezze maniche');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Mezze maniche');
  await page.getByRole('link', { name: 'Ricette' }).first().click();
  await expect(page).toHaveURL(/\/pastata\/#\/ricette$/);
  // Il ricettario originale più la ricetta di esempio della sezione «Le ricette di Seppia».
  await expect(page.locator('.results-count')).toContainText(`${CATALOG_SIZE + 1} ricette`);
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  await expect(page.locator('meta[http-equiv=Content-Security-Policy]')).toHaveAttribute('content', /connect-src 'self'/);
  expect(outside).toEqual([]);
});

test('demo: manifest e service worker con scope /pastata/', async ({ request }) => {
  const m = await (await request.get('/pastata/manifest.webmanifest')).json();
  expect(m).toMatchObject({ id: '/pastata/', scope: '/pastata/', start_url: '/pastata/', name: 'PASTATA?! demo' });
  for (const i of m.icons) expect((await request.get(i.src)).ok()).toBeTruthy();
  const sw = await (await request.get('/pastata/sw.js')).text();
  expect(sw).toContain('pastata-demo');
  expect(sw).not.toMatch(/supabase/);
});

test('demo: accesso esplicito con persona di prova, niente Google', async ({ page }) => {
  await start(page, '/diario');
  await expect(page.getByRole('button', { name: /Accedi con Google/ })).toHaveCount(0);
  await page.locator('main').getByRole('link', { name: 'Entra nella versione demo' }).click();
  await page.getByRole('button', { name: 'Prova come Seppia' }).click();
  await expect(page).toHaveURL(/#\/diario$/);
  await expect(page.getByRole('heading', { name: 'Il tuo diario' })).toBeVisible();
  await expect(page.getByRole('note')).toContainText('Sei Seppia');
});

test('demo: diario con foto sintetica, persiste dopo il refresh, modifica ed eliminazione', async ({ page }) => {
  const outside = await start(page);
  await enterAs(page, 'Seppia');
  await go(page, '/diario/nuova');
  await expect(page.getByText(/le foto restano solo in questo browser/)).toBeVisible();
  await page.getByRole('radio', { name: 'Altra ricetta' }).click();
  await page.getByLabel('Nome della ricetta').fill('Pasta di prova demo');
  await page.getByRole('radio', { name: 'Non so' }).click();
  await page.locator('input[type=file]').first().setInputFiles(await syntheticPhoto(page));
  await expect(page.getByText(/Pronta · \d+ KB/)).toBeVisible();
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page).toHaveURL(/#\/diario\/[^/]+$/);
  await expect(page.getByRole('heading', { name: 'Pasta di prova demo' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Pastata registrata.' })).toBeVisible();
  await expect(page.locator('.entry__photo img')).toHaveCount(1);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Pasta di prova demo' })).toBeVisible();
  await expect(page.getByText('Pastata registrata.')).toHaveCount(0);
  const img = page.locator('.entry__photo img');
  await expect(img).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);

  await page.getByRole('link', { name: 'Modifica' }).click();
  await page.getByLabel('Note').fill('Nota della demo.');
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page).toHaveURL(/#\/diario\/[^/]+$/);
  await expect(page.getByText('Nota della demo.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Nota della demo.')).toBeVisible();

  await page.getByRole('button', { name: 'Elimina', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Elimina' }).click();
  await expect(page.getByText('Ancora nessuna pastata registrata')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Ancora nessuna pastata registrata')).toBeVisible();
  expect(outside).toEqual([]);
});

test('demo: ogni persona ha il suo diario; amici e ricordi condivisi funzionano tra le persone di prova', async ({ page }) => {
  const outside = await start(page);
  // Seppia e Pietro sono già amici; l'ospite non è amico di nessuno.
  await enterAs(page, 'Seppia');
  await go(page, '/diario/nuova');
  await page.getByRole('radio', { name: 'Altra ricetta' }).click();
  await page.getByLabel('Nome della ricetta').fill('Privata di Seppia');
  await page.getByRole('radio', { name: 'Non so' }).click();
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByRole('heading', { name: 'Privata di Seppia' })).toBeVisible();
  await go(page, '/diario/nuova');
  await page.getByRole('radio', { name: 'Altra ricetta' }).click();
  await page.getByLabel('Nome della ricetta').fill('Condivisa con Pietro');
  await page.getByRole('radio', { name: 'Non so' }).click();
  await page.locator('.friend-chip', { hasText: 'Pietro' }).click();
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByRole('heading', { name: 'Condivisa con Pietro' })).toBeVisible();
  await expect(page.locator('.memory__person')).toContainText('invito in attesa');

  // Pietro: vede solo l'invito; accetta e ritrova quel ricordo, non l'altro.
  await enterAs(page, 'Pietro');
  await go(page, '/diario');
  await expect(page.locator('.album__item')).toHaveCount(0);
  await expect(page.locator('.invite')).toContainText('Condivisa con Pietro');
  await page.locator('.invite').getByRole('button', { name: 'Accetta' }).click();
  await expect(page.locator('.album__item')).toHaveCount(1);
  await expect(page.locator('.album__item')).toContainText('di @seppia');
  await expect(page.locator('body')).not.toContainText('Privata di Seppia');
  await page.reload();
  await expect(page.locator('.album__item')).toHaveCount(1);

  // L'ospite ha un account qualsiasi: diario vuoto, nessun amico; trova Seppia solo con lo username esatto.
  await enterAs(page, 'Ospite');
  await go(page, '/diario');
  await expect(page.getByText('Ancora nessuna pastata registrata')).toBeVisible();
  await go(page, '/amici');
  await expect(page.getByText('Qui non c’è ancora nessuno.')).toBeVisible();
  await page.getByLabel('Username esatto').fill('seppia');
  await page.getByRole('button', { name: 'Cerca' }).click();
  await page.locator('.person-card').getByRole('button', { name: "Chiedi l'amicizia" }).click();
  await expect(page.locator('.person-card')).toContainText('Richiesta inviata');
  await enterAs(page, 'Seppia');
  await go(page, '/notifiche');
  await expect(page.locator('.notif.is-unread').first()).toBeVisible();
  await expect(page.locator('.notif-list')).toContainText("Ospite ti ha chiesto l'amicizia");
  expect(outside).toEqual([]);
});

test('demo: modifica e archiviazione di una ricetta restano dopo il refresh', async ({ page }) => {
  await start(page);
  await enterAs(page, 'Seppia');
  await go(page, '/admin');
  const first = page.locator('.admin-row').first();
  await first.getByRole('link', { name: /^Modifica/ }).click();
  await page.getByRole('button', { name: /Avanti/ }).click();
  await page.getByLabel('Titolo', { exact: true }).fill('Ricetta ritoccata nella demo');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: /Avanti/ }).click();
  await page.getByRole('button', { name: 'Salva ricetta' }).click();
  await expect(page).toHaveURL(/#\/ricette\/[^/]+$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Ricetta ritoccata nella demo' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Ricetta ritoccata nella demo' })).toBeVisible();

  await go(page, '/admin');
  await page.locator('.admin-row').first().getByRole('button', { name: /^Archivia/ }).click();
  await expect(page.getByText(/^Archiviata/)).toBeVisible();
  await go(page, '/ricette');
  await page.reload();
  await page.getByPlaceholder('Ricetta o ingrediente').fill('Ricetta ritoccata');
  await expect(page.locator('.card__title', { hasText: 'Ricetta ritoccata' })).toHaveCount(0);
  await expect(page.locator('.results-count')).toContainText('0 ricette');
});

test('demo: preferiti persistenti senza persona', async ({ page }) => {
  await start(page, `/ricette/${SLUG}`);
  await page.getByRole('button', { name: 'Preferita' }).click();
  await expect(page.getByRole('button', { name: 'Preferita' })).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Preferita' })).toHaveAttribute('aria-pressed', 'true');
});

test('demo: esportazione, azzeramento con conferma, importazione controllata', async ({ page }) => {
  await start(page);
  await enterAs(page, 'Seppia');
  await go(page, '/diario/nuova');
  await page.getByRole('radio', { name: 'Altra ricetta' }).click();
  await page.getByLabel('Nome della ricetta').fill('Da esportare');
  await page.getByRole('radio', { name: 'Non so' }).click();
  await page.locator('input[type=file]').first().setInputFiles(await syntheticPhoto(page));
  await expect(page.getByText(/Pronta · \d+ KB/)).toBeVisible();
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByRole('heading', { name: 'Da esportare' })).toBeVisible();

  await go(page, '/demo');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Scarica' }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/^pastata-demo-\d{4}-\d{2}-\d{2}\.json$/);
  const path = await file.path();
  const json = JSON.parse(readFileSync(path, 'utf8'));
  expect(json.format).toBe('pastata-demo-export');
  expect(json.photos).toHaveLength(1);
  expect(JSON.stringify(json)).not.toMatch(/demo-seppia@|members|invites/);

  // azzeramento: serve la conferma
  await page.getByRole('button', { name: 'Azzera' }).click();
  await page.getByRole('button', { name: 'Annulla' }).click();
  await page.getByRole('button', { name: 'Azzera' }).click();
  const resetDone = page.waitForEvent('load');
  await page.getByRole('button', { name: 'Sì, cancella tutto' }).click();
  await resetDone;
  await expect(page.getByRole('button', { name: 'Prova come Seppia' })).toBeVisible();
  await enterAs(page, 'Seppia');
  await go(page, '/diario');
  await expect(page.getByText('Ancora nessuna pastata registrata')).toBeVisible();

  // file sbagliato: rifiutato, niente cambia
  await go(page, '/demo');
  await page.locator('input[type=file]').setInputFiles({ name: 'altro.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"altro"}') });
  await page.getByRole('button', { name: 'Sì, sostituisci' }).click();
  await expect(page.getByText(/non è un'esportazione della demo/)).toBeVisible();

  // importazione del file vero
  await page.locator('input[type=file]').setInputFiles(path);
  const reloaded = page.waitForEvent('load');
  await page.getByRole('button', { name: 'Sì, sostituisci' }).click();
  await reloaded;
  await go(page, '/diario');
  await expect(page.getByText('Da esportare')).toBeVisible();
});

test('demo: offline dopo la prima visita', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium');
  await go(page, '/');
  await page.evaluate(async () => Boolean((await navigator.serviceWorker.ready).active));
  await page.reload();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.goto(`/pastata/#/ricette/${SLUG}`);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Mezze maniche');
  await context.setOffline(false);
});

test('demo: nessun overflow orizzontale nelle pagine principali', async ({ page }) => {
  await start(page);
  for (const p of ['/', '/ricette', `/ricette/${SLUG}`, '/estrai', '/diario', '/demo', '/la-nostra-storia', '/profilo', '/le-ricette-di-seppia', '/ricette/spaghetti-aglio-olio-e-peperoncino-esempio']) {
    await go(page, p);
    await page.waitForLoadState('networkidle');
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(ov, p).toBeLessThanOrEqual(0);
  }
});

test('demo: le ricette di Seppia. Esempio per tutti; Seppia scrive, riordina senza AI e pubblica; resta dopo il refresh', async ({ page }) => {
  const outside = await start(page, '/le-ricette-di-seppia');
  // senza persona: si legge, non si scrive
  await expect(page.getByRole('heading', { level: 1, name: 'Le ricette di Seppia' })).toBeVisible();
  await expect(page.locator('.card')).toHaveCount(1);
  await expect(page.locator('.card .seppia-badge')).toBeVisible();
  await expect(page.getByRole('link', { name: /Scrivi una ricetta/ })).toHaveCount(0);

  // Pietro (collaboratore) non può scrivere nella sezione
  await enterAs(page, 'Pietro');
  await go(page, '/le-ricette-di-seppia/nuova');
  await expect(page.getByRole('heading', { name: 'Questa parte è solo di Seppia' })).toBeVisible();

  // Seppia sì
  await enterAs(page, 'Seppia');
  await go(page, '/le-ricette-di-seppia');
  await page.getByRole('link', { name: /Scrivi una ricetta/ }).click();
  await page.getByLabel('Come si chiama').fill('Pennette della demo');
  await page.getByLabel('In due righe').fill('Una prova fatta nella demo, salvata solo in questo browser.');
  await page.getByLabel('Formato di pasta').selectOption('penne');
  await page.getByRole('button', { name: 'Avanti' }).click();
  for (const [i, name, qty, unit, group] of [
    [0, 'pennette', '180', 'g', 'pasta'],
    [1, 'passata di pomodoro', '250', 'g', 'condimento'],
    [2, 'basilico', null, 'qb', 'guarnizione'],
  ] as const) {
    await page.getByRole('button', { name: 'Ingrediente', exact: true }).click();
    const row = page.locator('.edit-row').nth(i);
    await row.getByLabel('Ingrediente', { exact: true }).fill(name);
    await row.getByLabel('Unità').selectOption(unit);
    if (qty) await row.getByLabel('Quantità').fill(qty);
    await row.getByLabel('Gruppo').selectOption(group);
  }
  await page.getByRole('button', { name: 'Avanti' }).click();
  await page.getByRole('textbox', { name: 'Racconta come la prepari' }).fill('scaldo la passata in padella per 10 minuti. intanto cuocio le pennette, le scolo e le metto nel sugo. alla fine il basilico');
  await page.getByRole('button', { name: /Riscrivi in stile PASTATA/ }).click();
  const proposal = page.getByLabel('Proposta di riscrittura');
  // nella demo non c'è nessun modello: lo dice, e non lo fa passare per una riscrittura
  await expect(proposal.getByRole('heading', { name: 'Riordino automatico' })).toBeVisible();
  await expect(proposal).toContainText('Nella versione demo l’aiutante non c’è');
  await expect(proposal.getByRole('heading', { name: 'La proposta' })).toHaveCount(0);
  await proposal.getByRole('button', { name: 'Usa questa versione' }).click();
  await expect(page.getByLabel('Passaggio 1', { exact: true })).toHaveValue(/passata/);
  await page.getByRole('button', { name: 'Avanti' }).click();
  await page.getByLabel('Preparazione (min)').fill('2');
  await page.getByLabel('Cottura (min)').fill('12');
  await page.getByRole('group', { name: 'Quanto costa' }).getByRole('radio', { name: /^1/ }).click();
  await page.getByRole('group', { name: 'Quanto è difficile' }).getByRole('radio', { name: /^1/ }).click();
  await page.getByRole('button', { name: 'Avanti' }).click();
  await page.getByRole('button', { name: 'Usa la proposta' }).click();
  await page.getByRole('button', { name: 'Avanti' }).click();
  await expect(page.locator('.save-badge')).toHaveText(/Salvata/, { timeout: 10_000 });
  await page.getByRole('button', { name: 'Pubblica la ricetta' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Pennette della demo/);
  await expect(page.locator('.seppia-origin')).toContainText('Ricetta originale di Seppia');

  // resta dopo il refresh, e la vede anche chi non ha scelto una persona
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Pennette della demo/);
  await go(page, '/demo');
  await page.getByRole('button', { name: 'Esci dalla persona di prova' }).click();
  await go(page, '/le-ricette-di-seppia');
  await expect(page.locator('.card')).toHaveCount(2);
  await expect(page.getByRole('link', { name: /Scrivi una ricetta/ })).toHaveCount(0);
  expect(outside).toEqual([]); // nessuna richiesta fuori dal sito: la demo non parla con nessun servizio
});
