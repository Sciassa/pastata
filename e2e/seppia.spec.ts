import { expect, test, type Page } from '@playwright/test';
import { fresh, loginAs, noHorizontalOverflow } from './helpers';

/**
 * Le ricette di Seppia, nel browser. Il backend è quello di prova (memoria del browser) e il «modello» della riscrittura
 * è una risposta preparata dal test: qui si verifica l'interfaccia, non Workers AI.
 */
const EXAMPLE = 'spaghetti-aglio-olio-e-peperoncino-esempio';
const TEXT =
  "taglio l'aglio a fettine e lo faccio dorare in padella con l'olio e il peperoncino per 2 minuti a fuoco dolce. intanto cuocio i rigatoni al dente, li scolo e li salto nella padella. alla fine metto il prezzemolo";
const GOOD = {
  steps: [
    { text: "Taglia l'aglio a fettine e fallo dorare in padella con l'olio e il peperoncino per 2 minuti, a fuoco dolce.", minutes: 2, timerMin: 2, technique: 'saute' },
    { text: 'Intanto cuoci i rigatoni al dente, scolali e saltali nella padella.', minutes: null, timerMin: null, technique: 'boil' },
    { text: 'Alla fine aggiungi il prezzemolo.', minutes: null, timerMin: null, technique: null },
  ],
  warnings: [],
  missingInformation: [],
};
const INVENTED = { ...GOOD, steps: [...GOOD.steps.slice(0, 2), { text: 'Alla fine aggiungi il prezzemolo e una grattugiata di pecorino.', minutes: null, timerMin: null, technique: null }] };

type Hooks = { login: (e: string, r: string | null, n: string, o?: { seppia?: boolean }) => void; logout: () => void; setTestModel: (o: unknown) => void };
const hooks = async (page: Page, fn: (h: Hooks, arg: unknown) => void, arg?: unknown) => {
  // Subito dopo un cambio di pagina il backend di prova può non essere ancora caricato: si aspetta.
  await page.waitForFunction(() => '__pastataE2E' in window);
  return page.evaluate(([f, a]) => new Function('h', 'a', `return (${f})(h, a)`)((window as unknown as { __pastataE2E: Hooks }).__pastataE2E, a), [fn.toString(), arg] as const);
};

async function loginSeppia(page: Page) {
  await page.waitForFunction(() => '__pastataE2E' in window);
  await hooks(page, (h) => h.login('seppia@test.local', 'owner', 'Seppia', { seppia: true }));
}
const saved = (page: Page) => expect(page.locator('.save-badge')).toHaveText(/Salvata$/, { timeout: 10_000 });
const next = (page: Page) => page.getByRole('button', { name: 'Avanti' }).click();

async function addIngredient(page: Page, i: number, name: string, qty: string | null, unit: string, group: string) {
  await page.getByRole('button', { name: 'Ingrediente', exact: true }).click();
  const row = page.locator('.edit-row').nth(i);
  await row.getByLabel('Ingrediente', { exact: true }).fill(name);
  await row.getByLabel('Unità').selectOption(unit);
  if (qty !== null) await row.getByLabel('Quantità').fill(qty);
  await row.getByLabel('Gruppo').selectOption(group);
}

