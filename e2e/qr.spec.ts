import { expect, test, type Page } from '@playwright/test';
import { as, fresh, loginAs, PEOPLE } from './helpers';

// Il passaggio della gestione con il QR, sul backend di prova (stesse regole del server). Il giro completo con un QR
// vero, letto da un'immagine, sta in e2e-worker/regalo.spec.ts.

const CODE = `TEST${'2345ABCD'.repeat(4)}`;
const TITLE = 'Gestione del ricettario';

interface Dump {
  members: Array<{ email: string; role: string }>;
  entries: Array<{ ownerId: string; people: unknown[] }>;
  friendships: unknown[];
  notifications: unknown[];
  collections: unknown[];
  gift: { redeemedBy: string | null };
}
type Win = { __pastataE2E: { seedGift: (c: string) => void; dump: () => Dump } };
const dump = async (page: Page) => {
  await page.waitForFunction(() => '__pastataE2E' in window);
  return page.evaluate(() => (window as unknown as Win).__pastataE2E.dump());
};
const roles = (d: Dump) => Object.fromEntries(d.members.map((m) => [m.email, m.role]));

/** A gestisce il ricettario, ha un ricordo suo e un QR pronto. */
async function prepare(page: Page) {
  await fresh(page, '/');
  await as(page, 'A');
  await page.goto('/diario/nuova');
  await page.getByRole('radio', { name: 'Altra ricetta' }).click();
  await page.getByLabel('Nome della ricetta').fill('Solo di Pietro');
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Solo di Pietro' })).toBeVisible();
  await page.evaluate((c) => (window as unknown as Win).__pastataE2E.seedGift(c), CODE);
}
const scan = async (page: Page, code = CODE) => {
  await page.goto('/privacy');
  await page.goto(`/regalo#${code}`);
};

test('QR con un account nuovo: conferma esplicita, passa solo la gestione, poi il profilo e la home', async ({ page }) => {
  await prepare(page);
  await page.evaluate(() => (window as unknown as { __pastataE2E: { logout: () => void } }).__pastataE2E.logout());
  await scan(page);
  // il codice sparisce subito dall'indirizzo e non si scrive da nessuna parte a mano
  await expect(page).toHaveURL(/\/regalo$/);
  await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accedi con Google' })).toBeVisible();
  await expect(page.locator('#main input')).toHaveCount(0);
  expect(await page.content()).not.toContain(CODE);
  const stored = await page.evaluate(() => JSON.stringify({ ...sessionStorage }) + JSON.stringify(Object.entries(localStorage).filter(([k]) => k !== 'pastata:e2e-db')));
  expect(stored).not.toContain(CODE);

  await loginAs(page, 'nuovo@example.com', null, 'Persona Nuova', { onboard: false });
  await expect(page.getByText('Con questo account potrai gestire le ricette di PASTATA?!')).toBeVisible();
  await expect(page.getByText('nuovo@example.com')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cambia account' })).toBeVisible();
  // aprire e ricaricare non consuma nulla
  await page.reload();
  await expect(page.getByRole('button', { name: 'Conferma' })).toBeVisible();
  const before = await dump(page);
  expect(before.gift.redeemedBy).toBeNull();
  expect(roles(before)).toEqual({ [PEOPLE.A.email]: 'owner' });

  await page.getByRole('button', { name: 'Conferma' }).click();
  await expect(page.getByRole('heading', { name: 'Crea il tuo profilo' })).toBeVisible();
  await page.getByRole('button', { name: 'Continua' }).click();
  await expect(page).toHaveURL(/:\d+\/$/);

  const after = await dump(page);
  expect(roles(after)).toEqual({ [PEOPLE.A.email]: 'collaborator', 'nuovo@example.com': 'owner' });
  // nessuna amicizia, richiesta, notifica, ricordo o raccolta: tutto il resto è rimasto com'era
  expect(after.friendships).toEqual([]);
  expect(after.notifications).toEqual([]);
  expect(after.collections).toEqual([]);
  expect(after.entries).toEqual(before.entries);
  await page.goto('/diario');
  await expect(page.getByText('Nessun ricordo')).toBeVisible();
  await page.goto('/amici');
  await expect(page.getByText('Nessun amico.')).toBeVisible();
  await page.goto('/admin');
  await expect(page.getByRole('tab', { name: 'Ricette' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Regalo' })).toHaveCount(0);
});

test('QR con un account che esiste già: si arriva alla home; rifare la scansione non cambia nulla', async ({ page }) => {
  await prepare(page);
  await as(page, 'C');
  await scan(page);
  await page.getByRole('button', { name: 'Conferma' }).click();
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(page.getByText('Ora puoi gestire il ricettario.')).toBeVisible();
  await scan(page);
  await expect(page).toHaveURL(/:\d+\/$/);
  expect(roles(await dump(page))).toEqual({ [PEOPLE.A.email]: 'collaborator', [PEOPLE.C.email]: 'owner' });
});

test('QR: chi gestisce già il ricettario non lo consuma; codici sbagliati, usati e pagina aperta senza QR', async ({ page }) => {
  await prepare(page);
  await scan(page);
  await page.getByRole('button', { name: 'Conferma' }).click();
  await expect(page.getByRole('alert')).toContainText('gestisce già il ricettario');
  await expect(page.getByRole('button', { name: 'Cambia account' })).toBeVisible();
  expect((await dump(page)).gift.redeemedBy).toBeNull();

  await as(page, 'C');
  await scan(page, `TEST${'ZZZZ2222'.repeat(4)}`);
  await page.getByRole('button', { name: 'Conferma' }).click();
  await expect(page.getByRole('heading', { name: 'QR non valido' })).toBeVisible();
  expect((await dump(page)).gift.redeemedBy).toBeNull();

  // un altro QR inquadrato con la pagina già aperta
  await page.evaluate((c) => (location.hash = c), CODE);
  await page.getByRole('button', { name: 'Conferma' }).click();
  await expect(page).toHaveURL(/:\d+\/$/);

  await as(page, 'D');
  await scan(page);
  await expect(page.getByRole('heading', { name: 'QR non valido' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Conferma' })).toHaveCount(0);
  expect(roles(await dump(page))).toEqual({ [PEOPLE.A.email]: 'collaborator', [PEOPLE.C.email]: 'owner' });
});
