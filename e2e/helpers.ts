import { expect, type Page } from '@playwright/test';

export const SLUG = 'mezze-maniche-ricotta-limone-ed-erbe-ju5g';

export interface LoginOpts {
  /** false: l'account non ha ancora scelto nome e username (passa dal benvenuto). */
  onboard?: boolean;
  username?: string;
  avatar?: string;
  /** È l'account che ha riscattato il regalo. */
  seppia?: boolean;
}
type E2E = { login: (email: string, role: string | null, name: string, opts?: LoginOpts) => void; logout: () => void; seedGift: (code: string) => void; dump: () => Record<string, unknown> };

/**
 * Login simulato del backend di test (solo build `--mode e2e`). Il login Google reale non è testato qui.
 * Cambia l'account della sessione sullo stesso «database»: più persone, una alla volta, sullo stesso dispositivo.
 * Salvo `onboard: false`, il profilo è già completo e lo username deriva dall'email (anna@… → anna).
 */
export async function loginAs(page: Page, email: string, role: 'member' | 'collaborator' | 'owner' | null, name = 'Test', opts: LoginOpts = {}) {
  await page.waitForFunction(() => '__pastataE2E' in window);
  await page.evaluate(([e, r, n, o]) => (window as unknown as { __pastataE2E: E2E }).__pastataE2E.login(e, r, n, o), [email, role, name, opts] as const);
}

export async function logout(page: Page) {
  // Subito dopo un cambio di pagina il backend di prova può non essere ancora caricato: si aspetta, come in loginAs.
  await page.waitForFunction(() => '__pastataE2E' in window);
  await page.evaluate(() => (window as unknown as { __pastataE2E: E2E }).__pastataE2E.logout());
}

/** Le quattro persone delle prove sociali: nomi di fantasia, indirizzi nel dominio riservato agli esempi. */
export const PEOPLE = {
  A: { email: 'pietro@example.com', role: 'owner', name: 'Pietro Prova', username: 'pietro' },
  B: { email: 'seppia@example.com', role: 'collaborator', name: 'Seppia Prova', username: 'seppia.prova' },
  C: { email: 'giorgio@example.com', role: null, name: 'Giorgio Prova', username: 'giorgio' },
  D: { email: 'estraneo@example.com', role: null, name: 'Dario Estraneo', username: 'estraneo' },
} as const;
export const as = (page: Page, who: keyof typeof PEOPLE) => loginAs(page, PEOPLE[who].email, PEOPLE[who].role, PEOPLE[who].name, { username: PEOPLE[who].username });

export async function fresh(page: Page, path = '/') {
  await page.goto(path);
  await page.evaluate(() => localStorage.clear());
  await page.goto(path);
}

export async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