test('sezione pubblica: chiunque legge la ricetta di esempio con il suo segno, nessuno strumento per scrivere', async ({ page, isMobile }) => {
  await fresh(page);
  // dalla home
  await page.locator('.seppia-banner').click();
  await expect(page).toHaveURL(/\/le-ricette-di-seppia$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Le ricette di Seppia' })).toBeVisible();
  await expect(page.locator('.card')).toHaveCount(1);
  await expect(page.locator('.card .seppia-badge')).toContainText('di Seppia');
  await expect(page.getByRole('link', { name: /Aggiungi ricetta/ })).toHaveCount(0);
  await expect(page.locator('.seppia-notebook')).toHaveCount(0);
  await noHorizontalOverflow(page);

  // scheda: provenienza dichiarata, nessuna fonte esterna finta, nessun comando di modifica
  await page.locator('.card a').first().click();
  await expect(page).toHaveURL(new RegExp(`/ricette/${EXAMPLE}$`));
  await expect(page.locator('.seppia-origin')).toContainText('Ricetta di esempio');
  await expect(page.locator('body')).not.toContainText('Pietro');
  await expect(page.getByText(/Fonte verificata|Leggi l’originale/)).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Modifica/ })).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('€');
  await noHorizontalOverflow(page);

  // dal catalogo: collegamento con conteggio vero e filtro di provenienza
  await page.goto('/ricette');
  await expect(page.locator('.seppia-link')).toContainText('Le ricette di Seppia · 1');
  const total = Number((await page.locator('.page-head .t-data, .catalog__head .t-data').first().textContent())!.match(/\d+/)![0]);
  if (isMobile) await page.getByRole('button', { name: /Filtri/ }).click();
  const scope = isMobile ? page.getByRole('dialog') : page.locator('.catalog__side');
  await scope.getByRole('button', { name: 'Le ricette di Seppia' }).click();
  await expect(page).toHaveURL(/da=seppia/);
  if (isMobile) await page.getByRole('button', { name: /Mostra 1 ricetta/ }).click();
  await expect(page.locator('.results-count')).toHaveText('1 ricetta');
  // si spegne con lo stesso comando e tornano tutte
  if (isMobile) await page.getByRole('button', { name: /Filtri/ }).click();
  await expect(scope.getByRole('button', { name: 'Le ricette di Seppia' })).toHaveAttribute('aria-pressed', 'true');
  await scope.getByRole('button', { name: 'Le ricette di Seppia' }).click();
  if (isMobile) await page.getByRole('button', { name: /^Mostra / }).click();
  await expect(page.locator('.results-count')).toHaveText(`${total} ricette`);
  await expect(page).not.toHaveURL(/da=/);

  // l'editor non si apre: né da ospite, né da chi ha un ruolo ma non ha ricevuto il regalo
  await page.goto('/le-ricette-di-seppia/nuova');
  await expect(page.getByRole('heading', { name: 'Accesso riservato' })).toBeVisible();
  await loginAs(page, 'pietro@test.local', 'owner', 'Pietro');
  await page.goto(`/le-ricette-di-seppia/${EXAMPLE}/modifica`);
  await expect(page.getByRole('heading', { name: 'Accesso riservato' })).toBeVisible();
  await page.goto('/le-ricette-di-seppia');
  await expect(page.locator('.card')).toHaveCount(1);
  await expect(page.getByRole('link', { name: /Aggiungi ricetta/ })).toHaveCount(0);
  // nel pannello la ricetta di Seppia compare, ma senza comandi per modificarla, archiviarla o eliminarla
  await page.goto('/admin');
  await page.getByRole('tab', { name: /Ricette/ }).click();
  await page.getByPlaceholder('Cerca per titolo o numero').fill('aglio, olio e peperoncino');
  const row = page.locator('.admin-row').filter({ hasText: 'di Seppia' });
  await expect(row).toHaveCount(1);
  await expect(row.locator('button, .admin-row__tools a')).toHaveCount(0);
});

