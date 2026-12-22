import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { as, fresh, loginAs, logout, noHorizontalOverflow, PEOPLE, SLUG } from './helpers';

// Account personali, amici e ricordi condivisi, sul backend di prova (stesse regole del server, più persone sullo
// stesso «database»). A = Pietro (gestisce il ricettario), B = Seppia (collabora), C = Giorgio (account qualsiasi),
// D = un estraneo. Nomi di fantasia: nessun dato reale.

/** Registra una pastata «libera» dal modulo vero e restituisce l'id del ricordo. `friends`: nomi da invitare. */
async function newMemory(page: Page, title: string, friends: string[] = []): Promise<string> {
  await page.goto('/diario/nuova');
  await page.getByRole('radio', { name: 'Altra ricetta' }).click();
  await page.getByLabel('Nome della ricetta').fill(title);
  await page.getByRole('radio', { name: 'Non so' }).click();
  for (const f of friends) await page.locator('.friend-chip', { hasText: f }).click();
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  return new URL(page.url()).pathname.split('/').pop()!;
}

/** Chiede l'amicizia dalla pagina Amici, cercando lo username esatto. */
async function askFriend(page: Page, username: string) {
  await page.goto('/amici');
  await page.getByLabel('Username esatto').fill(username);
  await page.getByRole('button', { name: 'Cerca' }).click();
  await page.locator('.person-card').getByRole('button', { name: 'Aggiungi amico' }).click();
  await expect(page.locator('.person-card')).toContainText('Richiesta inviata');
}

/** Rende amici due persone passando dall'interfaccia: richiesta di `a`, accettazione di `b`. Alla fine è dentro `b`. */
async function befriend(page: Page, a: keyof typeof PEOPLE, b: keyof typeof PEOPLE) {
  await as(page, b); // l'account deve esistere per essere trovato
  await as(page, a);
  await askFriend(page, PEOPLE[b].username);
  await as(page, b);
  await page.goto('/amici');
  await page.getByRole('button', { name: 'Accetta' }).first().click();
  await expect(page.getByText(new RegExp(`Tu e ${PEOPLE[a].name} siete amici`))).toBeVisible();
}

const notFound = (page: Page) => expect(page.getByRole('heading', { name: 'Ricordo non trovato' })).toBeVisible();

test('registrazione senza invito: benvenuto, nome, username, avatar', async ({ page }) => {
  await fresh(page, '/diario');
  await loginAs(page, PEOPLE.D.email, null, PEOPLE.D.name, { onboard: false });
  // Da qualsiasi pagina si passa prima dal benvenuto, e poi si torna dove si voleva andare.
  await expect(page).toHaveURL(/\/benvenuto\?next=%2Fdiario$/);
  await expect(page.getByRole('heading', { name: 'Crea il tuo profilo' })).toBeVisible();
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(PEOPLE.D.name);
  await expect(page.getByLabel('Username')).toHaveValue('dario.estraneo');
  // La conferma del QR e la privacy non vengono interrotte dal benvenuto.
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible();
  await page.goto('/regalo');
  await expect(page).toHaveURL(/\/regalo$/);
  await page.goto('/profilo');
  await expect(page).toHaveURL(/\/benvenuto\?next=%2Fprofilo$/);

  await page.getByLabel('Username').fill('Dario_E');
  await expect(page.getByLabel('Username')).toHaveValue('dario_e');
  await page.getByRole('radio', { name: 'La scimmietta', exact: true }).click();
  await page.getByRole('button', { name: 'Continua' }).click();
  await expect(page).toHaveURL(/\/profilo$/);
  await expect(page.locator('.profile-hero__name')).toHaveText(PEOPLE.D.name);
  await expect(page.locator('.profile-hero__handle')).toContainText('@dario_e');
  // Nessun ruolo, nessun invito: il diario c'è lo stesso ed è vuoto.
  await page.goto('/diario');
  await expect(page.getByText('Nessun ricordo')).toBeVisible();
  // Chi si è già presentato non rivede il benvenuto.
  await page.goto('/benvenuto');
  await expect(page).not.toHaveURL(/benvenuto/);
});

