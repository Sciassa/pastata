/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { layoutDots } from './src/brand/dotfont';

/** Header del blocco "/*" di public/_headers: `vite preview` li applica, così i test girano con la stessa CSP. */
function previewHeaders(): Record<string, string> {
  const out: Record<string, string> = {};
  let inRoot = false;
  for (const line of readFileSync(new URL('./public/_headers', import.meta.url), 'utf8').split('\n')) {
    if (/^\S/.test(line)) inRoot = line.trim() === '/*';
    else if (inRoot && line.includes(':')) {
      const i = line.indexOf(':');
      out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  // In locale (http) niente upgrade a https né HSTS.
  if (out['Content-Security-Policy']) out['Content-Security-Policy'] = out['Content-Security-Policy'].replace(/;\s*upgrade-insecure-requests/, '');
  delete out['Strict-Transport-Security'];
  return out;
}

/**
 * Intestazione statica nel #root: la prima pittura arriva con HTML e CSS, senza aspettare React,
 * che poi la sostituisce con la stessa intestazione. Il wordmark è generato dallo stesso carattere dot-matrix.
 */
function staticShell(): Plugin {
  const { cells, width, height } = layoutDots('PASTATA?!');
  const lig = width - 7;
  const dots = cells
    .map((c) => `<circle cx="${c.x + 0.5}" cy="${c.y + 0.5}" r="0.42" fill="${c.x >= lig ? 'var(--c-red)' : 'currentColor'}"/>`)
    .join('');
  const svg = `<svg viewBox="0 0 ${width} ${height}" height="18" width="${(18 * width) / height}" aria-hidden="true">${dots}</svg>`;
  const shell = `<div id="root"><div class="shell"><header class="topbar"><div class="topbar__inner"><a class="topbar__brand" href="/" aria-label="PASTATA?! — inizio">${svg}</a></div></header></div></div>`;
  return { name: 'pastata-static-shell', transformIndexHtml: (html) => html.replace('<div id="root"></div>', shell) };
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const e2eBackend = env.VITE_E2E_MEMORY_BACKEND === 'true';
  if (command === 'build' && mode === 'production' && e2eBackend) {
    throw new Error('VITE_E2E_MEMORY_BACKEND non può essere attivo in un build di produzione.');
  }

  return {
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '@data': fileURLToPath(new URL('./data', import.meta.url)),
      },
    },
    preview: { headers: previewHeaders() },
    build: {
      target: 'es2022',
      sourcemap: false,
      chunkSizeWarningLimit: 700,
      rolldownOptions: {
        output: {
          // Catalogo e librerie stabili in chunk propri: si scaricano in parallelo e restano in cache tra un deploy e l'altro.
          advancedChunks: {
            groups: [
              { name: 'recipes', test: /[\\/]data[\\/]recipes\.json/ },
              { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/ },
            ],
          },
        },
      },
    },
    plugins: [
      react(),
      staticShell(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'theme-init.js'],
        manifest: {
          id: '/',
          name: 'PASTATA?!',
          short_name: 'PASTATA?!',
          description: 'Il ricettario di pastate di Seppia.',
          lang: 'it',
          dir: 'ltr',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'any',
          background_color: '#F4F2ED',
          theme_color: '#111111',
          categories: ['food', 'lifestyle'],
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            { src: '/icons/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          ],
          shortcuts: [
            { name: 'Estrai una pastata', short_name: 'Estrai', url: '/estrai' },
            { name: 'Lista della spesa', short_name: 'Spesa', url: '/spesa' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
          globIgnores: ['**/print/**', '**/icons/source/**'],
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/auth\//, /^\/api\//],
          cleanupOutdatedCaches: true,
          // Nessun runtime caching per Supabase: dati personali, token e foto private non entrano nella cache del SW.
          runtimeCaching: [],
        },
        devOptions: { enabled: false },
      }),
    ],
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
      setupFiles: ['./src/test/setup.ts'],
    },
  };
});
