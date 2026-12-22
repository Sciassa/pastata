/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';
import { readFileSync } from 'node:fs';

/** Header del blocco "/*" di public/_headers (letti da Cloudflare per i file statici): `vite preview` li applica, così i test girano con la stessa CSP. */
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
 * che poi la sostituisce con la stessa intestazione (la seppia + wordmark).
 */
function staticShell(base: string): Plugin {
  const wm = readFileSync(new URL('./src/assets/brand/wordmark.svg', import.meta.url), 'utf8');
  const vb = /viewBox="([^"]+)"/.exec(wm)![1]!;
  const d = /<path d="([^"]+)"/.exec(wm)![1]!;
  const [, , w, h] = vb.split(' ').map(Number) as [number, number, number, number];
  const svg = `<svg class="wordmark" viewBox="${vb}" height="20" width="${Math.round((20 * w) / h)}" aria-hidden="true"><path d="${d}" fill="currentColor"/></svg>`;
  // M08: sulla home il guscio contiene anche la scena (stesse classi della pagina React), visibile solo quando
  // theme-init.js riconosce la home: l'immagine più grande (LCP) si disegna prima del JavaScript, che poi sostituisce
  // tutto il contenuto di #root. Testo e pulsanti sono gli stessi della home, senza icone.
  const heroSvg = `<svg class="wordmark hero__wordmark" viewBox="${vb}" height="96" width="${Math.round((96 * w) / h)}" aria-hidden="true"><path d="${d}" fill="currentColor"/></svg>`;
  const hero = `<main class="main shell-home"><div class="home"><section class="hero"><div class="hero__inner wrap"><div class="hero__text"><p class="kicker">Il ricettario di Seppia</p><p class="hero__title">${heroSvg}</p><p class="hero__sub">Ricette di pasta, veloci, sfiziose e da rifare insieme.</p><div class="hero__ctas"><span class="btn btn--primary btn--xl btn--block hero__cta"><span>Estrai una pastata</span></span><span class="btn btn--outline btn--xl btn--block hero__cta"><span>Vai alle ricette</span></span></div></div><div class="hero__scene"><span class="shell-home__scene"></span></div></div></section></div></main>`;
  const shell = `<div id="root"><div class="shell"><header class="topbar"><div class="topbar__inner"><a class="topbar__brand" href="${base}" aria-label="PASTATA?! — home"><span class="topbar__mascot" aria-hidden="true"></span>${svg}</a></div></header>${hero}</div></div>`;
  return {
    name: 'pastata-static-shell',
    // Il catalogo in data/ è indentato per i diff; quello servito è compatto (meno byte da scaricare e leggere).
    generateBundle(_, bundle) {
      for (const f of Object.values(bundle))
        if (f.type === 'asset' && /^assets\/recipes-[\w-]+\.json$/.test(f.fileName))
          f.source = JSON.stringify(JSON.parse(String(typeof f.source === 'string' ? f.source : new TextDecoder().decode(f.source))));
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        let out = html.replace('<div id="root"></div>', shell);
        // Le mascotte sono <img> create da React: senza preload il browser le scopre solo dopo il JavaScript.
        // La scena della home è il contenuto più grande (LCP); la testa sta nell'intestazione di ogni pagina.
        const assets = Object.keys(ctx.bundle ?? {});
        const links = ['01-cucinano-hero', '02-seppia']
          .map((n) => assets.find((f) => new RegExp(`^assets/${n}-[\\w-]+\\.svg$`).test(f)))
          .filter(Boolean)
          .map((f, i) => `<link rel="preload" as="image" type="image/svg+xml" href="${base}${f}"${i === 0 ? ' fetchpriority="high"' : ''} />`);
        if (links.length) out = out.replace('</head>', `    ${links.join('\n    ')}\n  </head>`);
        const scene = assets.find((f) => /^assets\/01-cucinano-hero-[\w-]+\.svg$/.test(f));
        if (scene)
          out = out.replace(
            '<span class="shell-home__scene"></span>',
            `<img class="mascot hero__mascots" src="${base}${scene}" width="2370" height="548" alt="" decoding="sync" fetchpriority="high" />`,
          );
        // M08: indirizzo del catalogo per theme-init.js, che lo precarica subito sulle pagine diverse dalla home
        // (catalogo, scheda, guida): il download parte con l'HTML invece che dopo l'avvio di React.
        const catalog = assets.find((f) => /^assets\/recipes-[\w-]+\.json$/.test(f));
        if (catalog) out = out.replace('<head>', `<head>\n    <meta name="pastata-catalog" content="${base}${catalog}" />`);
        const head = assets.find((f) => /^assets\/02-seppia-[\w-]+\.svg$/.test(f));
        if (head) out = out.replace('<span class="topbar__mascot" aria-hidden="true"></span>', `<img class="mascot topbar__mascot" src="${base}${head}" width="44" height="41" alt="" />`);
        return out;
      },
    },
  };
}

