import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { decodeQr } from '../scripts/lib/gift-qr';

/**
 * La storia vera, dall'inizio alla fine, sullo stack vero in locale (Worker + D1 + KV), con quattro persone:
 * Pietro (crea il QR), Seppia (lo conferma), Giorgio (un amico qualunque) e un estraneo.
 * Ognuno ha il suo account e il suo diario; si condivide solo un ricordo alla volta; il QR passa la gestione
 * del ricettario e nient'altro. L'accesso passa dal provider finto (stesso protocollo di Google).
 */
test.describe.configure({ mode: 'serial' });

const BASE = 'http://localhost:8788';
const WRITE = { 'x-pastata': '1', origin: BASE };
const EXAMPLE = 'spaghetti-aglio-olio-e-peperoncino-esempio';
const PRIVATE_TITLE = 'Gricia del martedì, solo per me';
/** Una ricetta del catalogo, da mettere tra i preferiti. */
const FAVOURITE = 'rigatoni-alla-carbonara-arap';

let pietro: BrowserContext;
let seppia: BrowserContext;
let giorgio: BrowserContext;
let estraneo: BrowserContext;
/** L'indirizzo letto dal QR di prova, e il codice che contiene. */
let qrUrl = '';
let code = '';
/** Foto della pastata privata di Pietro. */
let photoUrl = '';
let privateEntryId = '';

async function signIn(page: Page, account: string) {
  await page.getByRole('button', { name: 'Accedi con Google' }).first().click();
  await page.locator(`a[data-account="${account}"]`).click();
}

/** Il benvenuto dopo il primo accesso: nome e username. */
async function welcome(page: Page, name: string, username: string) {
  await expect(page.getByRole('heading', { name: 'Crea il tuo profilo' })).toBeVisible();
  await page.getByLabel('Nome', { exact: true }).fill(name);
  await page.getByLabel('Username').fill(username);
  await page.getByRole('button', { name: 'Continua' }).click();
  await expect(page.getByRole('heading', { name: 'Crea il tuo profilo' })).toHaveCount(0);
}

async function ctx(browser: Browser) {
  return browser.newContext({ baseURL: BASE, locale: 'it-IT', timezoneId: 'Europe/Rome', viewport: { width: 412, height: 915 } });
}

const me = (page: Page) => page.request.get('/api/me').then((r) => r.json());
const diary = (page: Page) => page.request.get('/api/diary').then((r) => r.json() as Promise<{ id: string; number: number; mine: boolean; customTitle: string | null }[]>);
/** Come la chiede la pagina: con la cache del browser, quindi anche con la riconvalida di una foto già vista. */
const fetchInPage = (page: Page, url: string) => page.evaluate(async (u) => (await fetch(u, { cache: 'default' })).status, url);

async function fakePhoto(page: Page) {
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
  return { name: 'pastata.png', mimeType: 'image/png', buffer: Buffer.from(png) };
}

test.beforeAll(async ({ browser }) => {
  [pietro, seppia, giorgio, estraneo] = await Promise.all([ctx(browser), ctx(browser), ctx(browser), ctx(browser)]);
});
test.afterAll(async () => {
  await Promise.all([pietro, seppia, giorgio, estraneo].map((c) => c.close()));
});

test('ospite: il sito pubblico si apre, il diario chiede l’accesso, l’API non dà nulla', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Vai alle ricette' })).toBeVisible();
  await page.goto('/diario');
  await expect(page.getByRole('heading', { name: 'Accesso richiesto' })).toBeVisible();
  for (const path of [
    '/api/diary',
    '/api/diary/invites',
    '/api/friends',
    '/api/notifications',
    '/api/me/export',
    '/api/people/sciassa',
    '/api/members',
    '/api/storage',
    '/api/photos/00000000-0000-4000-8000-000000000000',
  ])
    expect((await request.get(path)).status(), path).toBe(401);
  const health = await (await request.get('/api/health')).json();
  expect(health).toMatchObject({ ok: true, environment: 'local', accounts: 'aperti' });
});