test('Seppia scrive una ricetta: bozza, ripresa, riscrittura, pubblicazione, modifica, archivio, eliminazione', async ({ page }) => {
  test.setTimeout(120_000);
  await fresh(page, '/ricette');
  const count = page.locator('.seppia-link');
  await expect(count).toContainText('· 1');
  await loginSeppia(page);

  // --- bozza: si scrive un pezzo, si esce, si riprende ---
  await page.goto('/le-ricette-di-seppia');
  await page.getByRole('link', { name: /Aggiungi ricetta/ }).click();
  await expect(page).toHaveURL(/\/le-ricette-di-seppia\/[\w-]+\/modifica$/);
  const editUrl = page.url();
  await page.getByLabel('Titolo').fill('Rigatoni di mezzanotte');
  await page.getByLabel('Descrizione breve').fill('Aglio, olio e peperoncino, ma con i rigatoni: la pasta di quando si torna tardi.');
  await page.getByLabel(/Note personali/).fill('Nata una sera che gli spaghetti erano finiti.');
  await page.getByLabel('Formato di pasta').selectOption('rigatoni');
  await saved(page);
  await noHorizontalOverflow(page);

  await page.goto('/le-ricette-di-seppia');
  const notebook = page.locator('.seppia-notebook');
  await expect(notebook.getByText('Rigatoni di mezzanotte')).toBeVisible();
  await expect(notebook.locator('.pill')).toHaveText('Bozza');
  await expect(page.locator('.card')).toHaveCount(1); // la bozza non è pubblica
  await notebook.getByRole('link', { name: /Rigatoni di mezzanotte/ }).click();
  await expect(page).toHaveURL(editUrl);
  await expect(page.getByLabel('Titolo')).toHaveValue('Rigatoni di mezzanotte');

  // --- ingredienti ---
  await next(page);
  await addIngredient(page, 0, 'rigatoni', '200', 'g', 'pasta');
  await addIngredient(page, 1, 'aglio', '2', 'spicchio', 'condimento');
  await addIngredient(page, 2, 'peperoncino', '1', 'pz', 'condimento');
  await addIngredient(page, 3, "olio extravergine d'oliva", '4', 'cucchiaio', 'dispensa');
  await addIngredient(page, 4, 'prezzemolo', null, 'qb', 'guarnizione');
  await saved(page);

  // --- procedimento: racconto libero, riordino senza AI, poi proposta del «modello» ---
  await next(page);
  const go = page.getByRole('button', { name: /Riscrivi in stile PASTATA/ });
  await expect(go).toBeDisabled();
  await page.getByRole('textbox', { name: 'Descrivi la preparazione' }).fill(TEXT);
  await go.click();
  const proposal = page.getByLabel('Proposta di riscrittura');
  await expect(proposal.getByRole('heading', { name: 'Riordino automatico' })).toBeVisible();
  await expect(proposal).toContainText('riordino automatico'); // non si spaccia per riscrittura
  await proposal.getByRole('button', { name: 'Usa questa versione' }).click();
  await expect(page.getByLabel('Passaggio 1', { exact: true })).toHaveValue(/aglio a fettine/i);
  await expect(page.getByRole('textbox', { name: 'Descrivi la preparazione' })).toHaveValue(TEXT); // il racconto non si tocca

  // una proposta che inventa un ingrediente non si può applicare così com'è
  await hooks(page, (h, out) => h.setTestModel(out), INVENTED);
  await go.click();
  await expect(proposal.getByRole('heading', { name: 'La proposta' })).toBeVisible();
  await expect(proposal.getByText('La proposta non corrisponde al testo originale')).toBeVisible();
  await expect(proposal.locator('.rewrite__flag').first()).toContainText('pecorino');
  await expect(proposal.getByRole('button', { name: 'Usa questa versione' })).toBeDisabled();
  await proposal.getByRole('button', { name: 'Confronta con il testo originale' }).click();
  await expect(proposal.locator('.rewrite__original-text')).toHaveText(TEXT);
  await noHorizontalOverflow(page);
  await proposal.getByRole('button', { name: 'Torna all’originale' }).click();
  await expect(proposal).toHaveCount(0);

  // una proposta fedele: prima di sostituire i passaggi già scritti chiede conferma, e si può tornare indietro
  await hooks(page, (h, out) => h.setTestModel(out), GOOD);
  await go.click();
  await expect(proposal.getByRole('heading', { name: 'La proposta' })).toBeVisible();
  await expect(proposal.locator('.rewrite__steps li')).toHaveCount(3);
  await proposal.getByRole('button', { name: 'Usa questa versione' }).click();
  const confirm = page.getByRole('dialog', { name: 'Sostituire i passaggi?' });
  await confirm.getByRole('button', { name: 'Sostituisci' }).click();
  await expect(page.getByLabel('Passaggio 1', { exact: true })).toHaveValue(GOOD.steps[0]!.text);
  await expect(page.getByLabel('Passaggio 3', { exact: true })).toHaveValue('Alla fine aggiungi il prezzemolo.');
  await expect(page.getByRole('button', { name: 'Ripristina i passaggi precedenti' })).toBeVisible();
  // correzione a mano di un passaggio
  await page.getByLabel('Passaggio 3', { exact: true }).fill('Alla fine aggiungi il prezzemolo tritato e servi subito.');
  await saved(page);

  // --- tempi e voti: il totale e la velocità si calcolano da soli, e si possono decidere a mano ---
  await next(page);
  await page.getByLabel('Preparazione (min)').fill('5');
  await page.getByLabel('Cottura (min)').fill('13');
  const total = page.getByRole('group', { name: 'Tempo totale' });
  await expect(total).toContainText('18 min');
  await total.getByRole('radio', { name: 'Imposta a mano' }).click();
  await total.getByLabel('Tempo totale, in minuti').fill('15');
  await expect(total).toContainText('Valore calcolato: 18 min');
  await page.getByRole('group', { name: 'Costo' }).getByRole('radio', { name: /^1/ }).click();
  await page.getByRole('group', { name: 'Difficoltà' }).getByRole('radio', { name: /^1/ }).click();
  await expect(page.getByRole('group', { name: 'Allergeni' })).toContainText('Glutine');

  // --- da bere e disegno ---
  await next(page);
  await page.getByRole('button', { name: 'Usa la proposta' }).click();
  await noHorizontalOverflow(page);

  // --- anteprima e pubblicazione ---
  await next(page);
  await expect(page.locator('.seppia-preview')).toContainText('Rigatoni di mezzanotte');
  await expect(page.locator('.seppia-preview')).toContainText('15 min');
  await saved(page);
  await page.getByRole('button', { name: 'Pubblica la ricetta' }).click();
  await expect(page).toHaveURL(/\/ricette\/rigatoni-di-mezzanotte/);
  const slug = new URL(page.url()).pathname.split('/').pop()!;
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Rigatoni di mezzanotte/);
  await expect(page.locator('.seppia-badge').first()).toBeVisible();
  await expect(page.locator('.seppia-origin')).toContainText('Ricetta originale di Seppia');
  await expect(page.locator('.seppia-origin')).toContainText('Nata una sera che gli spaghetti erano finiti.');
  await expect(page.locator('body')).not.toContainText(TEXT.slice(0, 40)); // il racconto resta privato

  // porzioni da 1 a 8, come le ricette del ricettario
  const pasta = page.locator('.ing').filter({ hasText: 'rigatoni' }).locator('.ing__qty');
  await expect(pasta).toHaveText('200 g');
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Una persona in più' }).click();
  await expect(page.getByText('8 persone')).toBeVisible();
  await expect(pasta).toHaveText('800 g');
  await expect(page.getByRole('button', { name: 'Una persona in più' })).toBeDisabled();
  for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'Una persona in meno' }).click();
  await expect(pasta).toHaveText('100 g');
  await page.getByRole('button', { name: 'Una persona in più' }).click();
  await page.getByRole('button', { name: 'Una persona in più' }).click();
  await expect(pasta).toHaveText('300 g');

  // spesa e modalità cucina
  await page.getByRole('button', { name: 'Spesa' }).click();
  await page.goto('/spesa');
  await expect(page.locator('.shop-item').filter({ hasText: 'rigatoni' })).toContainText('300 g');
  await page.goto(`/ricette/${slug}/cucina`);
  await page.getByRole('button', { name: /Inizia/ }).click();
  await expect(page.getByText('Passaggio 1 di 3')).toBeVisible();
  await expect(page.getByRole('button', { name: /Avvia timer/ })).toBeVisible();
  await noHorizontalOverflow(page);

  // --- ora è pubblica: catalogo, sezione, estrazione, anche per chi non ha fatto l'accesso ---
  await hooks(page, (h) => h.logout());
  await page.goto('/ricette');
  await expect(count).toContainText('· 2');
  await page.goto('/le-ricette-di-seppia');
  await expect(page.locator('.card')).toHaveCount(2);
  // la ricerca della sezione accetta gli spazi, come quella del catalogo
  const find = page.getByRole('searchbox', { name: 'Cerca tra le ricette di Seppia' });
  await find.pressSequentially('aglio, olio e ');
  await expect(find).toHaveValue('aglio, olio e ');
  await find.pressSequentially('peperoncino');
  await expect(find).toHaveValue('aglio, olio e peperoncino');
  await expect(page.locator('.card').first()).toContainText('aglio, olio e peperoncino');
  await page.getByRole('button', { name: 'Cancella ricerca' }).click();
  await expect(page.locator('.card')).toHaveCount(2);
  await expect(page.locator('.card').first()).toContainText('Rigatoni di mezzanotte'); // le ultime scritte per prime
  await expect(page.locator('.seppia-notebook')).toHaveCount(0);
  await page.locator('#main').getByPlaceholder('Ricetta o ingrediente').fill('rigatoni');
  await expect(page.locator('.card')).toHaveCount(1);
  await page.goto(`/ricette/${slug}`);
  await expect(page.getByRole('link', { name: /Modifica/ })).toHaveCount(0);

  // --- modifica dopo la pubblicazione: resta privata finché non viene pubblicata ---
  await loginSeppia(page);
  await page.goto(`/ricette/${slug}`);
  await page.getByRole('link', { name: /Modifica/ }).click();
  await expect(page).toHaveURL(editUrl);
  await page.getByLabel('Titolo').fill('Rigatoni di mezzanotte (versione due)');
  await saved(page);
  await page.goto('/le-ricette-di-seppia');
  await expect(page.locator('.seppia-notebook .pill')).toHaveText('Modifiche da pubblicare');
  await expect(page.locator('.card').first()).toContainText('Rigatoni di mezzanotte');
  await expect(page.locator('.card').first()).not.toContainText('versione due');
  await page.goto(editUrl);
  await page.getByRole('button', { name: /^6/ }).click();
  await page.getByRole('button', { name: 'Pubblica le modifiche' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/versione due/);
  await expect(page).toHaveURL(new RegExp(`/ricette/${slug}$`)); // l'indirizzo non cambia con il titolo

  // --- archivia, ripristina, elimina ---
  await page.goto(editUrl);
  await page.getByRole('button', { name: /^6/ }).click();
  await page.getByRole('button', { name: 'Archivia', exact: true }).click();
  await expect(page.getByText('Archiviata, non visibile nel ricettario.')).toBeVisible();
  await page.goto('/le-ricette-di-seppia');
  await expect(page.locator('.card')).toHaveCount(1);
  await expect(page.locator('.seppia-notebook .pill')).toHaveText('Archiviata');
  await page.goto(editUrl);
  await page.getByRole('button', { name: /^6/ }).click();
  await page.getByRole('button', { name: 'Ripristina nel ricettario' }).click();
  await expect(page.getByText(/^Pubblicata\./)).toBeVisible();
  await page.goto('/le-ricette-di-seppia');
  await expect(page.locator('.card')).toHaveCount(2);

  await page.goto(editUrl);
  await page.getByRole('button', { name: /^6/ }).click();
  await page.getByRole('button', { name: 'Elimina la ricetta' }).click();
  const del = page.getByRole('dialog', { name: 'Eliminare questa ricetta?' });
  await expect(del).toContainText('Non si può annullare');
  await del.getByRole('button', { name: 'Elimina', exact: true }).click();
  await expect(page).toHaveURL(/\/le-ricette-di-seppia$/);
  await expect(page.locator('.card')).toHaveCount(1);
  await page.goto(`/ricette/${slug}`);
  await expect(page.getByText("Ricetta non trovata")).toBeVisible();
});