/**
 * Solo demo. GitHub Pages non applica public/_headers: la CSP va in un meta tag, senza alcun host esterno
 * (connect-src 'self' impedisce anche per errore qualsiasi chiamata a servizi esterni). noindex: la demo non va nei motori.
 * frame-ancestors non vale nei meta tag: su GitHub Pages l'incorniciamento non si può bloccare (documentato).
 */
function demoHtml(): Plugin {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
  ].join('; ');
  // GitHub Pages risponde 404 ai percorsi "veri" (/pastata/ricette/...): li porta all'indirizzo con # equivalente.
  const notFound = `<!doctype html><html lang="it"><head><meta charset="UTF-8" /><meta http-equiv="Content-Security-Policy" content="${csp}" /><meta name="robots" content="noindex, nofollow" /><title>PASTATA?! — demo</title><script src="/pastata/404.js"></script></head><body><p><a href="/pastata/">Apri PASTATA?!</a></p></body></html>`;
  const redirect = `(function(){var b='/pastata/',p=location.pathname;location.replace(p.indexOf(b)===0&&p.length>b.length?b+'#/'+p.slice(b.length).replace(/^\\/+/,'')+location.search:b);})();`;
  return {
    name: 'pastata-demo-html',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '404.html', source: notFound });
      this.emitFile({ type: 'asset', fileName: '404.js', source: redirect });
    },
    transformIndexHtml: (html) =>
      html
        .replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />\n    <meta name="robots" content="noindex, nofollow" />`)
        .replace('<title>PASTATA?!</title>', '<title>PASTATA?! — demo</title>'),
  };
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const e2eBackend = env.VITE_E2E_MEMORY_BACKEND === 'true';
  if (command === 'build' && mode === 'production' && e2eBackend) {
    throw new Error('VITE_E2E_MEMORY_BACKEND non può essere attivo in un build di produzione.');
  }
  // Tre modi: live (predefinito: API del Worker su /api), demo (tutto nel browser, GitHub Pages), e2e (backend in memoria per i test).
  const appMode = env.VITE_APP_MODE || 'live';
  if (appMode !== 'live' && appMode !== 'demo') throw new Error(`VITE_APP_MODE deve essere "live" o "demo", non "${appMode}".`);
  const isDemo = appMode === 'demo';
  if (isDemo && e2eBackend) throw new Error('Demo e backend di test in memoria non si combinano.');

  // La demo vive su GitHub Pages in un sottopercorso (https://<utente>.github.io/pastata/).
  const base = isDemo ? '/pastata/' : '/';
  return {
    base,
    define: { __DEMO__: JSON.stringify(isDemo) },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '@data': fileURLToPath(new URL('./data', import.meta.url)),
      },
    },
    // La demo in anteprima si comporta come GitHub Pages: nessun header, solo la CSP nel meta tag.
    preview: { headers: isDemo ? {} : previewHeaders() },
    // Sviluppo live: le chiamate /api vanno al Worker locale (`npm run dev:api`, porta 8787). La demo non ha API.
    server: isDemo ? {} : { proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: false, xfwd: false } } },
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
      staticShell(base),
      isDemo && demoHtml(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'theme-init.js'],
        manifest: {
          // id, scope e cache diversi tra demo e live: le due app installate non si mescolano mai.
          id: base,
          name: isDemo ? 'PASTATA?! demo' : 'PASTATA?!',
          short_name: 'PASTATA?!',
          description: isDemo ? 'Versione di prova di PASTATA?!: i dati restano sul dispositivo.' : 'Ricette di pasta per ogni occasione.',
          lang: 'it',
          dir: 'ltr',
          start_url: base,
          scope: base,
          display: 'standalone',
          orientation: 'any',
          background_color: '#F9F6F1',
          theme_color: '#E50914',
          categories: ['food', 'lifestyle'],
          icons: [
            { src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: `${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: `${base}icons/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            { src: `${base}icons/icon-maskable-192.png`, sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          ],
          shortcuts: [
            { name: 'Estrai una pastata', short_name: 'Estrai', url: isDemo ? `${base}#/estrai` : '/estrai' },
            { name: 'Lista della spesa', short_name: 'Spesa', url: isDemo ? `${base}#/spesa` : '/spesa' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest,json}'],
          globIgnores: ['**/print/**', '**/icons/source/**'],
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          cacheId: isDemo ? 'pastata-demo' : 'pastata',
          navigateFallback: `${base}index.html`,
          navigateFallbackDenylist: isDemo ? [] : [/^\/auth\//, /^\/api\//],
          cleanupOutdatedCaches: true,
          // Nessun runtime caching per /api: dati personali e foto private non entrano mai nella cache del service worker.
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