test('profilo: l’avviso «server non risponde» compare solo quando il server non risponde davvero', async ({ page }) => {
  await page.goto('/profilo');
  await expect(page.getByRole('heading', { name: 'Accedi al tuo profilo' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/Il server non risponde/)).toHaveCount(0);
  await page.route('**/api/catalog/rows', (r) => r.abort());
  await page.goto('/profilo');
  await expect(page.locator('.profile-notice')).toContainText('Il server non risponde. Le ricette restano consultabili');
  await page.unroute('**/api/catalog/rows');
  // server del tutto irraggiungibile: un solo messaggio, quello in testa alla pagina
  await page.route('**/api/**', (r) => r.abort());
  await page.goto('/profilo');
  await expect(page.getByRole('heading', { name: 'Il server non risponde' })).toBeVisible();
  await expect(page.locator('.profile-notice')).toHaveCount(0);
});

test('accesso annullato: si torna al sito senza sessione', async ({ page }) => {
  await page.goto('/diario');
  await page.getByRole('button', { name: 'Accedi con Google' }).first().click();
  await page.locator('a[data-account="annulla"]').click();
  await expect(page).toHaveURL(/localhost:8788/);
  expect((await me(page)).user).toBeNull();
});

test('chiunque entra senza invito: sceglie nome e username e trova un diario vuoto, solo suo', async () => {
  const page = await estraneo.newPage();
  await page.goto('/diario');
  await signIn(page, 'prova-estraneo');
  await welcome(page, 'Uno Qualunque', 'qualunque');
  await expect(page).toHaveURL(/\/diario$/);
  await expect(page.getByText('Nessun ricordo')).toBeVisible();
  expect(await diary(page)).toEqual([]);
  expect(await me(page)).toMatchObject({ role: null, seppia: false, profile: { username: 'qualunque', displayName: 'Uno Qualunque' } });
  // un account qualunque non gestisce il ricettario
  for (const path of ['/api/members', '/api/invites', '/api/admin/audit']) expect((await page.request.get(path)).status(), path).toBe(403);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Accesso riservato' })).toBeVisible();
  const session = (await estraneo.cookies()).find((k) => k.name.endsWith('pastata_session'));
  expect(session).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
  // nessun token nel browser: né localStorage né sessionStorage contengono credenziali
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toMatch(/eyJ|access_token|id_token|refresh/i);
  await page.close();
});

test('Pietro: primo proprietario grazie all’invito del bootstrap, con il suo profilo', async () => {
  const page = await pietro.newPage();
  await page.goto('/admin');
  await signIn(page, 'prova-pietro');
  await welcome(page, 'Pietro', 'sciassa');
  await expect(page.getByRole('tab', { name: 'Ricette' })).toBeVisible();
  expect(await me(page)).toMatchObject({ role: 'owner', user: { email: 'pietro@example.test' }, profile: { username: 'sciassa' } });
  // lo username è di uno solo: l'estraneo non può prenderlo, nemmeno cambiando maiuscole
  const other = await estraneo.newPage();
  const taken = await other.request.patch('/api/me/profile', { data: { username: 'Sciassa' }, headers: WRITE });
  expect(taken.status()).toBe(409);
  await other.close();
  await page.close();
});

test('Pietro: registra dal sito una pastata privata con una foto, compressa e privata', async ({ request }) => {
  const page = await pietro.newPage();
  await page.goto('/diario');
  await page.getByRole('link', { name: 'Nuovo ricordo' }).click();
  await page.getByRole('radio', { name: 'Altra ricetta' }).click();
  await page.getByLabel('Nome della ricetta').fill(PRIVATE_TITLE);
  await page.getByRole('radio', { name: 'Non so' }).click();
  await page.locator('input[type=file]').first().setInputFiles(await fakePhoto(page));
  await expect(page.getByText(/Pronta · \d+ KB/)).toBeVisible();
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByRole('heading', { name: PRIVATE_TITLE })).toBeVisible();
  const img = page.locator('.entry__photo img');
  await expect(img).toHaveCount(1);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  photoUrl = new URL((await img.getAttribute('src'))!, BASE).pathname;
  expect(photoUrl).toMatch(/^\/api\/photos\/[0-9a-f-]{36}$/);
  const mineEntry = (await diary(page)).find((e) => e.customTitle === PRIVATE_TITLE)!;
  expect(mineEntry).toMatchObject({ number: 1, mine: true });
  privateEntryId = mineEntry.id;

  // la foto esiste solo per chi è dentro: lato server è WebP o JPEG, piccola, senza cache condivisa
  const mine = await page.request.get(photoUrl);
  expect(mine.status()).toBe(200);
  expect(mine.headers()['content-type']).toMatch(/^image\/(webp|jpeg)$/);
  expect(mine.headers()['cache-control']).toContain('private');
  expect(mine.headers()['cache-control']).not.toContain('public');
  expect((await mine.body()).length).toBeLessThanOrEqual(512_000);
  expect(Math.max(...(await page.evaluate(async (u) => {
    const b = await createImageBitmap(await (await fetch(u)).blob());
    return [b.width, b.height];
  }, photoUrl)))).toBeLessThanOrEqual(1920);
  expect((await request.get(photoUrl)).status()).toBe(401);
  await page.close();
});

