import { defineConfig, devices } from '@playwright/test';

/** E2E della versione demo: build vero (`--mode demo`) servito sotto /pastata/ come su GitHub Pages. */
const PORT = 4322;
export default defineConfig({
  testDir: './e2e-demo',
  fullyParallel: true,
  retries: 0,
  workers: 3,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off', locale: 'it-IT', timezoneId: 'Europe/Rome' },
  webServer: {
    command: `npx vite build --mode demo --outDir dist-demo && node scripts/check-build.mjs dist-demo demo && npx vite preview --mode demo --outDir dist-demo --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/pastata/`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
});
