import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * La storia del regalo, dall'inizio alla fine, sullo stack vero in locale (Worker + D1 + KV):
 * Pietro entra come primo proprietario, prepara la Pastata #001 con una foto e crea il codice;
 * Seppia apre /regalo, entra con il suo account, scarta e diventa proprietario; Pietro resta collaboratore.
 * L'accesso passa dal provider finto (stesso protocollo di Google), mai da Google vero.
 */
test.describe.configure({ mode: 'serial' });

let pietro: BrowserContext;
let seppia: BrowserContext;
let code = '';
let photoUrl = '';

async function signIn(page: Page, account: string) {
  await page.getByRole('button', { name: 'Accedi con Google' }).first().click();
  await page.locator(`a[data-account="${account}"]`).click();
}

async function ctx(browser: Browser) {
  return browser.newContext({ baseURL: 'http://localhost:8788', locale: 'it-IT', timezoneId: 'Europe/Rome', viewport: { width: 412, height: 915 } });
}

test.beforeAll(async ({ browser }) => {
  pietro = await ctx(browser);
  seppia = await ctx(browser);
});
test.afterAll(async () => {
  await pietro.close();
  await seppia.close();
});

test('ospite: il sito pubblico si apre, il diario chiede l’accesso, l’API non dà nulla', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Vai alle ricette' })).toBeVisible();
  await page.goto('/diario');
  await expect(page.getByRole('heading', { name: "Per il diario serve l'accesso" })).toBeVisible();
  for (const path of ['/api/diary', '/api/members', '/api/storage', '/api/admin/gift', '/api/photos/00000000-0000-4000-8000-000000000000'])
    expect((await request.get(path)).status(), path).toBe(401);
  const health = await (await request.get('/api/health')).json();
  expect(health).toMatchObject({ ok: true, environment: 'local' });
});

test('accesso annullato: si torna al sito senza sessione', async ({ page }) => {
  await page.goto('/diario');
  await page.getByRole('button', { name: 'Accedi con Google' }).first().click();
  await page.locator('a[data-account="annulla"]').click();
  await expect(page).toHaveURL(/localhost:8788/);
  expect((await page.request.get('/api/me').then((r) => r.json())).user).toBeNull();
});

test('account qualunque: entra ma resta fuori dal diario', async ({ browser }) => {
  const c = await ctx(browser);
  const page = await c.newPage();
  await page.goto('/diario');
  await signIn(page, 'prova-estraneo');
  await expect(page.getByRole('heading', { name: 'Questo account non è invitato' })).toBeVisible();
  expect((await page.request.get('/api/diary')).status()).toBe(403);
  const cookies = await c.cookies();
  const session = cookies.find((k) => k.name.endsWith('pastata_session'));
  expect(session).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
  // nessun token nel browser: né localStorage né sessionStorage contengono credenziali
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toMatch(/eyJ|access_token|id_token|refresh/i);
  await c.close();
});

test('Pietro: primo proprietario grazie all’invito del bootstrap', async () => {
  const page = await pietro.newPage();
  await page.goto('/admin');
  await signIn(page, 'prova-pietro');
  await expect(page.getByRole('tab', { name: 'Regalo' })).toBeVisible();
  const me = await page.request.get('/api/me').then((r) => r.json());
  expect(me).toMatchObject({ role: 'owner', user: { email: 'pietro@example.test' } });
  await page.close();
});