test('la ricetta di esempio è di Seppia: la modifica, la elimina, e non torna da sola', async ({ page }) => {
  await fresh(page, '/le-ricette-di-seppia');
  await loginSeppia(page);
  await page.goto(`/ricette/${EXAMPLE}`);
  await page.getByRole('link', { name: /Modifica/ }).click();
  await expect(page.getByLabel('Titolo')).toHaveValue('Spaghetti aglio, olio e peperoncino');
  // il racconto di una ricetta già scritta è vuoto: i passaggi ci sono già e si modificano a mano
  await page.getByRole('button', { name: /^3/ }).click();
  await expect(page.getByLabel('Passaggio 1', { exact: true })).toHaveValue(/Porta a bollore/);
  await page.getByRole('button', { name: /^6/ }).click();
  await page.getByRole('button', { name: 'Elimina la ricetta' }).click();
  await page.getByRole('dialog', { name: 'Eliminare questa ricetta?' }).getByRole('button', { name: 'Elimina', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Nessuna ricetta pubblicata' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Nessuna ricetta pubblicata' })).toBeVisible();
  await expect(page.locator('.card')).toHaveCount(0);
  await page.goto('/ricette');
  await expect(page.locator('.seppia-link')).toHaveCount(0);
  await page.goto(`/ricette/${EXAMPLE}`);
  await expect(page.getByText("Ricetta non trovata")).toBeVisible();
  // per chi non ha fatto l'accesso la sezione resta, con il suo stato vuoto curato
  await hooks(page, (h) => h.logout());
  await page.goto('/le-ricette-di-seppia');
  await expect(page.getByRole('heading', { name: 'Nessuna ricetta pubblicata' })).toBeVisible();
});

