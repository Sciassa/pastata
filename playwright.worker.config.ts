import { defineConfig, devices } from '@playwright/test';

/**
 * Test end-to-end sullo stack vero in locale: sito compilato (build live) servito dal Worker, API, D1 e KV locali,
 * accesso con il provider finto al posto di Google. Un solo percorso in sequenza: i test condividono lo stato,
 * come nella storia vera (Pietro prepara, Seppia scarta).
 */
const PORT = 8788;
export default defineConfig({
  testDir: './e2e-worker',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off', locale: 'it-IT', timezoneId: 'Europe/Rome', ...devices['Pixel 7'] },
  webServer: {
    command: 'npm run build && npx tsx scripts/dev/e2e-stack.ts',
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: true,
    timeout: 240_000,
  },
});
