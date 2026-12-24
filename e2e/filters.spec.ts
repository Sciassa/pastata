import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { fresh, loginAs } from './helpers';

const search = (page: Page) => page.getByRole('searchbox', { name: 'Cerca per nome o ingrediente' });
const count = (page: Page) => page.locator('.results-count');
const chips = (page: Page) => page.locator('.active-chips .chip');

/** I filtri: colonna laterale su computer, pannello su telefono. */
async function openFilters(page: Page, isMobile: boolean) {
  if (isMobile && !(await page.getByRole('dialog').isVisible())) await page.getByRole('button', { name: /^Filtri/ }).click();
  return isMobile ? page.getByRole('dialog') : page.locator('.catalog__side');
}
const closeFilters = async (page: Page, isMobile: boolean) => {
  if (isMobile) await page.getByRole('dialog').getByRole('button', { name: /^Mostra/ }).click();
};
type Scope = Awaited<ReturnType<typeof openFilters>>;
const star = (scope: Scope, group: string, n: number) => scope.getByRole('group', { name: group, exact: true }).getByRole('button', { name: new RegExp(`^${n} stell[ae]:`) });
/** Accese esattamente queste, e nessun'altra. */
const expectPressed = (scope: Scope, group: string, want: number[]) =>
  expect
    .poll(() => scope.getByRole('group', { name: group, exact: true }).getByRole('button').evaluateAll((bs) => bs.flatMap((b, i) => (b.getAttribute('aria-pressed') === 'true' ? [i + 1] : []))), group)
    .toEqual(want);

const { recipes } = JSON.parse(readFileSync(new URL('../data/recipes.json', import.meta.url), 'utf8')) as { recipes: Array<{ status?: string; ratings: Record<string, number> }> };
// Nel backend di prova c'è anche la ricetta di esempio di Seppia (17 minuti: cinque stelle di velocità).
const active = [...recipes.filter((r) => (r.status ?? 'active') === 'active'), { ratings: { cost: 1, speed: 5, complexity: 1 } as Record<string, number> }];
/** Quante ricette dovrebbero esserci, contate dai dati del catalogo e non dal codice dei filtri. */
function expected(want: { cost?: number[]; speed?: number[]; complexity?: number[] }): number {
  const n = active.filter((r) => Object.entries(want).every(([k, v]) => v!.includes(r.ratings[k]!))).length;
  expect(n, 'la prova deve trovare qualcosa').toBeGreaterThan(0);
  return n;
}
const label = (n: number) => (n === 1 ? '1 ricetta' : `${n} ricette`);

test('ricerca: «pasta al limone» si scrive un tasto alla volta, spazi compresi', async ({ page }) => {
  await fresh(page, '/ricette');
  await expect(count(page)).toHaveText(/^\d+ ricette$/);
  const box = search(page);
  await box.click();
  let typed = '';
  for (const key of 'pasta al limone') {
    await page.keyboard.press(key === ' ' ? 'Space' : key);
    typed += key;
    await expect(box).toHaveValue(typed);
  }
  await expect(page).toHaveURL(/\/ricette\?q=pasta\+al\+limone$/);
  await expect(page.locator('.card').first()).toContainText(/limone/i);

  // lo spazio finale e quello in mezzo restano nella casella; correggere a metà parola non sposta il cursore
  await page.keyboard.type(' ');
  await expect(box).toHaveValue('pasta al limone ');
  await page.waitForTimeout(300);
  await expect(box).toHaveValue('pasta al limone ');
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.type(' buon', { delay: 15 });
  await expect(box).toHaveValue('pasta al buon limone ');

  // l'indirizzo si condivide e, tornando, la ricerca c'è ancora
  await page.goto('/ricette?q=pasta+al+limone');
  await expect(box).toHaveValue('pasta al limone');
  await box.press('End');
  await box.pressSequentially(' e');
  await page.goto('/lista-della-spesa');
  await page.goto('/ricette');
  await expect(box).toHaveValue('pasta al limone e');
  await page.getByRole('button', { name: 'Cancella ricerca' }).click();
  await expect(box).toHaveValue('');
  await expect(box).toBeFocused();
  await expect(page).toHaveURL(/\/ricette$/);

  // digitando di fretta non si perde niente, e per ingrediente funziona come prima
  await box.pressSequentially('peperoni e speck');
  await expect(box).toHaveValue('peperoni e speck');
  await expect(page.locator('.card').first()).toContainText(/peperoni/i);
});

