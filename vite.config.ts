/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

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
    build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 700 },
    plugins: [
      react(),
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
