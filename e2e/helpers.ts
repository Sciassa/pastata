import { expect, type Page } from '@playwright/test';

export const SLUG = 'mezze-maniche-ricotta-limone-ed-erbe-ju5g';

/** Login simulato del backend di test (solo build `--mode e2e`). Il login Google reale non è testato qui. */
export async function loginAs(page: Page, email: string, role: 'member' | 'collaborator' | 'owner' | null, name = 'Test') {
  await page.waitForFunction(() => '__pastataE2E' in window);
  await page.evaluate(([e, r, n]) => (window as unknown as { __pastataE2E: { login: (a: string, b: string | null, c: string) => void } }).__pastataE2E.login(e!, r, n!), [email, role, name] as const);
}

export async function fresh(page: Page, path = '/') {
  await page.goto(path);
  await page.evaluate(() => localStorage.clear());
  await page.goto(path);
}

export async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