test('le altre ricerche accettano gli spazi', async ({ page, isMobile }) => {
  await fresh(page, '/');
  if (!isMobile) {
    const top = page.getByRole('searchbox', { name: 'Cerca nelle ricette' });
    await top.pressSequentially('pasta al limone');
    await expect(top).toHaveValue('pasta al limone');
    await top.press('Enter');
    await expect(search(page)).toHaveValue('pasta al limone');
    // una seconda ricerca dall'intestazione, con il catalogo già aperto, aggiorna la casella
    await top.pressSequentially('cacio e pepe');
    await top.press('Enter');
    await expect(search(page)).toHaveValue('cacio e pepe');
  }
  await page.goto('/in-casa');
  const have = page.getByLabel('Ingredienti', { exact: true });
  await have.pressSequentially('olio ');
  await expect(have).toHaveValue('olio ');
  await expect(page.locator('.suggest__item').first()).toBeVisible();
  await have.fill('');
  await loginAs(page, 'anna@example.com', null, 'Anna');
  await page.goto('/diario/nuova');
  const recipe = page.getByPlaceholder('Cerca per nome o numero');
  await recipe.pressSequentially('crema di');
  await expect(recipe).toHaveValue('crema di');
  await expect(page.locator('.suggest__item').first()).toContainText(/crema di/i);
});

test('stelle nel catalogo: una, più, non consecutive; etichette, deselezione, azzeramento, indirizzo', async ({ page, isMobile }) => {
  await fresh(page, '/ricette');
  await expect(count(page)).toHaveText(/^\d+ ricette$/);
  const all = (await count(page).textContent())!;
  let scope = await openFilters(page, isMobile);
  for (const g of ['Costo', 'Velocità', 'Complessità']) {
    await expect(scope.getByRole('group', { name: g, exact: true }).getByRole('button')).toHaveCount(5);
    await expect(scope.getByRole('group', { name: g, exact: true })).toContainText('Qualsiasi');
  }
  await expect(scope).not.toContainText(/fino a|almeno|minima/i);
  await expect(scope.getByRole('group', { name: 'Tempo totale massimo' }).getByRole('button')).toHaveText(['15 min', '20 min', '25 min', '30 min', '40 min']);

  await star(scope, 'Complessità', 3).click();
  await expectPressed(scope, 'Complessità', [3]);
  await expect(count(page)).toHaveText(label(expected({ complexity: [3] })));
  await star(scope, 'Complessità', 1).click();
  await expectPressed(scope, 'Complessità', [1, 3]); // il 2 in mezzo resta spento
  await expect(scope.getByRole('group', { name: 'Complessità' })).toContainText('Elementare, richiede attenzione');
  await expect(count(page)).toHaveText(label(expected({ complexity: [1, 3] })));
  // rosso solo sui pulsanti scelti
  const colour = (n: number) => star(scope, 'Complessità', n).evaluate((b) => getComputedStyle(b).backgroundColor);
  await expect.poll(() => colour(2)).toBe('rgba(0, 0, 0, 0)');
  const red = await page.evaluate(() => {
    const d = document.body.appendChild(document.createElement('div'));
    d.style.background = 'var(--c-red)';
    const c = getComputedStyle(d).backgroundColor;
    d.remove();
    return c;
  });
  await expect.poll(() => colour(1)).toBe(red);
  await expect.poll(() => colour(3)).toBe(red);

  // tre filtri insieme: uno qualsiasi dentro ciascuno, tutti e tre rispettati
  await star(scope, 'Complessità', 1).click();
  for (const n of [1, 2]) await star(scope, 'Costo', n).click();
  for (const n of [3, 4]) await star(scope, 'Velocità', n).click();
  await expect(count(page)).toHaveText(label(expected({ cost: [1, 2], speed: [3, 4], complexity: [3] })));
  await closeFilters(page, isMobile);
  await expect(chips(page)).toHaveText(['Costo 1 ★', 'Costo 2 ★', 'Velocità 3 ★', 'Velocità 4 ★', 'Complessità 3 ★']);

  // un'etichetta toglie solo il suo valore
  await page.getByRole('button', { name: 'Rimuovi filtro Costo, 1 stella' }).click();
  await expect(chips(page)).toHaveText(['Costo 2 ★', 'Velocità 3 ★', 'Velocità 4 ★', 'Complessità 3 ★']);
  const n = label(expected({ cost: [2], speed: [3, 4], complexity: [3] }));
  await expect(count(page)).toHaveText(n);

  // lo stesso indirizzo dà lo stesso risultato; tornando dal menu i filtri ci sono ancora
  expect(decodeURIComponent(new URL(page.url()).search)).toBe('?stelle_costo=2&stelle_velocita=3,4&stelle_complessita=3');
  await page.reload();
  await expect(count(page)).toHaveText(n);
  await page.goto('/estrai');
  await page.goto('/ricette');
  await expect(count(page)).toHaveText(n);
  scope = await openFilters(page, isMobile);
  await expectPressed(scope, 'Velocità', [3, 4]);
  await scope.getByRole('button', { name: /^Azzera/ }).click();
  for (const g of ['Costo', 'Velocità', 'Complessità']) await expectPressed(scope, g, []);
  await closeFilters(page, isMobile);
  await expect(count(page)).toHaveText(all);
  await expect(chips(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/ricette$/);
});

test('vecchi collegamenti e filtri salvati: le soglie diventano stelle scelte e visibili', async ({ page }) => {
  await fresh(page, '/ricette');
  await page.goto('/ricette?costo=2&velocita=4&minuti=25');
  await expect(page).toHaveURL(/stelle_costo=1%2C2&stelle_velocita=4%2C5&minuti=25$/);
  await expect(chips(page)).toHaveText(['≤ 25 min', 'Costo 1 ★', 'Costo 2 ★', 'Velocità 4 ★', 'Velocità 5 ★']);

  // copia salvata nella scheda da prima dell'aggiornamento
  await page.evaluate(() => sessionStorage.setItem('pastata:catalog-filters', 'complessita=2&costo=5'));
  await page.goto('/ricette');
  await expect(chips(page)).toHaveText(['Complessità 1 ★', 'Complessità 2 ★']);
  await expect(count(page)).toHaveText(label(expected({ complexity: [1, 2] })));

  // estrazione: preferenze salvate sul dispositivo
  await page.evaluate(() => localStorage.setItem('pastata:draw-filters', JSON.stringify({ q: '', ingredients: [], costMax: 3, speedMin: 4, complexityMax: null, timeMax: null, from: null, categories: [], diets: [], collection: null, sort: 'numero' })));
  await page.goto('/estrai');
  const scope = page.locator('.draw__filters');
  await expect(page.getByRole('radio', { name: /Con filtri/ })).toHaveAttribute('aria-checked', 'true');
  await expectPressed(scope, 'Costo', [1, 2, 3]);
  await expectPressed(scope, 'Velocità', [4, 5]);
  await expectPressed(scope, 'Complessità', []);
  await expect(page.locator('.draw__note')).toContainText(`${expected({ cost: [1, 2, 3], speed: [4, 5] })} ricette incluse`);
  await star(scope, 'Costo', 2).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('pastata:draw-filters')!) as Record<string, unknown>);
  expect(saved).toMatchObject({ cost: [1, 3], speed: [4, 5], complexity: [] });
  expect(Object.keys(saved)).not.toContain('costMax');
});