test('Pietro: registra la Pastata #001 con una foto, compressa e privata', async ({ request }) => {
  const page = await pietro.newPage();
  await page.goto('/diario');
  await page.getByRole('link', { name: 'Nuova pastata' }).click();
  await page.getByRole('radio', { name: 'Altra ricetta' }).click();
  await page.getByLabel('Nome della ricetta').fill('Crema di peperoni, speck croccante e robiola');
  await page.getByRole('radio', { name: 'Non so' }).click();
  const png = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 2400;
    c.height = 1800;
    const x = c.getContext('2d')!;
    for (let i = 0; i < 400; i++) {
      x.fillStyle = `hsl(${(i * 37) % 360} 70% ${30 + (i % 40)}%)`;
      x.fillRect((i * 97) % 2400, (i * 53) % 1800, 260, 200);
    }
    const b: Blob = await new Promise((r) => c.toBlob((bb: Blob | null) => r(bb!), 'image/png'));
    return Array.from(new Uint8Array(await b.arrayBuffer()));
  });
  await page.locator('input[type=file]').first().setInputFiles({ name: 'pastata.png', mimeType: 'image/png', buffer: Buffer.from(png) });
  await expect(page.getByText(/Pronta · \d+ KB/)).toBeVisible();
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByRole('heading', { name: 'Crema di peperoni, speck croccante e robiola' })).toBeVisible();
  const img = page.locator('.entry__photo img');
  await expect(img).toHaveCount(1);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  photoUrl = new URL((await img.getAttribute('src'))!, 'http://localhost:8788').pathname;
  expect(photoUrl).toMatch(/^\/api\/photos\/[0-9a-f-]{36}$/);

  // la foto esiste solo per chi è dentro: lato server è WebP o JPEG, piccola, senza cache condivisa
  const mine = await page.request.get(photoUrl);
  expect(mine.status()).toBe(200);
  expect(mine.headers()['content-type']).toMatch(/^image\/(webp|jpeg)$/);
  expect(mine.headers()['cache-control']).toContain('private');
  const bytes = await mine.body();
  expect(bytes.length).toBeLessThanOrEqual(512_000);
  expect(Math.max(...(await page.evaluate(async (u) => {
    const b = await createImageBitmap(await (await fetch(u)).blob());
    return [b.width, b.height];
  }, photoUrl)))).toBeLessThanOrEqual(1920);
  expect((await request.get(photoUrl)).status()).toBe(401);
  await page.close();
});

test('Pietro: crea il codice regalo, che si vede una volta sola', async () => {
  const page = await pietro.newPage();
  await page.goto('/admin?tab=regalo');
  await page.getByRole('button', { name: 'Crea il codice regalo' }).click();
  code = ((await page.getByTestId('gift-code').textContent()) ?? '').trim();
  expect(code).toMatch(/^TEST-[2-9A-HJ-NP-Z]{5}(-[2-9A-HJ-NP-Z]{5}){3}$/);
  await page.reload();
  await expect(page.getByText(/C’è un codice valido/)).toBeVisible();
  await expect(page.getByTestId('gift-code')).toHaveCount(0);
  // chi ha creato il codice non può usarlo per sé
  const r = await page.request.post('/api/gift/redeem', { data: { code }, headers: { 'x-pastata': '1', origin: 'http://localhost:8788' } });
  expect(r.status()).toBe(409);
  await page.close();
});

const WRITE = { 'x-pastata': '1', origin: 'http://localhost:8788' };
const EXAMPLE = 'spaghetti-aglio-olio-e-peperoncino-esempio';

test('prima del regalo: nella sezione di Seppia c’è solo l’esempio e nessuno può scriverci, nemmeno il proprietario', async ({ browser }) => {
  const page = await pietro.newPage();
  const me = await page.request.get('/api/me').then((r) => r.json());
  expect(me).toMatchObject({ role: 'owner', seppia: false });
  expect((await page.request.get('/api/seppia/recipes')).status()).toBe(403);
  expect((await page.request.post('/api/seppia/recipes', { data: { draft: {}, originalText: '' }, headers: WRITE })).status()).toBe(403);
  // nemmeno passando dalle API generiche del catalogo
  expect((await page.request.put(`/api/catalog/recipes/${EXAMPLE}`, { data: { status: 'deleted', origin: 'custom', data: null }, headers: WRITE })).status()).toBe(403);
  await page.goto('/le-ricette-di-seppia');
  await expect(page.locator('.card')).toHaveCount(1);
  await expect(page.getByRole('link', { name: /Scrivi una ricetta/ })).toHaveCount(0);
  await page.close();
  // chi non ha fatto l'accesso la legge
  const guest = await ctx(browser);
  const g = await guest.newPage();
  await g.goto(`/ricette/${EXAMPLE}`);
  await expect(g.locator('.seppia-origin')).toContainText('Una ricetta di esempio');
  await guest.close();
});