test('due dispositivi: una modifica fatta altrove non viene sovrascritta in silenzio', async ({ page, context }) => {
  await fresh(page, '/le-ricette-di-seppia');
  await loginSeppia(page);
  await page.goto(`/le-ricette-di-seppia/${EXAMPLE}/modifica`);
  await expect(page.getByLabel('Titolo')).toHaveValue(/Spaghetti/);
  // «altro dispositivo»: una seconda scheda salva per prima
  const other = await context.newPage();
  await other.goto(`/le-ricette-di-seppia/${EXAMPLE}/modifica`);
  await other.getByLabel('Descrizione breve').fill('Cambiata dal telefono.');
  await saved(other);
  await other.close();
  // la prima scheda, rimasta indietro, prova a salvare
  await page.getByLabel('Titolo').fill('Spaghetti cambiati dal computer');
  await expect(page.getByText('Questa ricetta è cambiata da un altro dispositivo.')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.save-badge')).toHaveText('In attesa di una scelta');
  await page.getByRole('button', { name: 'Carica l’ultima versione' }).click();
  await expect(page.getByLabel('Descrizione breve')).toHaveValue('Cambiata dal telefono.');
  await expect(page.getByLabel('Titolo')).toHaveValue('Spaghetti aglio, olio e peperoncino');
  await saved(page);
});

test('backup dal pannello: Seppia scarica anche il suo quaderno; «Ripristina» non tocca le sue ricette e non si ferma', async ({ page }) => {
  await fresh(page, '/admin?tab=dati');
  // un proprietario che non è Seppia non riceve il quaderno
  await loginAs(page, 'owner@example.com', 'owner');
  let dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Scarica backup' }).click();
  const fs = await import('node:fs/promises');
  const ownerFile = JSON.parse(await fs.readFile(await (await dl).path(), 'utf8')) as Record<string, unknown>;
  expect(ownerFile).not.toHaveProperty('seppiaNotebook');

  await loginSeppia(page);
  await page.goto('/admin?tab=dati');
  dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Scarica backup' }).click();
  const path = await (await dl).path();
  const file = JSON.parse(await fs.readFile(path, 'utf8')) as { recipeRows: { id: string; author?: string }[]; seppiaNotebook?: { id: string }[] };
  expect(file.recipeRows.find((r) => r.id === EXAMPLE)?.author).toBe('seppia');
  expect(file.seppiaNotebook?.map((w) => w.id)).toContain(EXAMPLE);

  // lo stesso file, reimportato: prima si fermava sulla ricetta di Seppia, che il server rifiuta da questa strada
  await page.locator('input[type=file]').setInputFiles(path);
  await expect(page.getByText('Le ricette di Seppia non sono state modificate.')).toBeVisible();
  await page.goto(`/ricette/${EXAMPLE}`);
  await expect(page.getByRole('heading', { level: 1, name: /Spaghetti aglio, olio e peperoncino/ })).toBeVisible();
});

test('bozze: si eliminano dall’elenco e dall’editor, da qualunque passaggio', async ({ page }) => {
  await fresh(page, '/le-ricette-di-seppia');
  await loginSeppia(page);
  const rows = page.locator('.seppia-notebook__list li');
  const draft = async (title: string) => {
    await page.goto('/le-ricette-di-seppia/nuova');
    await expect(page).toHaveURL(/\/modifica$/);
    await page.getByLabel('Titolo').fill(title);
    await saved(page);
  };
  await draft('Bozza da tenere');
  await draft('Bozza da buttare');
  await page.goto('/le-ricette-di-seppia');
  await expect(rows).toHaveCount(2);

  // dall'elenco: prima chiede, «Annulla» non tocca nulla
  await page.getByRole('button', { name: 'Elimina la bozza Bozza da buttare' }).click();
  const ask = page.getByRole('dialog', { name: 'Eliminare questa bozza?' });
  await expect(ask).toContainText('«Bozza da buttare»');
  await expect(ask).not.toContainText('archiviala');
  await ask.getByRole('button', { name: 'Annulla' }).click();
  await expect(rows).toHaveCount(2);
  await noHorizontalOverflow(page);
  await page.getByRole('button', { name: 'Elimina la bozza Bozza da buttare' }).click();
  await ask.getByRole('button', { name: 'Elimina', exact: true }).click();
  await expect(page.getByText('Bozza eliminata.')).toBeVisible();
  await expect(rows).toHaveCount(1);
  await page.reload();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Bozza da tenere');

  // dall'editor, già al primo passaggio
  await rows.getByRole('link').click();
  await expect(page.getByLabel('Titolo')).toHaveValue('Bozza da tenere');
  await page.getByRole('button', { name: 'Elimina la bozza' }).click();
  await ask.getByRole('button', { name: 'Elimina', exact: true }).click();
  await expect(page).toHaveURL(/\/le-ricette-di-seppia$/);
  await expect(page.locator('.card')).toHaveCount(1);
  await expect(page.locator('.seppia-notebook')).toHaveCount(0);
});

test('scheda di una ricetta: la fonte è una riga con il solo collegamento', async ({ page }) => {
  await fresh(page, '/ricette');
  await page.locator('.card a').first().click();
  const source = page.getByRole('region', { name: 'Fonte' });
  await expect(source).toHaveText(/^Fonte: [a-z0-9.-]+\s+\(si apre in un’altra scheda\)$/);
  await expect(source.getByRole('link')).toHaveAttribute('href', /^https:\/\//);
  await noHorizontalOverflow(page);
});
