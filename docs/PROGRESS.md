# Stato del lavoro

Aggiornato: 15.12.2026. Branch: `claude/stoic-edison-67l0pd`.

## Completato

- Fondamenta: documenti, skill installate nel progetto (`SKILLS_AUDIT.md`), design system "Etichetta", brand dot-matrix (wordmark, numeri, mascotte, icone PWA, favicon).
- Pipeline dati: schema Zod, build deterministico (`npm run catalog:build`), dedup (URL, fonte, Jaccard ingredienti/titolo/tecniche), rating velocità calcolato, report automatico (`npm run catalog:report` → `DATA_QUALITY_REPORT.md`).
- Frontend completo:
  - home, catalogo con filtri e URL, scheda ricetta con porzioni dinamiche, estrazione, modalità cucina, spesa, "Cosa abbiamo in casa?";
  - diario con upload foto, Hall of Fame, pannello owner con procedura guidata per le ricette, profilo, pagina regalo, 404, errori.
- Backend:
  - 3 migrazioni Supabase con RLS e storage privato;
  - inviti e ruoli;
  - test RLS su Postgres locale;
  - script di import sicuro per la foto di Pastata #001 (provato in dry-run).
- PWA: manifest, icone (anche maskable), service worker senza dati privati, offline del catalogo, avviso di aggiornamento.
- Sicurezza: CSP e header, nessun segreto, noindex sulle pagine private.
- Materiali stampabili: cartolina fronte/retro, fascetta, certificato simbolico (`print/`). QR reale con `npm run print:postcard -- --url …`.
- Documentazione: `DEPLOYMENT_GUIDE`, `OWNER_HANDOVER`, `SECURITY`, `COSTS`, `FEATURE_MATRIX`, `DECISIONS`.

## Test eseguiti (15.12.2026, in questo ambiente)

| Suite | Comando | Risultato |
| --- | --- | --- |
| Type-check | `npx tsc -b` | pulito |
| Lint | `npx eslint .` | pulito |
| Unit (dominio) | `npm test` | 26/26 |
| E2E Playwright (Pixel 7 + desktop 1440; responsive su 9 viewport, anche orizzontale) | `npm run test:e2e` | 58/58 |
| RLS su Postgres 16 locale | `npm run test:db` | tutti superati |
| Build di produzione | `npm run build` | ok |

Gli E2E su diario, ruoli, upload e pannello usano il **backend in memoria**. Il login Google reale e Supabase reale **non sono stati provati**: servono credenziali (vedi `DEPLOYMENT_GUIDE.md` §5).

## Lighthouse (registrato, non stimato)

**Condizioni**
- Lighthouse 12.8.2, preset mobile predefinito (Moto G Power emulato, rete 4G lenta simulata, CPU 4×).
- Chromium headless.
- Build di produzione servito da `vite preview` su localhost, senza backend configurato.
- Il deploy su Cloudflare (HTTP/2–3, brotli) darà numeri diversi: vanno rimisurati sull'URL pubblico.

Misura finale con il catalogo da 108 ricette:

| Pagina | Perf | Access. | Best pr. | SEO | FCP | LCP | TBT | CLS |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| / | 91 | 100 | 100 | 100 | 2.4 s | 3.1 s | 40 ms | 0.002 |
| /ricette | 91 | 100 | 100 | 100 | 2.3 s | 3.1 s | 60 ms | 0 |
| /ricette/mezze-maniche-… | 91 | 100 | 100 | 100 | 1.9 s | 3.3 s | 80 ms | 0 |
| /estrai | 88 | 100 | 100 | 100 | 2.3 s | 3.1 s | 190 ms | 0 |
| /regalo | 91 | 100 | 100 | 63 (noindex voluto) | 2.3 s | 3.2 s | 60 ms | 0 |

La prima misura della scheda ricetta è fallita per un errore di tracciamento di Lighthouse (`NO_NAVSTART`); il valore in tabella viene dalla ripetizione.

**Prima delle ottimizzazioni** (catalogo da 82): home 73 (CLS 0,21, LCP 3,5 s), catalogo 75 (TBT 470 ms).

**Obiettivo Performance ≥ 90:** raggiunto su 4 pagine su 5. L'estrazione è a 88 (TBT 190 ms, causa non approfondita). Accessibilità ≥ 95 e Best Practices ≥ 90 raggiunte ovunque. Il limite rimasto è l'LCP: l'illustrazione richiede React e il catalogo (~107 KB gzip).

## Non completato / aperto

- **Catalogo: 108 ricette da 108 fonti indipendenti su 100 domini.** Obiettivo dei 100 raggiunto, con questo limite: la verifica è dai risultati di ricerca (URL, autore, estratti), nessuna pagina è stata letta direttamente. 19 ricette sono ricostruite dal solo titolo, dichiarato nella scheda. Molte dosi sono stime editoriali dichiarate. I candidati raccolti sono 110, contro i 130–160 previsti.
- Distribuzione dei tempi: il 65 % è entro 25 minuti, contro l'obiettivo del 70 % (**non raggiunto**). Il 96 % è entro 35 minuti (raggiunto). I tempi non sono stati ritoccati per far tornare il conto.
- Nessuna pagina di fonte letta direttamente: il proxy dell'ambiente blocca i siti di cucina. Le verifiche sono dai risultati di ricerca (`search_indexed`).
- Login Google, storage e RLS su un progetto Supabase reale: da verificare dopo il deploy.
- Foto di Pastata #001: da importare con lo script sulla macchina di Pietro.
- P2 non fatti: statistiche avanzate, Pastata Wrapped.

## Prossimo comando

```bash
npm ci && npm run build && npx vite preview
```

Poi seguire `docs/DEPLOYMENT_GUIDE.md` dal §1.