test('Giorgio entra: il suo diario è vuoto, e di Pietro non vede nulla, nemmeno conoscendo gli indirizzi', async () => {
  const page = await giorgio.newPage();
  await page.goto('/diario');
  await signIn(page, 'prova-giorgio');
  await welcome(page, 'Giorgio', 'giorgio');
  await expect(page.getByText('Nessun ricordo')).toBeVisible();
  expect(await diary(page)).toEqual([]);
  expect((await page.request.get(photoUrl)).status()).toBe(404);
  expect((await page.request.put(`/api/diary/${privateEntryId}/ratings`, { data: { ratings: [{ participant: 'Giorgio', score: 1 }] }, headers: WRITE })).status()).toBe(404);
  expect((await page.request.delete(`/api/diary/${privateEntryId}`, { headers: WRITE })).status()).toBe(404);
  await page.goto(`/diario/${privateEntryId}`);
  await expect(page.getByRole('heading', { name: PRIVATE_TITLE })).toHaveCount(0);
  // la ricerca dà solo il profilo minimo: niente email, niente identificativi
  const card = await page.request.get('/api/people/sciassa');
  expect(card.status()).toBe(200);
  const text = await card.text();
  expect(JSON.parse(text)).toMatchObject({ username: 'sciassa', displayName: 'Pietro', relation: 'none' });
  expect(text).not.toMatch(/example\.test|"id"|"email"|"role"/);
  expect((await page.request.get('/api/people/nessuno-cosi')).status()).toBe(404);
  await page.close();
});

test('amicizia: Giorgio la chiede per username, Pietro riceve l’avviso e accetta; da sola non apre il diario', async () => {
  const g = await giorgio.newPage();
  await g.goto('/amici');
  await g.getByLabel('Username esatto').fill('sciassa');
  await g.getByRole('button', { name: 'Cerca' }).click();
  await g.getByRole('button', { name: 'Aggiungi amico' }).click();
  await expect(g.getByText('Richiesta inviata').first()).toBeVisible();

  const p = await pietro.newPage();
  expect((await me(p)).unread).toBeGreaterThanOrEqual(1);
  await p.goto('/amici');
  await expect(p.getByRole('heading', { name: 'Richieste ricevute' })).toBeVisible();
  await p.getByRole('button', { name: 'Accetta' }).first().click();
  await expect.poll(async () => (await p.request.get('/api/friends').then((r) => r.json())).friends.map((f: { username: string }) => f.username)).toEqual(['giorgio']);
  await p.close();

  // amici, ma il diario di Pietro resta chiuso
  expect(await diary(g)).toEqual([]);
  expect((await g.request.get(photoUrl)).status()).toBe(404);
  expect((await g.request.get('/api/diary/invites').then((r) => r.json()))).toEqual([]);
  await g.close();
});

test('ricordo condiviso: Pietro invita Giorgio; prima di accettare vede solo il titolo, dopo anche la foto', async () => {
  const p = await pietro.newPage();
  await p.goto(`/diario/${privateEntryId}`);
  await p.getByRole('button', { name: 'Condividi' }).click();
  await p.getByRole('button', { name: /Giorgio/ }).click();
  await p.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(p.getByText('Invito inviato.')).toBeVisible();
  await p.close();

  const g = await giorgio.newPage();
  // invitato ma non ancora dentro: il ricordo non è nel diario e la foto non si apre
  expect(await diary(g)).toEqual([]);
  expect((await g.request.get(photoUrl)).status()).toBe(404);
  const invites = await g.request.get('/api/diary/invites').then((r) => r.text());
  expect(invites).toContain(privateEntryId);
  expect(invites).not.toMatch(/example\.test|notes|photos/);
  await g.goto('/diario');
  await expect(g.getByRole('heading', { name: '1 invito' })).toBeVisible();
  await expect(g.getByText(`«${PRIVATE_TITLE}»`)).toBeVisible();
  await g.getByRole('button', { name: 'Accetta' }).click();
  await g.goto(`/diario/${privateEntryId}`);
  await expect(g.getByRole('heading', { name: PRIVATE_TITLE })).toBeVisible();
  const img = g.locator('.entry__photo img');
  await expect.poll(() => img.first().evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  expect(await fetchInPage(g, photoUrl)).toBe(200);
  const list = await diary(g);
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ id: privateEntryId, mine: false });
  // partecipa, ma non comanda: non modifica, non elimina, non invita altri
  expect((await g.request.delete(`/api/diary/${privateEntryId}`, { headers: WRITE })).status()).toBe(403);
  expect((await g.request.put(`/api/diary/${privateEntryId}/people`, { data: { usernames: ['qualunque'] }, headers: WRITE })).status()).toBe(403);
  await g.close();

  // un estraneo non ci arriva comunque
  const e = await estraneo.newPage();
  expect((await e.request.get(photoUrl)).status()).toBe(404);
  await e.close();
});