test('estrazione: escono solo ricette con le stelle scelte; le scelte restano e si azzerano', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fresh(page, '/estrai');
  await page.getByRole('radio', { name: /Con filtri/ }).click();
  const scope = page.locator('.draw__filters');
  for (const n of [1, 3]) await star(scope, 'Complessità', n).click();
  await star(scope, 'Velocità', 4).click();
  const n = expected({ complexity: [1, 3], speed: [4] });
  await expect(page.locator('.draw__note')).toContainText(`${label(n).replace('ricette', 'ricette incluse')}`);
  const go = page.locator('.draw__go');
  for (let i = 0; i < 6; i++) {
    const before = await page.locator('.draw-card h2').textContent({ timeout: i ? 5000 : 1 }).catch(() => '');
    await go.click();
    await expect(page.locator('.draw-card h2')).not.toHaveText(before!);
    await expect(page.locator('.draw-card .spec')).toContainText(/Rapida/);
    await expect(page.locator('.draw-card .spec')).toContainText(/Elementare|Richiede attenzione/);
  }
  await page.reload();
  await expectPressed(scope, 'Complessità', [1, 3]);
  await star(scope, 'Complessità', 3).click();
  await expectPressed(scope, 'Complessità', [1]);
  await scope.getByRole('button', { name: 'Azzera' }).click();
  await expectPressed(scope, 'Complessità', []);
  await expectPressed(scope, 'Velocità', []);
});