test('username: già preso, riservato, e quello del regalo', async ({ page }) => {
  await fresh(page, '/');
  await as(page, 'C');
  await loginAs(page, 'nuova@example.com', null, 'Nuova Persona', { onboard: false });
  await expect(page).toHaveURL(/\/benvenuto/);
  const user = page.getByLabel('Username');
  await user.fill('giorgio');
  await page.getByRole('button', { name: 'Continua' }).click();
  await expect(page.getByRole('alert')).toContainText('non disponibile');
  await expect(page).toHaveURL(/\/benvenuto/);
  await user.fill('admin');
  await page.getByRole('button', { name: 'Continua' }).click();
  await expect(page.getByRole('alert')).toContainText('non si può usare');
  await user.fill('a');
  await user.blur();
  await expect(page.getByRole('alert')).toContainText('Almeno 3 caratteri');
  // «seppia» è di chi riscatta il regalo: lo decide il backend.
  await user.fill('seppia');
  await page.getByRole('button', { name: 'Continua' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/benvenuto/);
  await user.fill('nuova.persona');
  await page.getByRole('button', { name: 'Continua' }).click();
  await expect(page).not.toHaveURL(/benvenuto/);
});

test('un ricordo privato non lo vede nessun altro, nemmeno chi gestisce il ricettario', async ({ page }) => {
  await fresh(page, '/diario');
  await as(page, 'C');
  const id = await newMemory(page, 'Carbonara segreta di Giorgio');
  await expect(page.getByText('Visibile solo a te.')).toBeVisible();

  for (const who of ['B', 'A', 'D'] as const) {
    await as(page, who);
    await page.goto('/diario');
    await expect(page.getByText('Nessun ricordo')).toBeVisible();
    await expect(page.locator('body')).not.toContainText('Carbonara segreta');
    await page.goto(`/diario/${id}`);
    await notFound(page);
    await page.goto(`/diario/${id}/modifica`);
    await notFound(page);
    await page.goto('/hall-of-fame');
    await expect(page.getByText('Nessuna classifica')).toBeVisible();
  }
  // Il pannello di chi gestisce il ricettario non contiene diari: né a schermo, né nel backup, né nei dati esportati.
  await as(page, 'A');
  await page.goto('/admin?tab=accessi');
  await expect(page.getByRole('heading', { name: 'Persone con un ruolo' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('giorgio');
  await page.goto('/admin?tab=dati');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Scarica backup' }).click();
  expect(readFileSync((await (await dl).path())!, 'utf8')).not.toContain('Carbonara segreta');
  await page.goto('/profilo');
  const mine = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Scarica i miei dati' }).click();
  const exported = readFileSync((await (await mine).path())!, 'utf8');
  expect(exported).toContain(PEOPLE.A.username);
  expect(exported).not.toContain('Carbonara segreta');
  expect(exported).not.toContain(PEOPLE.C.email);

  // Giorgio invece la ritrova.
  await as(page, 'C');
  await page.goto('/diario');
  await expect(page.locator('.album__item')).toHaveCount(1);
});

test('amicizia: richiesta, notifica, rifiuto, accettazione, rimozione, blocco', async ({ page }) => {
  await fresh(page, '/');
  await as(page, 'C');
  await as(page, 'A');
  await page.goto('/amici');
  await expect(page.getByText("Gli amici vedono solo i ricordi che condividi con loro.")).toBeVisible();
  await expect(page.locator('.my-handle__name')).toHaveText('@pietro');
  // Si cerca solo con lo username esatto.
  await page.getByLabel('Username esatto').fill('giorg');
  await page.getByRole('button', { name: 'Cerca' }).click();
  await expect(page.getByText('Nessun account con questo username')).toBeVisible();
  await askFriend(page, 'giorgio');
  await expect(page.getByRole('heading', { name: 'Richieste inviate' })).toBeVisible();

  // Giorgio: segno dei non letti, notifica, richiesta ricevuta; rifiuta.
  await as(page, 'C');
  await page.goto('/notifiche');
  await expect(page.locator('.notif.is-unread')).toContainText("Pietro Prova ti ha chiesto l'amicizia");
  await expect(page.locator('.unread-badge:visible').first()).toContainText('1');
  await page.locator('.notif').first().click();
  await expect(page).toHaveURL(/\/amici$/);
  await expect(page.locator('.unread-badge:visible')).toHaveCount(0);
  await page.getByRole('button', { name: 'Rifiuta' }).click();
  await expect(page.getByText('Richiesta rifiutata.')).toBeVisible();
  await expect(page.getByText('Nessun amico.')).toBeVisible();

  // Pietro non ha più la richiesta in sospeso; richiede, e stavolta Giorgio accetta dal link condivisibile.
  await as(page, 'A');
  await page.goto('/amici');
  await expect(page.getByRole('heading', { name: 'Richieste inviate' })).toHaveCount(0);
  await askFriend(page, 'giorgio');
  await as(page, 'C');
  await page.goto('/amici?u=pietro');
  await expect(page.locator('.person-card')).toContainText("Ti ha chiesto l'amicizia");
  await page.locator('.person-card').getByRole('button', { name: 'Accetta' }).click();
  await expect(page.locator('.person-card')).toContainText('Siete amici');
  await expect(page.getByRole('heading', { name: /I tuoi amici · 1/ })).toBeVisible();

  // Pietro riceve la notifica dell'accettazione; «segna tutte come lette» azzera il segno.
  await as(page, 'A');
  await page.goto('/notifiche');
  await expect(page.locator('.notif.is-unread')).toContainText('Giorgio Prova ha accettato la tua amicizia');
  await page.getByRole('button', { name: 'Segna tutte come lette' }).click();
  await expect(page.locator('.notif.is-unread')).toHaveCount(0);
  await expect(page.locator('.unread-badge:visible')).toHaveCount(0);

  // Rimozione: sparisce da entrambe le parti.
  await page.goto('/amici');
  await page.getByRole('button', { name: 'Rimuovi Giorgio Prova dagli amici' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Rimuovi', exact: true }).click();
  await expect(page.getByText('Amicizia rimossa.')).toBeVisible();
  await as(page, 'C');
  await page.goto('/amici');
  await expect(page.getByRole('heading', { name: /I tuoi amici · / })).toHaveCount(0);

  // Blocco: chiede conferma, spiega l'effetto; chi è bloccato non trova più l'altra persona.
  await page.getByLabel('Username esatto').fill('pietro');
  await page.getByRole('button', { name: 'Cerca' }).click();
  await page.locator('.person-card').getByRole('button', { name: 'Blocca' }).click();
  await expect(page.getByRole('dialog')).toContainText('ricordi condivisi');
  await page.getByRole('dialog').getByRole('button', { name: 'Blocca' }).click();
  await expect(page.getByRole('heading', { name: 'Persone bloccate' })).toBeVisible();
  await as(page, 'A');
  await page.goto('/amici?u=giorgio');
  await expect(page.getByText('Nessun account con questo username')).toBeVisible();
  // Sbloccare rende di nuovo trovabili, ma l'amicizia non torna da sola.
  await as(page, 'C');
  await page.goto('/amici');
  await page.getByRole('button', { name: 'Sblocca' }).click();
  await as(page, 'A');
  await page.goto('/amici?u=giorgio');
  await expect(page.locator('.person-card').getByRole('button', { name: 'Aggiungi amico' })).toBeVisible();
});

test("l'amicizia non apre il diario", async ({ page }) => {
  await fresh(page, '/');
  await as(page, 'C');
  const id = await newMemory(page, 'Amatriciana di Giorgio');
  await befriend(page, 'A', 'C');
  await as(page, 'A');
  await page.goto('/diario');
  await expect(page.getByText('Nessun ricordo')).toBeVisible();
  await expect(page.locator('#inviti')).toHaveCount(0);
  await page.goto(`/diario/${id}`);
  await notFound(page);
  await page.goto('/profilo');
  await expect(page.locator('.profile-stat', { hasText: 'Ricordi' }).locator('.profile-stat__n')).toHaveText('0');
  await expect(page.locator('.profile-stat', { hasText: 'Amico' }).locator('.profile-stat__n')).toHaveText('1');
});

test('profilo e diario contano gli stessi ricordi: miei e condivisi accettati, non gli inviti; concordanze; revoca', async ({ page }) => {
  test.setTimeout(90_000);
  await fresh(page, '/');
  await befriend(page, 'A', 'C');
  await as(page, 'A');
  const id = await newMemory(page, 'Pasta del collaudo', ['Giorgio Prova']);
  const stats = page.locator('.profile-stats');
  const preview = page.locator('.profile-diary');
  const nudge = page.getByText('Il diario è vuoto.');
  const count = page.locator('.diary__count');

  // invito in attesa: non conta e il diario è davvero vuoto
  await as(page, 'C');
  await page.goto('/profilo');
  await expect(stats.locator('.profile-stat').nth(0)).toHaveText('0Ricordi');
  await expect(stats.locator('.profile-stat').last()).toHaveText('1Amico');
  await expect(nudge).toBeVisible();
  await expect(preview).toHaveCount(0);

  // accettato, nessun ricordo mio: conta uno, si vede nell'anteprima, il diario non è vuoto; le foto mie restano zero
  await page.goto('/diario');
  await page.locator('.invite').getByRole('button', { name: 'Accetta' }).click();
  await expect(count).toHaveText('1 ricordo condiviso con te');
  await page.goto('/profilo');
  await expect(stats.locator('.profile-stat').nth(0)).toHaveText('1Ricordo');
  await expect(stats.locator('.profile-stat').nth(1)).toHaveText('0Foto');
  await expect(nudge).toHaveCount(0);
  await expect(preview.getByRole('listitem')).toHaveCount(1);
  await expect(preview).toContainText('Pasta del collaudo');
  await expect(preview).toContainText('Condiviso da Pietro Prova');

  // con uno mio diventano due, senza doppioni
  await newMemory(page, 'Solo di Giorgio');
  await page.goto('/profilo');
  await expect(stats.locator('.profile-stat').nth(0)).toHaveText('2Ricordi');
  await expect(preview.getByRole('listitem')).toHaveCount(2);
  await page.goto('/diario');
  await expect(count).toHaveText('2 ricordi, di cui 1 condiviso con te');

  // Pietro toglie l'accesso: resta solo quello di Giorgio
  await as(page, 'A');
  await page.goto(`/diario/${id}`);
  await page.getByRole('button', { name: 'Persone' }).click();
  await page.getByRole('dialog').locator('.friend-chip', { hasText: 'Giorgio Prova' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Salva' }).click();
  await expect(page.locator('.memory__person')).toHaveCount(0);
  await as(page, 'C');
  await page.goto('/profilo');
  await expect(stats.locator('.profile-stat').nth(0)).toHaveText('1Ricordo');
  await expect(preview).toContainText('Solo di Giorgio');
  await expect(preview).not.toContainText('Pasta del collaudo');
  await page.goto('/diario');
  await expect(count).toHaveText('1 ricordo');
});

test('preferite: una al singolare, due al plurale', async ({ page }) => {
  await fresh(page, '/ricette');
  await as(page, 'A');
  const tile = page.locator('.profile-stat').nth(2);
  for (const [already, expected] of [[0, '1Preferita'], [1, '2Preferite']] as const) {
    await page.goto('/ricette');
    await expect(page.locator('.card__fav.is-on')).toHaveCount(already);
    await page.getByRole('button', { name: /^Aggiungi .* ai preferiti$/ }).first().click();
    await expect(page.locator('.card__fav.is-on')).toHaveCount(already + 1);
    await page.goto('/profilo');
    await expect(tile).toHaveText(expected);
  }
});

test('ricordo condiviso: invito, accettazione, visibilità ai soli partecipanti, voto, uscita, rifiuto, revoca', async ({ page }) => {
  test.setTimeout(90_000);
  await fresh(page, '/');
  await befriend(page, 'A', 'C');
  await befriend(page, 'A', 'B');
  await as(page, 'A');
  const id = await newMemory(page, 'Pasta del collaudo', ['Giorgio Prova']);
  await expect(page.getByText('Invito inviato.')).toBeVisible();
  await expect(page.locator('.memory__person')).toContainText('invito in attesa');

  // Giorgio: l'invito è in evidenza, ma finché non accetta il ricordo non si apre.
  await as(page, 'C');
  await page.goto(`/diario/${id}`);
  await notFound(page);
  await page.goto('/diario');
  const invite = page.locator('.invite');
  await expect(invite).toContainText('Pietro Prova');
  await expect(invite).toContainText('Pasta del collaudo');
  await expect(page.locator('.album__item')).toHaveCount(0);
  // Seppia è amica di Pietro ma non è invitata: non vede niente.
  await as(page, 'B');
  await page.goto('/diario');
  await expect(page.locator('.invite')).toHaveCount(0);
  await page.goto(`/diario/${id}`);
  await notFound(page);

  // Giorgio accetta: il ricordo entra nel suo diario come «di @pietro»; legge, vota, non modifica.
  await as(page, 'C');
  await page.goto('/diario');
  await page.locator('.invite').getByRole('button', { name: 'Accetta' }).click();
  await expect(page.locator('.album__item')).toContainText('di @pietro');
  await page.locator('.album__item a').click();
  await expect(page.getByText('Un ricordo di Pietro Prova')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Modifica' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Elimina', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Aggiungi foto' })).toBeVisible();
  await page.getByLabel('Il tuo voto').selectOption('9');
  await expect(page.locator('.scores')).toContainText('Giorgio Prova');
  await expect(page.locator('.scores')).toContainText('9/10');
  await page.goto(`/diario/${id}/modifica`);
  await expect(page.getByText('Non puoi modificare questo ricordo')).toBeVisible();

  // Pietro vede il voto di Giorgio e lo stato dell'invito; il voto altrui non è modificabile dal suo modulo.
  await as(page, 'A');
  await page.goto(`/diario/${id}`);
  await expect(page.locator('.memory__person')).toContainText('nel ricordo');
  await expect(page.locator('.scores')).toContainText('9/10');
  await page.getByRole('link', { name: 'Modifica' }).click();
  await expect(page.locator('.score-inputs__fixed')).toContainText('Giorgio Prova');
  await expect(page.locator('select[id="s-Giorgio Prova"]')).toHaveCount(0);

  // Giorgio esce: il ricordo sparisce dal suo diario, e il suo voto dal ricordo.
  await as(page, 'C');
  await page.goto(`/diario/${id}`);
  await page.getByRole('button', { name: 'Esci dal ricordo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Esci dal ricordo' }).click();
  await expect(page).toHaveURL(/\/diario$/);
  await expect(page.locator('.album__item')).toHaveCount(0);
  await page.goto(`/diario/${id}`);
  await notFound(page);
  await as(page, 'A');
  await page.goto(`/diario/${id}`);
  await expect(page.locator('.scores')).toHaveCount(0);

  // Nuovo invito a Giorgio (dalla scheda «Persone») e a Seppia: Giorgio rifiuta, Seppia accetta.
  await page.getByRole('button', { name: /Persone|Condividi/ }).click();
  const sheet = page.getByRole('dialog');
  if ((await sheet.locator('.friend-chip', { hasText: 'Giorgio Prova' }).getAttribute('aria-pressed')) !== 'true') await sheet.locator('.friend-chip', { hasText: 'Giorgio Prova' }).click();
  await sheet.locator('.friend-chip', { hasText: 'Seppia Prova' }).click();
  await sheet.getByRole('button', { name: 'Salva' }).click();
  await expect(page.locator('.memory__person')).toHaveCount(2);
  await as(page, 'C');
  await page.goto('/diario');
  await page.locator('.invite').getByRole('button', { name: 'Rifiuta' }).click();
  await expect(page.locator('.invite')).toHaveCount(0);
  await expect(page.locator('.album__item')).toHaveCount(0);
  await as(page, 'B');
  await page.goto('/diario');
  await page.locator('.invite').getByRole('button', { name: 'Accetta' }).click();
  await expect(page.locator('.album__item')).toHaveCount(1);
  // Chi partecipa vede solo chi ha accettato: non chi ha rifiutato.
  await page.locator('.album__item a').click();
  await expect(page.locator('body')).not.toContainText('Giorgio');

  // Pietro vede chi ha rifiutato e revoca l'accesso a Seppia: per lei il ricordo sparisce.
  await as(page, 'A');
  await page.goto(`/diario/${id}`);
  await expect(page.locator('.memory__person', { hasText: 'Giorgio Prova' })).toContainText('ha rifiutato');
  await page.getByRole('button', { name: 'Persone' }).click();
  await page.getByRole('dialog').locator('.friend-chip', { hasText: 'Seppia Prova' }).click();
  await expect(page.getByRole('dialog')).toContainText('non vedrà più il ricordo');
  await page.getByRole('dialog').getByRole('button', { name: 'Salva' }).click();
  await expect(page.locator('.memory__person', { hasText: 'Seppia Prova' })).toHaveCount(0);
  await as(page, 'B');
  await page.goto('/diario');
  await expect(page.locator('.album__item')).toHaveCount(0);
  await page.goto(`/diario/${id}`);
  await notFound(page);
});

test('preferiti e lista della spesa sono separati per account e seguono la persona', async ({ page }) => {
  await fresh(page, `/ricette/${SLUG}`);
  await as(page, 'A');
  await page.getByRole('button', { name: 'Preferita' }).click();
  await expect(page.getByRole('button', { name: 'Preferita' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Spesa' }).click();
  await page.goto('/spesa');
  await page.getByLabel('Aggiungi alla lista').fill('pane di Pietro');
  await page.getByRole('button', { name: 'Aggiungi', exact: true }).click();
  await expect(page.locator('.shop-item').filter({ hasText: 'pane di Pietro' })).toBeVisible();
  // Uscendo dal profilo le ultime modifiche partono verso l'account (nessuna richiesta per tasto: salvataggio rimandato).
  await page.goto('/profilo');
  await page.getByRole('button', { name: 'Esci', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Accedi al tuo profilo' })).toBeVisible();

  await as(page, 'C');
  await page.goto('/spesa');
  await expect(page.getByText('La lista è vuota')).toBeVisible();
  await page.goto(`/ricette/${SLUG}`);
  await expect(page.getByRole('button', { name: 'Preferita' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Spesa' }).click();
  await page.goto('/spesa');
  await expect(page.locator('body')).not.toContainText('pane di Pietro');
  await page.getByLabel('Aggiungi alla lista').fill('latte di Giorgio');
  await page.getByRole('button', { name: 'Aggiungi', exact: true }).click();
  await expect(page.locator('.shop-item').filter({ hasText: 'latte di Giorgio' })).toBeVisible();
  await page.goto('/profilo');
  await expect(page.locator('.profile-stat', { hasText: 'Preferite' }).locator('.profile-stat__n')).toHaveText('0');
  await page.getByRole('button', { name: 'Esci', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Accedi al tuo profilo' })).toBeVisible();

  // Pietro rientra (anche su un dispositivo «pulito»): ritrova le sue cose, e solo le sue.
  await as(page, 'A');
  await page.goto('/spesa');
  await expect(page.locator('.shop-item').filter({ hasText: 'pane di Pietro' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('latte di Giorgio');
  await page.goto(`/ricette/${SLUG}`);
  await expect(page.getByRole('button', { name: 'Preferita' })).toHaveAttribute('aria-pressed', 'true');
});

/** Tutto ciò che di personale può restare su un dispositivo, letto dalla pagina. */
async function deviceResidue(page: Page) {
  return page.evaluate(async () => {
    const keys = Object.keys(localStorage).filter((k) => k !== 'pastata:e2e-db' && k !== 'pastata:theme' && !/^pastata:(live|demo):recipe-rows:/.test(k));
    return {
      local: keys.filter((k) => !['[]', '{}', 'null', '""'].includes(localStorage.getItem(k) ?? '')),
      localDump: keys.map((k) => localStorage.getItem(k)).join('\n'),
      session: Object.keys(sessionStorage),
      caches: (await caches.keys()).filter((n) => n.startsWith('pastata-private')),
      apiCached: (await Promise.all((await caches.keys()).map(async (n) => (await (await caches.open(n)).keys()).map((r) => new URL(r.url).pathname)))).flat().filter((p) => p.startsWith('/api/')),
    };
  });
}

test('uscita e cambio account sullo stesso dispositivo: non resta niente di chi c’era prima', async ({ page }) => {
  await fresh(page, '/');
  await as(page, 'A');
  await newMemory(page, 'Ricordo di Pietro');
  await page.goto(`/ricette/${SLUG}`);
  await page.getByRole('button', { name: 'Preferita' }).click();
  await page.getByRole('button', { name: 'Spesa' }).click();
  await page.goto('/in-casa?ing=limone');
  await expect(page).toHaveURL(/\/in-casa$/);
  await expect(page.locator('.match').first()).toBeVisible();
  // Residui «tipici» di una sessione: una chiave privata, qualcosa in sessionStorage, una cache privata.
  await page.evaluate(async () => {
    localStorage.setItem('pastata:private:bozza', JSON.stringify({ testo: 'appunto di Pietro' }));
    sessionStorage.setItem('qualcosa', 'di Pietro');
    await (await caches.open('pastata-private-foto')).put('/finta-foto', new Response('x'));
  });
  await page.goto('/profilo');
  await expect(page.locator('.profile-hero__name')).toHaveText('Pietro Prova');

  // 1) Uscita esplicita dal profilo.
  await page.getByRole('button', { name: 'Esci', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Accedi al tuo profilo' })).toBeVisible();
  let left = await deviceResidue(page);
  expect(left.local).toEqual([]);
  expect(left.localDump).not.toMatch(/Pietro|limone|pietro@/);
  expect(left.session).toEqual([]);
  expect(left.caches).toEqual([]);
  expect(left.apiCached).toEqual([]);
  // Lo stato dell'app è vuoto, senza ricaricare la pagina.
  await expect(page.locator('body')).not.toContainText('Pietro');
  await page.getByRole('link', { name: 'Diario' }).first().click();
  await expect(page.getByRole('heading', { name: 'Accesso richiesto' })).toBeVisible();

  // 2) Entra Giorgio sullo stesso dispositivo: trova solo il suo (cioè niente).
  await as(page, 'C');
  await expect(page.getByText('Nessun ricordo')).toBeVisible();
  await page.goto('/spesa');
  await expect(page.getByText('La lista è vuota')).toBeVisible();
  await page.goto('/in-casa');
  await expect(page.locator('.match')).toHaveCount(0);
  await page.goto('/profilo');
  await expect(page.locator('.profile-hero__name')).toHaveText('Giorgio Prova');
  await expect(page.locator('body')).not.toContainText(/Pietro|pietro@example\.com/);
  for (const stat of ['Ricordi', 'Preferite', 'Amici']) await expect(page.locator('.profile-stat', { hasText: stat }).locator('.profile-stat__n')).toHaveText('0');

  // 3) Cambio di account senza uscita (la sessione passa a un'altra persona): stessa pulizia, senza ricaricare.
  await newMemory(page, 'Ricordo di Giorgio');
  await page.goto(`/ricette/${SLUG}`);
  await page.getByRole('button', { name: 'Spesa' }).click();
  await page.goto('/diario');
  await expect(page.locator('.album__item')).toHaveCount(1);
  await as(page, 'D');
  await expect(page.getByText('Nessun ricordo')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Ricordo di Giorgio');
  left = await deviceResidue(page);
  expect(left.localDump).not.toMatch(/Giorgio|giorgio@/);
  expect(left.session).toEqual([]);
  await page.goto('/spesa');
  await expect(page.getByText('La lista è vuota')).toBeVisible();

  // 4) Sessione chiusa altrove (scaduta, o «esci da tutti i dispositivi»): al ritorno il dispositivo è pulito.
  await logout(page);
  await expect(page.getByText('La lista è vuota')).toBeVisible();
  left = await deviceResidue(page);
  expect(left.local).toEqual([]);
});

test('eliminazione dell’account: spariscono diario, amicizie e ricordi condivisi scritti da me', async ({ page }) => {
  await fresh(page, '/');
  await befriend(page, 'C', 'A');
  await as(page, 'C');
  const id = await newMemory(page, 'Ultima pasta di Giorgio', ['Pietro Prova']);
  await as(page, 'A');
  await page.goto('/diario');
  await page.locator('.invite').getByRole('button', { name: 'Accetta' }).click();
  await expect(page.locator('.album__item')).toHaveCount(1);
  // Chi gestisce il ricettario da solo non può eliminarsi finché non passa la gestione.
  await page.goto('/profilo');
  await page.getByRole('button', { name: 'Elimina il mio account' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Elimina account' }).click();
  await expect(page.getByText(/prima passa la gestione/)).toBeVisible();
  await expect(page.locator('.profile-hero__name')).toHaveText('Pietro Prova');

  await as(page, 'C');
  await page.goto('/profilo');
  await page.getByRole('button', { name: 'Elimina il mio account' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('il tuo diario, le tue foto, le tue amicizie');
  await expect(dialog).toContainText('spariscono anche dal loro diario');
  await dialog.getByRole('button', { name: 'Elimina account' }).click();
  await expect(page.getByText('Account eliminato.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Accedi al tuo profilo' })).toBeVisible();
  expect((await deviceResidue(page)).local).toEqual([]);

  // Per Pietro: il ricordo condiviso non c'è più, l'amicizia nemmeno, e lo username non esiste.
  await as(page, 'A');
  await page.goto('/diario');
  await expect(page.getByText('Nessun ricordo')).toBeVisible();
  await page.goto(`/diario/${id}`);
  await notFound(page);
  await page.goto('/amici?u=giorgio');
  await expect(page.getByText('Nessun account con questo username')).toBeVisible();
  await expect(page.getByRole('heading', { name: /I tuoi amici · / })).toHaveCount(0);
});

test('pagine nuove: nessuno scorrimento orizzontale a 320, 390, 1440 e 2560 px', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'le larghezze si impostano qui: basta un progetto');
  test.setTimeout(120_000);
  await fresh(page, '/');
  await befriend(page, 'A', 'C');
  await befriend(page, 'B', 'C');
  await as(page, 'A');
  await newMemory(page, 'Invito in sospeso con un titolo decisamente lungo per vedere se va a capo', ['Giorgio Prova']);
  await as(page, 'C');
  const id = await newMemory(page, 'Pasta con un nome lunghissimo-senza-spazi-per-mettere-alla-prova-gli-a-capo', ['Seppia Prova']);
  // Una richiesta di amicizia in arrivo, così la pagina Amici ha tutte le sue sezioni.
  await as(page, 'D');
  await askFriend(page, 'giorgio');
  await as(page, 'C');
  const pages = ['/profilo', '/diario', '/diario/nuova', `/diario/${id}`, `/diario/${id}/modifica`, '/amici', '/amici?u=seppia.prova', '/notifiche', '/privacy'];
  for (const width of [320, 390, 1440, 2560]) {
    await page.setViewportSize({ width, height: width < 600 ? 780 : 1200 });
    for (const p of pages) {
      await page.goto(p);
      await expect(page.locator('#main h1, #main h2').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await noHorizontalOverflow(page);
    }
  }
  // Il benvenuto e il profilo di chi non ha fatto l'accesso.
  await loginAs(page, 'nuovo@example.com', null, 'Nome Davvero Molto Lungo Per Una Persona', { onboard: false });
  for (const width of [320, 390, 1440, 2560]) {
    await page.setViewportSize({ width, height: width < 600 ? 780 : 1200 });
    await page.goto('/benvenuto');
    await expect(page.getByRole('heading', { name: 'Crea il tuo profilo' })).toBeVisible();
    await noHorizontalOverflow(page);
  }
  await logout(page);
  for (const width of [320, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    for (const p of ['/profilo', '/amici', '/notifiche']) {
      await page.goto(p);
      await expect(page.locator('#main h1, #main h2').first()).toBeVisible();
      await noHorizontalOverflow(page);
    }
  }
});