test('revoca: Pietro toglie Giorgio; il ricordo e la foto gli spariscono, anche dalla pagina già aperta e dalla cache', async () => {
  const g = await giorgio.newPage();
  await g.goto(`/diario/${privateEntryId}`);
  await expect(g.getByRole('heading', { name: PRIVATE_TITLE })).toBeVisible();
  expect(await fetchInPage(g, photoUrl)).toBe(200);
  // seconda scheda di Giorgio, sul profilo: conta il ricordo condiviso e lo mostra
  const tab = await giorgio.newPage();
  await tab.goto('/profilo');
  await expect(tab.locator('.profile-stat').first()).toHaveText('1Ricordo');
  await expect(tab.locator('.profile-diary')).toContainText(PRIVATE_TITLE);

  const p = await pietro.newPage();
  await p.goto(`/diario/${privateEntryId}`);
  await p.getByRole('button', { name: 'Persone' }).click();
  await p.getByRole('button', { name: /Giorgio/ }).click();
  await expect(p.getByText(/non vedrà più il ricordo/)).toBeVisible();
  await p.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(p.getByText('Persone aggiornate.')).toBeVisible();
  await p.close();

  // la pagina di Giorgio era aperta con la foto già scaricata: alla prossima richiesta non c'è più niente
  expect(await fetchInPage(g, photoUrl)).toBe(404);
  expect((await g.request.get(photoUrl)).status()).toBe(404);
  expect(await diary(g)).toEqual([]);
  // e la scheda sul profilo, tornando in primo piano, si aggiorna senza ricaricare la pagina
  await expect(async () => {
    await tab.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(tab.locator('.profile-stat').first()).toHaveText('0Ricordi', { timeout: 500 });
  }).toPass({ timeout: 15_000 });
  await expect(tab.locator('.profile-diary')).toHaveCount(0);
  await expect(tab.getByText('Il diario è vuoto.')).toBeVisible();
  await tab.close();
  await g.reload();
  await expect(g.getByRole('heading', { name: PRIVATE_TITLE })).toHaveCount(0);
  await g.goto('/diario');
  await expect(g.getByText('Nessun ricordo')).toBeVisible();
  const cached = await g.evaluate(async () => {
    const urls: string[] = [];
    for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) urls.push(r.url);
    return urls.filter((u) => u.includes('/api/'));
  });
  expect(cached).toEqual([]);
  await g.close();
});

