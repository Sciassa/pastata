import { expect, test, type BrowserContext, type Page } from '@playwright/test';

/**
 * Un cuore toccato prima che il sito sappia chi è dentro, o prima che siano arrivate le raccolte dell'account, deve
 * finire nell'account e restare acceso. Capita con una connessione lenta: qui le risposte si trattengono apposta.
 */
test.describe.configure({ mode: 'serial' });
let person: BrowserContext;
let page: Page;

const hearts = () => page.locator('.card__fav');
const onServer = async () => (await page.request.get('/api/collections').then((r) => r.json() as Promise<Array<{ recipeId: string; kind: string }>>)).filter((c) => c.kind === 'favorite').length;
const onDevice = () => page.evaluate(() => (JSON.parse(localStorage.getItem('pastata:collections') ?? '{"favorite":[]}') as { favorite: string[] }).favorite.length);
/** Trattiene le letture dell'indirizzo finché non si chiama la funzione restituita. */
async function hold(url: string) {
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  await page.route(url, async (r) => {
    if (r.request().method() === 'GET') await gate;
    await r.continue().catch(() => undefined);
  });
  return async () => {
    release();
    await page.unroute(url);
  };
}

test.beforeAll(async ({ browser }) => {
  person = await browser.newContext({ locale: 'it-IT' });
  page = await person.newPage();
  await page.goto('/diario');
  await page.getByRole('button', { name: 'Accedi con Google' }).first().click();
  await page.locator('a[data-account="prova-amica"]').click();
  // Da sola questa prova è il primo accesso dell'account; dopo quella del regalo il profilo può esserci già.
  const welcome = page.getByRole('heading', { name: 'Crea il tuo profilo' });
  const diary = page.getByRole('link', { name: 'Nuovo ricordo' }).first();
  await expect(welcome.or(diary)).toBeVisible();
  if (await welcome.isVisible()) {
    await page.getByLabel('Nome', { exact: true }).fill('Anna Esempio');
    await page.getByLabel('Username').fill('anna.esempio');
    await page.getByRole('button', { name: 'Continua' }).click();
  }
  await expect(diary).toBeVisible();
});
test.beforeEach(async () => {
  for (const c of await page.request.get('/api/collections').then((r) => r.json() as Promise<Array<{ recipeId: string; kind: string }>>))
    await page.request.put('/api/collections', { data: { ...c, on: false }, headers: { 'x-pastata': '1', origin: new URL(page.url()).origin } });
  await page.evaluate(() => localStorage.removeItem('pastata:collections'));
  expect(await onServer()).toBe(0);
});
test.afterAll(() => person.close());

for (const [what, url] of [
  ['le raccolte non sono ancora arrivate', '**/api/collections'],
  ['non si sa ancora chi è dentro', '**/api/me'],
] as const)
  test(`cuore toccato quando ${what}: resta acceso e va nell'account`, async () => {
    const release = await hold(url);
    await page.goto('/ricette');
    await hearts().nth(0).click();
    await hearts().nth(1).click();
    await expect(page.locator('.card__fav.is-on')).toHaveCount(2);
    // un ripensamento durante l'attesa non lascia traccia
    await hearts().nth(1).click();
    await expect(page.locator('.card__fav.is-on')).toHaveCount(1);
    expect(await onServer()).toBe(0);
    await release();
    await expect.poll(onServer).toBe(1);
    await expect(hearts().nth(0)).toHaveAttribute('aria-pressed', 'true');
    // nell'account, non anche sul dispositivo: il profilo non propone di aggiungere una ricetta già aggiunta
    await expect.poll(onDevice).toBe(0);
    await page.goto('/profilo');
    await expect(page.locator('.profile-stat').nth(2)).toContainText('1');
    await expect(page.getByRole('button', { name: 'Aggiungi al mio account' })).toHaveCount(0);
  });

test('una preferita già nell’account resta anche se il cuore si tocca prima che arrivi', async () => {
  await page.goto('/ricette');
  await page.waitForLoadState('networkidle');
  await hearts().nth(0).click();
  await expect.poll(onServer).toBe(1);
  const release = await hold('**/api/collections');
  await page.goto('/ricette');
  await hearts().nth(0).click();
  await hearts().nth(2).click();
  await release();
  await expect.poll(onServer).toBe(2);
  await expect(page.locator('.card__fav.is-on')).toHaveCount(2);
});

test('salvataggio non riuscito: il sito lo dice, il cuore torna com’era e la ricetta si recupera dal profilo', async () => {
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  await page.route('**/api/collections', async (r) => {
    if (r.request().method() === 'PUT') return r.abort();
    await gate;
    await r.continue().catch(() => undefined);
  });
  await page.goto('/ricette');
  await hearts().nth(0).click();
  release();
  await expect(page.getByText('Non salvato: controlla la connessione.')).toBeVisible();
  await expect(hearts().nth(0)).toHaveAttribute('aria-pressed', 'false');
  expect(await onDevice()).toBe(1);
  await page.unroute('**/api/collections');
  await page.goto('/profilo');
  await page.getByRole('button', { name: 'Aggiungi al mio account' }).click();
  await expect.poll(onServer).toBe(1);
  await expect(page.getByRole('button', { name: 'Aggiungi al mio account' })).toHaveCount(0);
});

test('senza account i cuori restano sul dispositivo, anche se toccati subito', async ({ browser }) => {
  const c = await browser.newContext({ locale: 'it-IT' });
  const guest = await c.newPage();
  await guest.route('**/api/me', async (r) => {
    await new Promise((f) => setTimeout(f, 1200));
    await r.continue().catch(() => undefined);
  });
  await guest.goto('/ricette');
  await guest.locator('.card__fav').first().click();
  await guest.waitForTimeout(2500);
  await expect(guest.locator('.card__fav').first()).toHaveAttribute('aria-pressed', 'true');
  await guest.reload();
  await expect(guest.locator('.card__fav').first()).toHaveAttribute('aria-pressed', 'true');
  await c.close();
});