test('Seppia: apre il regalo, entra, sbaglia il codice, poi scarta e diventa proprietario', async () => {
  const page = await seppia.newPage();
  await page.goto('/regalo');
  await expect(page.getByText('Buon Natale.')).toBeVisible();
  // il codice non sta nella pagina né nell'indirizzo
  expect(await page.content()).not.toContain(code);
  await page.getByRole('button', { name: 'Scarta il regalo' }).click();
  await expect(page.getByText('Primo passo: entra con Google.')).toBeVisible();
  await signIn(page, 'prova-seppia');
  await expect(page).toHaveURL(/\/regalo\?scarta=1/);
  const input = page.getByLabel('Scrivi il codice della cartolina');
  await input.fill('test-22222-22222-22222-22222');
  await page.getByRole('button', { name: 'Scarta', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  expect((await page.request.get('/api/me').then((r) => r.json())).role).toBeNull();

  await input.fill(code.toLowerCase().replaceAll('-', ' '));
  await page.getByRole('button', { name: 'Scarta', exact: true }).click();
  await expect(page.getByText('Scartato. Questo ricettario adesso è tuo.')).toBeVisible();
  await expect(page.getByText('Mettila sulla schermata Home')).toBeVisible();
  expect(page.url()).not.toContain(code);
  expect((await page.request.get('/api/me').then((r) => r.json())).role).toBe('owner');

  // il diario preparato da Pietro è lì, con la foto
  await page.goto('/diario');
  await page.getByRole('link', { name: /Pastata #001 Crema di peperoni/ }).click();
  const img = page.locator('.entry__photo img');
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  expect((await page.request.get(photoUrl)).status()).toBe(200);
  await page.goto('/admin?tab=regalo');
  await expect(page.getByText(/Regalo scartato il/)).toBeVisible();
  await page.close();
});

test('Pietro: ora è collaboratore, vede il diario ma non il pannello', async () => {
  const page = await pietro.newPage();
  expect((await page.request.get('/api/me').then((r) => r.json())).role).toBe('collaborator');
  expect((await page.request.get('/api/admin/gift')).status()).toBe(403);
  expect((await page.request.get('/api/diary')).status()).toBe(200);
  await page.goto('/admin');
  await expect(page.getByText('Il pannello è della proprietaria')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Regalo' })).toHaveCount(0);
  await page.close();
});

test('Seppia: scrive una ricetta nella sua sezione e la pubblica; tutti la leggono, solo Seppia la modifica', async ({ browser }) => {
  const page = await seppia.newPage();
  expect((await page.request.get('/api/me').then((r) => r.json())).seppia).toBe(true);
  await page.goto('/le-ricette-di-seppia');
  await page.getByRole('link', { name: /Scrivi una ricetta/ }).click();
  await page.getByLabel('Come si chiama').fill('Fusilli del collaudo');
  await page.getByLabel('In due righe').fill('Una prova sullo stack vero: pomodoro e basilico.');
  await page.getByLabel('Formato di pasta').selectOption('fusilli');
  await page.getByRole('button', { name: 'Avanti' }).click();
  for (const [i, name, qty, unit, group] of [
    [0, 'fusilli', '180', 'g', 'pasta'],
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
  await page.getByRole('textbox', { name: 'Racconta come la prepari' }).fill('scaldo la passata in padella per 10 minuti. intanto cuocio i fusilli, li scolo e li metto nel sugo. alla fine il basilico');
  await page.getByRole('button', { name: /Riscrivi in stile PASTATA/ }).click();
  // In locale Workers AI non è collegato: il sito lo dice e propone il riordino, senza fingere una riscrittura.
  const proposal = page.getByLabel('Proposta di riscrittura');
  await expect(proposal.getByRole('heading', { name: 'Riordino automatico' })).toBeVisible();
  await expect(proposal).toContainText('Oggi il nostro aiutante è in pausa');
  await proposal.getByRole('button', { name: 'Usa questa versione' }).click();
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
  await expect(page).toHaveURL(/\/ricette\/fusilli-del-collaudo-/);
  await expect(page.locator('.seppia-origin')).toContainText('Ricetta originale di Seppia');
  const slug = new URL(page.url()).pathname.split('/').pop()!;
  const list = await page.request.get('/api/seppia/recipes').then((r) => r.json());
  const mine = (list as Array<{ id: string; title: string; rev: number }>).find((x) => x.title === 'Fusilli del collaudo')!;
  await page.close();

  // senza accesso: si vede subito, senza nessuna pubblicazione del sito; il racconto e le bozze no
  const guest = await ctx(browser);
  const g = await guest.newPage();
  await g.goto('/le-ricette-di-seppia');
  await expect(g.locator('.card')).toHaveCount(2);
  await g.goto(`/ricette/${slug}`);
  await expect(g.getByRole('heading', { level: 1 })).toHaveText('Fusilli del collaudo');
  const rows = await g.request.get('/api/catalog/rows').then((r) => r.text());
  expect(rows).toContain('Fusilli del collaudo');
  expect(rows).not.toContain('scaldo la passata');
  expect(rows).not.toMatch(/prova-seppia|@/);
  expect((await g.request.get(`/api/seppia/recipes/${mine.id}`)).status()).toBe(401);
  await guest.close();

  // Pietro, collaboratore: la legge ma non può modificarla, archiviarla, eliminarla né usare la riscrittura
  const p = await pietro.newPage();
  expect((await p.request.get('/api/me').then((r) => r.json())).seppia).toBe(false);
  expect((await p.request.get(`/api/seppia/recipes/${mine.id}`)).status()).toBe(403);
  expect((await p.request.post(`/api/seppia/recipes/${mine.id}/status`, { data: { baseRev: mine.rev, status: 'deleted' }, headers: WRITE })).status()).toBe(403);
  expect((await p.request.post('/api/seppia/recipes/rewrite', { data: { id: mine.id, text: 'cuocio la pasta e la condisco con il sugo' }, headers: WRITE })).status()).toBe(403);
  expect((await p.request.put(`/api/catalog/recipes/${mine.id}`, { data: { status: 'deleted', origin: 'custom', data: null }, headers: WRITE })).status()).toBe(403);
  await p.goto(`/ricette/${slug}`);
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Fusilli del collaudo');
  await expect(p.getByRole('link', { name: /Modifica/ })).toHaveCount(0);
  await p.close();
});

test('il codice non vale una seconda volta, per nessuno', async ({ browser }) => {
  const c = await ctx(browser);
  const page = await c.newPage();
  await page.goto('/diario');
  await signIn(page, 'prova-amica');
  await expect(page.getByRole('heading', { name: 'Questo account non è invitato' })).toBeVisible();
  // la pagina del regalo non propone più di scartare…
  await page.goto('/regalo?scarta=1');
  await expect(page.getByRole('button', { name: 'Apri il ricettario' })).toBeVisible();
  await expect(page.getByLabel('Scrivi il codice della cartolina')).toHaveCount(0);
  // …e il server rifiuta comunque il codice già usato
  const r = await page.request.post('/api/gift/redeem', { data: { code }, headers: { 'x-pastata': '1', origin: 'http://localhost:8788' } });
  expect(r.status()).toBeGreaterThanOrEqual(400);
  expect((await page.request.get('/api/me').then((x) => x.json())).role).toBeNull();
  await c.close();
});

test('Seppia: gestisce le persone e vede lo spazio delle foto', async () => {
  const page = await seppia.newPage();
  await page.goto('/admin?tab=accessi');
  await expect(page.getByText('pietro@example.test').first()).toBeVisible();
  await page.goto('/admin?tab=dati');
  const region = page.getByRole('region', { name: 'Foto del diario' });
  await expect(region.getByText(/^1, in media \d+ KB/)).toBeVisible();
  // copia delle foto: uno ZIP con le immagini e l'elenco con le impronte
  const [download] = await Promise.all([page.waitForEvent('download'), region.getByRole('button', { name: 'Scarica le foto' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^pastata-foto-.*\.zip$/);
  const zip = readFileSync((await download.path())!);
  expect(zip.subarray(0, 2).toString()).toBe('PK');
  expect(zip.includes(Buffer.from('manifest.json'))).toBe(true);
  expect(zip.includes(Buffer.from('"sha256"'))).toBe(true);
  await page.close();
});

test('uscita: dopo «Esci» né il diario né la foto rispondono più, nemmeno dalla cache', async () => {
  const page = await seppia.newPage();
  await page.goto('/profilo');
  await page.getByRole('button', { name: 'Esci', exact: true }).click();
  await expect.poll(async () => (await page.request.get('/api/me').then((r) => r.json())).user).toBeNull();
  expect((await page.request.get(photoUrl)).status()).toBe(401);
  expect((await page.request.get('/api/diary')).status()).toBe(401);
  const inPage = await page.evaluate(async (u) => (await fetch(u, { cache: 'default' })).status, photoUrl);
  expect(inPage).toBe(401);
  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    const urls: string[] = [];
    for (const n of names) for (const r of await (await caches.open(n)).keys()) urls.push(r.url);
    return urls.filter((u) => u.includes('/api/'));
  });
  expect(cached).toEqual([]);
  await page.close();
});

test('rientro dalla schermata Home (app installata): l’accesso riporta alla pagina richiesta', async ({ browser }) => {
  const c = await ctx(browser);
  const page = await c.newPage();
  await page.goto('/diario');
  await signIn(page, 'prova-seppia');
  await expect(page).toHaveURL(/\/diario$/);
  await expect(page.getByRole('link', { name: /Pastata #001 Crema di peperoni/ })).toBeVisible();
  await c.close();
});