test('Pietro: crea il QR con il comando della guida; l’immagine si rilegge e porta alla pagina giusta', async () => {
  // Lo stesso comando che Pietro lancia dal PC (npm run gift:qr), qui verso il database locale della prova.
  const gift = (...args: string[]) =>
    execFileSync(process.execPath, [resolve('node_modules/tsx/dist/cli.mjs'), resolve('scripts/ops/gift.ts'), ...args, '--local', '--persist-to', resolve('.wrangler/e2e')], {
      encoding: 'utf8',
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
    });
  const made = gift('qr', '--url', BASE);
  qrUrl = (await decodeQr(readFileSync(resolve('private/pastata-qr-locale.png')), 1000)) ?? '';
  expect(qrUrl).toMatch(/^http:\/\/localhost:8788\/regalo#TEST[2-9A-HJ-NP-Z]{32}$/);
  code = qrUrl.split('#')[1]!;
  // il comando non scrive mai il codice; la verifica legge l'immagine e non consuma nulla
  expect(made).not.toContain(code);
  expect(gift('check', '--url', BASE)).not.toContain(code);
  for (const f of ['png', 'svg']) rmSync(resolve(`private/pastata-qr-locale.${f}`));

  // chi gestisce già il ricettario non può usarlo per sé
  const page = await pietro.newPage();
  expect((await page.request.post('/api/gift/hold', { data: { code }, headers: WRITE })).status()).toBe(200);
  expect((await page.request.post('/api/gift/redeem', { headers: WRITE })).status()).toBe(409);
  expect((await me(page)).role).toBe('owner');
  await page.close();
});

test('prima del regalo: nella sezione di Seppia c’è solo l’esempio e nessuno può scriverci, nemmeno il proprietario', async ({ browser }) => {
  const page = await pietro.newPage();
  expect(await me(page)).toMatchObject({ role: 'owner', seppia: false });
  expect((await page.request.get('/api/seppia/recipes')).status()).toBe(403);
  expect((await page.request.post('/api/seppia/recipes', { data: { draft: {}, originalText: '' }, headers: WRITE })).status()).toBe(403);
  // nemmeno passando dalle API generiche del catalogo
  expect((await page.request.put(`/api/catalog/recipes/${EXAMPLE}`, { data: { status: 'deleted', origin: 'custom', data: null }, headers: WRITE })).status()).toBe(403);
  await page.goto('/le-ricette-di-seppia');
  await expect(page.locator('.card')).toHaveCount(1);
  await expect(page.getByRole('link', { name: /Aggiungi ricetta/ })).toHaveCount(0);
  await page.close();
  // chi non ha fatto l'accesso la legge
  const guest = await ctx(browser);
  const g = await guest.newPage();
  await g.goto(`/ricette/${EXAMPLE}`);
  await expect(g.locator('.seppia-origin')).toContainText('Ricetta di esempio');
  // il testo del database (migrazione 0004) nomina Pietro: chi legge non lo vede
  await expect(g.getByText('Il classico di mezzanotte, pronto nel tempo di cottura della pasta.')).toBeVisible();
  await expect(g.locator('body')).not.toContainText(/Pietro|il tuo ricettario/);
  // aprire l'indirizzo del QR, come farebbe un'anteprima di link o uno scanner, non consuma nulla
  expect((await g.request.get(qrUrl)).status()).toBe(200);
  await g.goto(qrUrl);
  await expect(g.getByRole('button', { name: 'Accedi con Google' })).toBeVisible();
  expect((await g.request.get('/api/gift/redeem')).status()).toBeGreaterThanOrEqual(400);
  expect((await g.request.post('/api/gift/redeem', { headers: WRITE })).status()).toBe(401);
  expect(await g.request.get('/api/gift/status').then((r) => r.json())).toMatchObject({ available: true, redeemed: false });
  await guest.close();
});

test('Seppia: inquadra il QR, entra con Google, conferma: riceve la gestione del ricettario e nient’altro', async () => {
  const page = await seppia.newPage();
  const seen: string[] = [];
  page.on('request', (r) => seen.push(r.url() + JSON.stringify(r.headers())));
  await page.goto(qrUrl);
  await expect(page.getByRole('heading', { name: 'Gestione del ricettario' })).toBeVisible();
  // il codice non resta nell'indirizzo, nella pagina o nel browser, e non si scrive a mano
  await expect(page).toHaveURL(/\/regalo$/);
  expect(await page.content()).not.toContain(code);
  await expect(page.locator('#main input')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie + JSON.stringify(history.state))).not.toContain(code);
  await signIn(page, 'prova-seppia');
  // il contesto è sopravvissuto all'accesso: manca solo la conferma, e finora non è successo nulla
  await expect(page).toHaveURL(/\/regalo$/);
  await expect(page.getByText('Con questo account potrai gestire le ricette di PASTATA?!')).toBeVisible();
  await expect(page.getByText('seppia@example.test')).toBeVisible();
  expect((await me(page)).role).toBeNull();
  await page.getByRole('button', { name: 'Conferma' }).click();
  // account nuovo: il profilo, poi la home
  await welcome(page, 'Seppia', 'seppia');
  await expect(page).toHaveURL(/:8788\/$/);
  expect(await me(page)).toMatchObject({ role: 'owner', seppia: true, unread: 0 });
  // nessun indirizzo o intestazione, verso nessuno, ha mai contenuto il codice
  expect(seen.filter((u) => u.includes(code))).toEqual([]);
  expect(seen.filter((u) => !/^(http:\/\/localhost:(8788|8791)|blob:|data:)/.test(u))).toEqual([]);

  // niente amicizie, richieste, notifiche, ricordi, inviti, raccolte o foto di Pietro
  expect(await diary(page)).toEqual([]);
  expect(await page.request.get('/api/friends').then((r) => r.json())).toMatchObject({ friends: [], received: [], sent: [] });
  for (const path of ['/api/notifications', '/api/diary/invites', '/api/collections']) expect(await page.request.get(path).then((r) => r.json()), path).toEqual([]);
  expect((await page.request.get(photoUrl)).status()).toBe(404);
  await page.goto('/diario');
  await expect(page.getByText('Nessun ricordo')).toBeVisible();
  await expect(page.getByText(PRIVATE_TITLE)).toHaveCount(0);
  await page.goto('/admin');
  await expect(page.getByRole('tab', { name: 'Ricette' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Regalo' })).toHaveCount(0);
  await page.close();
});

test('Pietro: ora è collaboratore; niente pannello, ma il suo diario è intatto e resta suo', async () => {
  const page = await pietro.newPage();
  expect((await me(page)).role).toBe('collaborator');
  expect(await page.request.get('/api/friends').then((r) => r.json())).toMatchObject({ received: [], sent: [] });
  expect(((await me(page)) as { unread: number }).unread).toBe(0);
  expect((await page.request.get('/api/members')).status()).toBe(403);
  const list = await diary(page);
  expect(list.map((e) => e.number).sort()).toEqual([1]);
  expect(list.every((e) => e.mine)).toBe(true);
  expect((await page.request.get(photoUrl)).status()).toBe(200);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Accesso riservato' })).toBeVisible();
  await page.close();
});

test('chi gestisce il ricettario non legge i diari degli altri: nemmeno dal pannello, dalle copie o dalle statistiche', async () => {
  const page = await seppia.newPage();
  // Seppia è proprietario: vede i ruoli, non i ricordi
  const members = await page.request.get('/api/members').then((r) => r.text());
  expect(members).not.toContain(PRIVATE_TITLE);
  for (const path of ['/api/members', '/api/storage', '/api/proposals', '/api/me/export', '/api/notifications', '/api/friends', '/api/diary']) {
    const res = await page.request.get(path);
    expect(res.status(), path).toBe(200);
    const body = await res.text();
    expect(body, path).not.toContain(PRIVATE_TITLE);
    expect(body, path).not.toContain(photoUrl.split('/').pop()!);
    expect(body, path).not.toContain('giorgio');
  }
  expect((await page.request.get(photoUrl)).status()).toBe(404);
  expect((await page.request.delete(photoUrl, { headers: WRITE })).status()).toBe(404);
  // il pannello mostra lo spazio usato in tutto, non di chi sono le foto
  await page.goto('/admin?tab=dati');
  await expect(page.getByRole('heading', { name: 'Spazio delle foto' })).toBeVisible();
  await expect(page.getByText(PRIVATE_TITLE)).toHaveCount(0);
  await page.close();
});

test('Seppia: scrive una ricetta nella sua sezione e la pubblica; tutti la leggono, solo Seppia la modifica', async ({ browser }) => {
  const page = await seppia.newPage();
  expect((await me(page)).seppia).toBe(true);
  await page.goto('/le-ricette-di-seppia');
  await page.getByRole('link', { name: /Aggiungi ricetta/ }).click();
  await page.getByLabel('Titolo').fill('Fusilli del collaudo');
  await page.getByLabel('Descrizione breve').fill('Una prova sullo stack vero: pomodoro e basilico.');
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
  await page.getByRole('textbox', { name: 'Descrivi la preparazione' }).fill('scaldo la passata in padella per 10 minuti. intanto cuocio i fusilli, li scolo e li metto nel sugo. alla fine il basilico');
  await page.getByRole('button', { name: /Riscrivi in stile PASTATA/ }).click();
  // In locale Workers AI non è collegato: il sito lo dice e propone il riordino, senza fingere una riscrittura.
  const proposal = page.getByLabel('Proposta di riscrittura');
  await expect(proposal.getByRole('heading', { name: 'Riordino automatico' })).toBeVisible();
  await expect(proposal).toContainText('Riscrittura non disponibile al momento');
  await proposal.getByRole('button', { name: 'Usa questa versione' }).click();
  await page.getByRole('button', { name: 'Avanti' }).click();
  await page.getByLabel('Preparazione (min)').fill('2');
  await page.getByLabel('Cottura (min)').fill('12');
  await page.getByRole('group', { name: 'Costo' }).getByRole('radio', { name: /^1/ }).click();
  await page.getByRole('group', { name: 'Difficoltà' }).getByRole('radio', { name: /^1/ }).click();
  await page.getByRole('button', { name: 'Avanti' }).click();
  await page.getByRole('button', { name: 'Usa la proposta' }).click();
  await page.getByRole('button', { name: 'Avanti' }).click();
  await expect(page.locator('.save-badge')).toHaveText(/Salvata$/, { timeout: 10_000 });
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
  expect((await me(p)).seppia).toBe(false);
  expect((await p.request.get(`/api/seppia/recipes/${mine.id}`)).status()).toBe(403);
  expect((await p.request.post(`/api/seppia/recipes/${mine.id}/status`, { data: { baseRev: mine.rev, status: 'deleted' }, headers: WRITE })).status()).toBe(403);
  expect((await p.request.post('/api/seppia/recipes/rewrite', { data: { id: mine.id, text: 'cuocio la pasta e la condisco con il sugo' }, headers: WRITE })).status()).toBe(403);
  expect((await p.request.put(`/api/catalog/recipes/${mine.id}`, { data: { status: 'deleted', origin: 'custom', data: null }, headers: WRITE })).status()).toBe(403);
  await p.goto(`/ricette/${slug}`);
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Fusilli del collaudo');
  await expect(p.getByRole('link', { name: /Modifica/ })).toHaveCount(0);
  await p.close();
});

test('Seppia: elimina una bozza anche quando il salvataggio non riesce; senza rete la bozza resta', async () => {
  const page = await seppia.newPage();
  const drafts = async () => (await page.request.get('/api/seppia/recipes').then((r) => r.json() as Promise<Array<{ state: string; title: string }>>)).filter((i) => i.state === 'draft').map((i) => i.title);
  await page.goto('/le-ricette-di-seppia/nuova');
  await page.getByLabel('Titolo').fill('Bozza del collaudo');
  await expect(page.locator('.save-badge')).toHaveText(/Salvata$/, { timeout: 10_000 });
  expect(await drafts()).toEqual(['Bozza del collaudo']);
  const confirm = async () => {
    await page.getByRole('button', { name: /^Elimina la bozza/ }).click();
    await page.getByRole('dialog', { name: 'Eliminare questa bozza?' }).getByRole('button', { name: 'Elimina', exact: true }).click();
  };

  // la richiesta di eliminare non arriva: lo dice, e la bozza c'è ancora
  await page.route('**/api/seppia/recipes/*/status', (r) => r.abort());
  await confirm();
  await expect(page.getByText('Eliminazione non riuscita: controlla la connessione e riprova.')).toBeVisible();
  expect(await drafts()).toEqual(['Bozza del collaudo']);
  await page.unroute('**/api/seppia/recipes/*/status');

  // il salvataggio non passa, ma si può eliminare lo stesso; la copia sul dispositivo non resta
  await page.route('**/api/seppia/recipes/*', (r) => (r.request().method() === 'PUT' ? r.abort() : r.continue()));
  await page.getByLabel('Titolo').fill('Bozza cambiata senza rete');
  await expect(page.locator('.save-badge')).toHaveText(/Non salvata/, { timeout: 10_000 });
  await confirm();
  await expect(page).toHaveURL(/\/le-ricette-di-seppia$/);
  await expect(page.locator('.seppia-notebook')).toHaveCount(0);
  expect(await drafts()).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('seppia-bozza')))).toEqual([]);
  await page.close();
});

