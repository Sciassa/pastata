import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { fresh, loginAs } from './helpers';

// Backend di test in memoria: verifica l'interfaccia e i controlli di ruolo lato client.
// Le regole vere le impone il server (Worker), coperte dai suoi test.

test('diario: ospite vede la richiesta di accesso, non i dati', async ({ page }) => {
  await fresh(page, '/diario');
  await expect(page.getByRole('heading', { name: "Per il diario serve l'accesso" })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accedi con Google' })).toBeVisible();
});

// Non esistono più account «non invitati»: chi accede ha il suo diario, vuoto e solo suo.
test('diario: chi accede senza alcun invito ha il suo diario personale', async ({ page }) => {
  await fresh(page, '/diario');
  await loginAs(page, 'estraneo@example.com', null);
  await expect(page.getByRole('heading', { name: 'Il tuo diario' })).toBeVisible();
  await expect(page.getByText('Ancora nessuna pastata registrata')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Nuova pastata' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/non è invitat|solo su invito/i);
});

test('diario: membro crea, carica una foto, modifica ed elimina una pastata', async ({ page }) => {
  await fresh(page, '/diario');
  await loginAs(page, 'membro@example.com', 'member', 'Membro');
  await page.getByRole('link', { name: 'Nuova pastata' }).click();
  await page.getByRole('radio', { name: 'Altra ricetta' }).click();
  await page.getByLabel('Nome della ricetta').fill('Pasta di prova');
  await page.getByRole('radio', { name: 'Non so' }).click();
  await page.getByLabel("Chi c'era").fill('Anna');
  await page.getByLabel("Chi c'era").press('Enter');
  await page.getByLabel('Anna', { exact: true }).selectOption('8');
  // foto generata al volo (nessuna foto personale nei test)
  const png = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 800;
    c.height = 600;
    const x = c.getContext('2d')!;
    x.fillStyle = '#d71920';
    x.fillRect(0, 0, 800, 600);
    const b: Blob = await new Promise((r) => c.toBlob((bb: Blob | null) => r(bb!), 'image/png'));
    return Array.from(new Uint8Array(await b.arrayBuffer()));
  });
  await page.locator('input[type=file]').first().setInputFiles({ name: 'prova.png', mimeType: 'image/png', buffer: Buffer.from(png) });
  await expect(page.getByText(/Pronta · \d+ KB/)).toBeVisible();
  await page.getByRole('button', { name: 'Salva' }).click();

  await expect(page.getByRole('heading', { name: 'Pasta di prova' })).toBeVisible();
  await expect(page.getByText('8/10')).toBeVisible();
  await expect(page.locator('.entry__photo img')).toHaveCount(1);

  await page.getByRole('link', { name: 'Modifica' }).click();
  await page.getByLabel('Note').fill('Più pepe la prossima volta.');
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByText('Più pepe la prossima volta.')).toBeVisible();

  await page.getByRole('button', { name: 'Elimina', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Elimina' }).click();
  await expect(page).toHaveURL(/\/diario$/);
  await expect(page.getByText('Ancora nessuna pastata registrata')).toBeVisible();
});

test('hall of fame: vuota senza dati, niente numeri inventati', async ({ page }) => {
  await fresh(page, '/hall-of-fame');
  await loginAs(page, 'membro@example.com', 'member');
  await expect(page.getByText('Ancora niente da premiare')).toBeVisible();
});

test('pannello: un membro non ha accesso', async ({ page }) => {
  await fresh(page, '/admin');
  await loginAs(page, 'membro@example.com', 'member');
  await expect(page.getByText('Il pannello è di chi gestisce il ricettario')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
});

// Il collaboratore non modifica il catalogo (lo impedisce anche il server): propone, chi gestisce il ricettario decide.
test('pannello: il collaboratore non modifica il catalogo, propone una ricetta', async ({ page }) => {
  await fresh(page, '/admin');
  await loginAs(page, 'collab@example.com', 'collaborator', 'Collab');
  await expect(page.getByText('Il pannello è di chi gestisce il ricettario')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Ricette' })).toHaveCount(0);
  await page.goto('/admin/ricette/nuova');
  await expect(page.getByText('Il catalogo lo modifica chi gestisce il ricettario')).toBeVisible();

  await page.goto('/profilo');
  await page.getByLabel('Nome della ricetta').fill('Pasta vista su un reel');
  await page.getByLabel('Link (facoltativo)').fill('javascript:alert(1)');
  await expect(page.getByRole('button', { name: 'Invia la proposta' })).toBeDisabled();
  await page.getByLabel('Link (facoltativo)').fill('https://example.com/pasta-reel');
  await page.getByRole('button', { name: 'Invia la proposta' }).click();
  await expect(page.getByText('Pasta vista su un reel — inviata')).toBeVisible();

  await loginAs(page, 'owner@example.com', 'owner', 'Owner');
  await page.goto('/admin?tab=proposte');
  await expect(page.getByRole('heading', { name: 'Pasta vista su un reel' })).toBeVisible();
  await page.getByLabel('Esito').selectOption('rejected');
  await expect(page.getByLabel('Esito')).toHaveValue('rejected');
});

test('pannello: la proprietaria vede la coda delle candidate con le novità dai siti', async ({ page }) => {
  await fresh(page, '/admin?tab=coda');
  await loginAs(page, 'owner@example.com', 'owner', 'Owner');
  await expect(page.getByText(/Le approvazioni entrano nel catalogo con la pubblicazione mensile/)).toBeVisible();
  await expect(page.getByText(/massimo 215|c'è posto per/)).toHaveCount(0);
  await page.getByRole('radio', { name: 'Novità dai siti' }).click();
  await expect(page.getByRole('link', { name: 'Aggiungi a mano' }).first()).toBeVisible();
});

test('pannello: il proprietario archivia una ricetta, invita, esporta', async ({ page }) => {
  await fresh(page, '/admin');
  await loginAs(page, 'owner@example.com', 'owner', 'Owner');
  const first = page.locator('.admin-row').first();
  const title = (await first.locator('.admin-row__title').textContent())!;
  await first.getByRole('button', { name: /^Archivia/ }).click();
  await page.goto('/ricette');
  await page.getByPlaceholder('Ricetta o ingrediente').fill(title);
  await expect(page.locator('.card__title', { hasText: title })).toHaveCount(0);

  await page.goto('/admin?tab=accessi');
  await expect(page.getByRole('tab', { name: 'Ruoli nel ricettario' })).toHaveAttribute('aria-selected', 'true');
  await page.getByLabel('Email da invitare').fill('nuovo@example.com');
  await page.getByRole('button', { name: 'Invita', exact: true }).click();
  await expect(page.getByText('nuovo@example.com')).toBeVisible();

  await page.goto('/admin?tab=dati');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Scarica backup' }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/^pastata-backup-\d{4}-\d{2}-\d{2}\.json$/);
  // Il backup del pannello è solo del ricettario: niente diari, raccolte, amicizie o foto di nessuno.
  const backup = JSON.parse(readFileSync((await file.path())!, 'utf8')) as Record<string, unknown>;
  expect(Object.keys(backup)).toEqual(expect.arrayContaining(['recipeRows', 'settings', 'members']));
  for (const k of ['diary', 'entries', 'collections', 'friends', 'friendships', 'photos', 'notifications']) expect(backup).not.toHaveProperty(k);
});

test('pannello: nuova ricetta guidata dal link della fonte', async ({ page }) => {
  await fresh(page, '/admin/ricette/nuova');
  await loginAs(page, 'owner@example.com', 'owner');
  await page.getByLabel('Link alla fonte').fill('https://example.com/ricetta-prova');
  await page.getByLabel('Autore o creator').fill('Autrice di prova');
  await page.getByLabel('Pubblicazione o canale').fill('Blog di prova');
  await page.getByRole('button', { name: /Avanti/ }).click();
  await page.getByLabel('Titolo').fill('Spaghetti di collaudo');
  await page.getByLabel('Descrizione breve').fill('Una ricetta inserita dal test end-to-end.');
  await page.getByRole('button', { name: /Avanti/ }).click();
  await page.getByLabel('Ingrediente', { exact: true }).nth(0).fill('spaghetti');
  await page.getByLabel('Ingrediente', { exact: true }).nth(1).fill('pomodorini');
  await page.getByLabel('Quantità', { exact: true }).nth(1).fill('200');
  await page.getByRole('button', { name: /Avanti/ }).click();
  await page.getByLabel('Passaggio 1').fill('Cuoci gli spaghetti in acqua salata.');
  await page.getByLabel('Passaggio 2').fill('Salta con i pomodorini e servi.');
  await page.getByRole('button', { name: /Avanti/ }).click();
  for (const [k, s, w] of [
    ['Vino', 'Rosato', 'Fresco con il pomodoro.'],
    ['Birra', 'Pilsner', 'Pulisce il palato.'],
    ['Senza alcol', 'Acqua frizzante e limone', 'Acidità che rinfresca.'],
  ]) {
    await page.getByLabel(`${k}: stile`).fill(s!);
    await page.getByLabel(`${k}: perché`).fill(w!);
  }
  await page.getByRole('button', { name: /Avanti/ }).click();
  await expect(page.getByText('Tutto a posto.')).toBeVisible();
  await page.getByRole('button', { name: 'Salva ricetta' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Spaghetti di collaudo' })).toBeVisible();
  await expect(page.getByText('Ricetta aggiunta da chi gestisce il ricettario.')).toBeVisible();
});

test('pannello: un backup della demo non si importa nella versione vera', async ({ page }) => {
  await fresh(page, '/admin?tab=dati');
  await loginAs(page, 'owner@example.com', 'owner');
  await page.locator('input[type=file]').setInputFiles({
    name: 'pastata-backup-demo.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'pastata-backup', origin: 'demo', recipeRows: [{ id: 'x', status: 'deleted', origin: 'catalog', data: null }] })),
  });
  await expect(page.getByText('Questo è un backup della versione demo')).toBeVisible();
});
