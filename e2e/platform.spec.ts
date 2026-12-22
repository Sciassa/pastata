import { expect, test } from '@playwright/test';
import { fresh, noHorizontalOverflow, SLUG } from './helpers';

test('PWA: manifest valido e service worker generato', async ({ request }) => {
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m.name).toBe('PASTATA?!');
  expect(m.description).toBe('Ricette di pasta per ogni occasione.');
  expect(m.display).toBe('standalone');
  const sizes = m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`);
  expect(sizes).toEqual(expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']));
  for (const i of m.icons) expect((await request.get(i.src)).ok()).toBeTruthy();
  const sw = await (await request.get('/sw.js')).text();
  expect(sw).toContain('precache');
  // nessun servizio esterno e nessuna cache "a richiesta" (dati personali e foto private non entrano nel service worker)
  expect(sw).not.toMatch(/supabase/);
  expect(sw).not.toMatch(/NetworkFirst|StaleWhileRevalidate|CacheFirst/);
});

test('header di sicurezza applicati', async ({ request }) => {
  const r = await request.get('/');
  expect(r.headers()['content-security-policy']).toContain("default-src 'self'");
  expect(r.headers()['x-content-type-options']).toBe('nosniff');
});

test('offline: il catalogo resta consultabile dopo la prima visita', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium');
  await page.goto('/');
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg.active);
  });
  await page.reload();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.goto(`/ricette/${SLUG}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Mezze maniche');
  await page.goto('/ricette');
  await expect(page.locator('.results-count')).toContainText('ricette');
  await context.setOffline(false);
});

test('tema scuro dal profilo', async ({ page }) => {
  await fresh(page, '/profilo');
  await page.getByRole('radio', { name: 'Scuro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('conferma della gestione: noindex, e senza un QR non propone niente da confermare', async ({ page }) => {
  await fresh(page, '/regalo');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  await expect(page.getByRole('heading', { name: 'QR non valido' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Conferma' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Vai alla home' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('404 curata', async ({ page }) => {
  await page.goto('/non-esiste');
  await expect(page.getByRole('heading', { name: 'Pagina non trovata' })).toBeVisible();
});

for (const [w, h] of [
  [320, 568],
  [360, 800],
  [390, 844],
  [412, 915],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
] as const) {
  test(`responsive ${w}×${h}: nessun overflow orizzontale`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    for (const p of ['/', '/ricette', `/ricette/${SLUG}`, `/ricette/${SLUG}/cucina`, '/estrai', '/spesa', '/in-casa?ing=limone', '/diario', '/profilo', '/regalo']) {
      await page.goto(p);
      await page.waitForLoadState('networkidle');
      await noHorizontalOverflow(page);
    }
  });
}

test('build live: la pagina della demo non esiste e non c\'è banner demo', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.getByRole('heading', { name: 'Pagina non trovata' })).toBeVisible();
  await expect(page.getByText(/Modalità demo/i)).toHaveCount(0);
});