test('il QR non vale una seconda volta, per nessuno', async ({ browser }) => {
  const c = await ctx(browser);
  const page = await c.newPage();
  await page.goto('/profilo');
  await signIn(page, 'prova-amica');
  await welcome(page, 'Amica', 'amica');
  await page.goto(qrUrl);
  await expect(page.getByRole('heading', { name: 'QR non valido' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Conferma' })).toHaveCount(0);
  // …e il server rifiuta comunque
  expect((await page.request.post('/api/gift/redeem', { headers: WRITE })).status()).toBe(409);
  expect(await me(page)).toMatchObject({ role: null, seppia: false });
  await c.close();
});

test('Seppia: gestisce i ruoli e vede quanto spazio occupano le foto, non di chi sono', async () => {
  const page = await seppia.newPage();
  await page.goto('/admin?tab=accessi');
  await expect(page.getByText('Pietro').first()).toBeVisible();
  const storage = await page.request.get('/api/storage').then((r) => r.json());
  expect(storage).toMatchObject({ level: 'ok' });
  // il totale del sito (la foto privata di Pietro), e le sue: nessuna
  expect(storage.count).toBeGreaterThanOrEqual(1);
  expect(storage.mine).toMatchObject({ count: 0, usedBytes: 0 });
  await page.close();
});

test('stesso dispositivo: Pietro esce, entra Giorgio; di Pietro non resta niente, né sul dispositivo né dal server', async () => {
  const page = await pietro.newPage();
  // Pietro lascia tracce personali: un preferito, la lista della spesa, il diario aperto
  await page.goto(`/ricette/${FAVOURITE}`);
  await page.getByRole('button', { name: 'Preferita' }).click();
  await expect.poll(async () => (await page.request.get('/api/collections').then((r) => r.json())).map((c: { recipeId: string }) => c.recipeId)).toEqual([FAVOURITE]);
  await page.getByRole('group', { name: 'Azioni sulla ricetta' }).getByRole('button', { name: 'Spesa' }).click();
  await page.goto('/spesa');
  await expect(page.getByRole('heading', { name: 'La lista è vuota' })).toHaveCount(0);
  await expect(page.getByLabel('Aggiungi alla lista')).toBeVisible();
  // la lista segue l'account: arriva sul server da sola, poco dopo
  await expect.poll(async () => page.request.get('/api/me/state/shopping').then((r) => r.text()), { timeout: 15_000 }).toContain(FAVOURITE);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).toContain(FAVOURITE);
  await page.goto('/diario');
  await expect(page.getByText(PRIVATE_TITLE)).toBeVisible();
  await page.goto('/profilo');
  await expect(page.getByRole('button', { name: 'Esci', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Esci', exact: true }).click();
  await expect.poll(async () => (await me(page)).user).toBeNull();
  const after = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(after).not.toMatch(/sciassa|Gricia del marted|pietro@example/);
  expect((await page.request.get(photoUrl)).status()).toBe(401);

  // stessa finestra, stesso dispositivo: entra Giorgio
  await page.goto('/diario');
  await signIn(page, 'prova-giorgio');
  await expect(page).toHaveURL(/\/diario$/);
  await expect(page.getByText('Nessun ricordo')).toBeVisible();
  await expect(page.getByText(PRIVATE_TITLE)).toHaveCount(0);
  expect(await me(page)).toMatchObject({ profile: { username: 'giorgio' }, role: null });
  expect(await diary(page)).toEqual([]);
  expect(await page.request.get('/api/collections').then((r) => r.json())).toEqual([]);
  expect(await page.request.get('/api/me/state/shopping').then((r) => r.text())).not.toContain(FAVOURITE);
  expect(await fetchInPage(page, photoUrl)).toBe(404);
  await page.goto('/profilo');
  await expect(page.getByText('@giorgio').first()).toBeVisible();
  // Pietro è tra i suoi amici (lo username si vede); la sua email e i suoi ricordi no
  await expect(page.getByText(/pietro@example|Gricia del marted/)).toHaveCount(0);
  await page.goto('/spesa');
  await expect(page.getByRole('heading', { name: 'La lista è vuota' })).toBeVisible();
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toMatch(/Gricia del marted|pietro@example|rigatoni-alla-carbonara/);

  // Giorgio esce, Pietro rientra: ritrova tutto il suo, dal server
  await page.goto('/profilo');
  await page.getByRole('button', { name: 'Esci', exact: true }).click();
  await expect.poll(async () => (await me(page)).user).toBeNull();
  await page.goto('/diario');
  await signIn(page, 'prova-pietro');
  await expect(page.getByText(PRIVATE_TITLE)).toBeVisible();
  expect((await page.request.get('/api/collections').then((r) => r.json())).map((c: { recipeId: string }) => c.recipeId)).toEqual([FAVOURITE]);
  await page.goto('/spesa');
  await expect(page.getByLabel('Aggiungi alla lista')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'La lista è vuota' })).toHaveCount(0);
  await page.close();
});

test('uscita: dopo «Esci» né il diario né la foto rispondono più, nemmeno dalla cache', async () => {
  const page = await pietro.newPage();
  await page.goto('/diario');
  await page.getByRole('link', { name: /Pastata #001/ }).click();
  const img = page.locator('.entry__photo img');
  await expect.poll(() => img.first().evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  await page.goto('/profilo');
  await page.getByRole('button', { name: 'Esci', exact: true }).click();
  await expect.poll(async () => (await me(page)).user).toBeNull();
  expect((await page.request.get(photoUrl)).status()).toBe(401);
  expect((await page.request.get('/api/diary')).status()).toBe(401);
  expect(await fetchInPage(page, photoUrl)).toBe(401);
  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    const urls: string[] = [];
    for (const n of names) for (const r of await (await caches.open(n)).keys()) urls.push(r.url);
    return urls.filter((u) => u.includes('/api/'));
  });
  expect(cached).toEqual([]);
  // rientra: serve alle prove che seguono
  await page.goto('/diario');
  await signIn(page, 'prova-pietro');
  await expect(page.getByText(PRIVATE_TITLE)).toBeVisible();
  await page.close();
});

test('rientro dalla schermata Home (app installata): l’accesso riporta alla pagina richiesta', async ({ browser }) => {
  const c = await ctx(browser);
  const page = await c.newPage();
  await page.goto('/diario');
  await signIn(page, 'prova-seppia');
  await expect(page).toHaveURL(/\/diario$/);
  await expect(page.getByText('Nessun ricordo')).toBeVisible();
  await c.close();
});

test('scaricare i propri dati ed eliminare il proprio account: sparisce tutto, e chi rientra riparte da zero', async () => {
  const page = await estraneo.newPage();
  const mine = await page.request.post('/api/diary', { data: { number: 1, customTitle: 'La pastata dell’estraneo', participants: [], datePrecision: 'unknown' }, headers: WRITE });
  expect(mine.status()).toBe(201);
  const exported = await page.request.get('/api/me/export').then((r) => r.text());
  expect(exported).toContain('La pastata dell’estraneo');
  expect(exported).not.toContain(PRIVATE_TITLE);
  expect(exported).not.toMatch(/pietro@example|seppia@example|giorgio@example/);
  await page.goto('/profilo');
  await page.getByRole('button', { name: 'Elimina il mio account' }).click();
  await page.getByRole('button', { name: 'Elimina account' }).click();
  await expect.poll(async () => (await me(page)).user).toBeNull();
  // l'account non esiste più per nessuno
  const p = await pietro.newPage();
  expect((await p.request.get('/api/people/qualunque')).status()).toBe(404);
  await p.close();
  // chi rientra con lo stesso account Google riparte da zero
  await page.goto('/diario');
  await signIn(page, 'prova-estraneo');
  await welcome(page, 'Uno Qualunque', 'qualunque');
  expect(await diary(page)).toEqual([]);
  await page.close();
});

test('il file del backup letto dal PC non è raggiungibile dal sito', async ({ request }) => {
  // Nessuna rotta del sito dà l'elenco degli account o i dati di tutti: esistono solo le rotte personali.
  for (const path of ['/api/users', '/api/admin/users', '/api/admin/export', '/api/admin/backup', '/api/admin/diary', '/api/photos'])
    expect([401, 404], path).toContain((await request.get(path)).status());
  // «/api/diary/all» ha la forma di «/api/diary/:id», che si può solo modificare o eliminare: in lettura non esiste.
  const all = await request.get('/api/diary/all');
  expect(all.status()).toBe(400);
  expect(await all.json()).toEqual({ error: { code: 'invalid', message: 'Metodo non ammesso.' } });
  expect(readFileSync(resolve('worker/index.ts'), 'utf8')).not.toMatch(/admin\/(users|export|backup|diary)/);
});
