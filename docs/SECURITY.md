# Sicurezza e privacy — PASTATA?!

Principio: **ogni controllo di accesso sta nel database**. L'interfaccia nasconde i pulsanti per comodità, ma un client modificato non ottiene nulla in più, perché decidono Row Level Security e le policy dello storage.

## Ruoli

| Ruolo | Come si ottiene | Cosa può fare |
| --- | --- | --- |
| Ospite (anonimo) | nessun accesso | catalogo, estrazione, spesa, cucina, preferiti **locali** sul dispositivo |
| Autenticato non invitato | accesso Google senza invito | come l'ospite; vede "Questo diario è privato" |
| Membro (`member`) | invito dell'owner, accettato con la stessa email Google | diario (leggere, scrivere le proprie voci, foto, voti), raccolte sincronizzate |
| Collaboratore (`collaborator`) | invito con ruolo collaboratore | come il membro, più creare e modificare ricette e modificare voci di diario altrui |
| Owner (`owner`) | **solo** con un invito creato nel SQL editor di Supabase (bootstrap) o da un altro owner | tutto: eliminare ricette (tombstone), accessi, contenuti del sito, backup e ripristino |

- Il primo login **non** rende owner nessuno. `claim_invite()` crea il membro solo se esiste un invito per l'email **confermata dal server** (`auth.users.email_confirmed_at`, scritta solo da Supabase Auth; Google la conferma al primo accesso) e concede esattamente il ruolo dell'invito. Fino al 16.12 bastava `user_metadata.email_verified` nel token, che l'utente può modificare da solo: con la registrazione via email attiva, un impostore poteva accettare l'invito di un altro, anche quello da owner. Corretto dalla migrazione `20261216000002`, con test di regressione (il test fallisce senza la correzione).
- Un membro può cambiare solo il proprio nome visualizzato: il trigger `members_guard_update` rifiuta cambi di ruolo, email o id da chi non è owner.
- L'ultimo owner non può essere rimosso né retrocesso (`protect_last_owner`).
- Le funzioni di ruolo (`is_member`, `is_editor`, `is_owner`) sono `security definer` con `search_path` fissato.

## Tabelle e policy (`supabase/migrations/`)

| Tabella | Lettura | Scrittura |
| --- | --- | --- |
| `members` | membri | update del proprio nome; delete solo owner |
| `invites` | solo owner | solo owner |
| `recipes` (override, tombstone, ricette nuove) | tutti (il catalogo è pubblico) | insert/update editor; delete owner |
| `site_settings` (dedica, storia, profilo, nomi categorie) | tutti per le chiavi pubbliche; `dedication` e `story` solo membri | solo owner |
| `collections` | solo le proprie | solo le proprie |
| `diary_entries`, `diary_ratings`, `diary_photos` | membri | autore o editor; delete autore o editor. `created_by` non si può cambiare (trigger `keep_created_by`, migrazione `20261216000001`): un editor non può "prendersi" una voce altrui |

Storage: bucket `diary-photos` **privato** (`public = false`), 5 MB per file, solo `image/webp` e `image/jpeg`. Il percorso deve essere `entries/<uuid voce esistente>/<uuid>.webp|jpg`. Lettura solo per i membri, tramite **URL firmati di 10 minuti**. Elimina chi ha caricato la foto o un editor.

## Test eseguiti (`npm run test:db`, Postgres 16 locale con shim di `auth`/`storage`)

Risultato: **tutti superati**. Coprono:

1. Un estraneo autenticato non diventa membro, non legge il diario, non si auto-assegna un ruolo (insert in `members` e update del ruolo rifiutati).
2. Il primo login non rende owner; l'invito owner sì.
3. Un membro legge il diario e scrive le proprie voci, non modifica quelle altrui, non gestisce accessi e non può promuoversi.
4. Le raccolte di un utente non sono visibili a un altro.
5. Anonimo: catalogo e impostazioni pubbliche sì; diario, foto, membri, inviti no.
6. Un collaboratore modifica ricette ma non elimina e non gestisce accessi.
7. Un membro rimosso perde subito l'accesso.
8. Storage: niente upload fuori dal percorso previsto o verso voci inesistenti; niente lettura per non membri.
9. (16.12) Impostazione `story`: la scrive solo l'owner, la leggono solo i membri; chiavi sconosciute rifiutate; anonimi non vedono né storia né dedica.
10. (16.12) Nessuno riassegna `created_by` di voci, voti o foto, nemmeno su righe proprie o da collaboratore.
11. (16.12) Un account con email non confermata ma `user_metadata.email_verified = true` non accetta l'invito; l'invito resta libero.
12. (16.12) Cancellare un account non cancella né blocca il diario: le sue voci e i suoi voti restano senza autore.

Limite: gli shim locali imitano `auth.uid()`, `auth.jwt()` e `storage.objects`, non sono il server Supabase. Dopo il deploy va ripetuta la verifica manuale (vedi `DEPLOYMENT_GUIDE.md` §9).

## Frontend

- **Nessun segreto nel bundle.** Il browser riceve solo `VITE_SUPABASE_URL` e la chiave **pubblicabile** (prevista dalla documentazione di Supabase per il client, protetta dalle RLS). La `service_role` esiste solo nella dashboard e, se serve, nella shell locale di chi lancia `npm run import:pastata-001`: mai in `.env.local`, mai nel repository.
- **OAuth**: flusso PKCE di supabase-js; il parametro `next` del callback è accettato solo come percorso interno (`safeNext`: niente URL assoluti, niente `//`).
- **XSS**: React fa l'escaping; nessun `dangerouslySetInnerHTML` con dati utente. Gli SVG delle illustrazioni sono generati dal codice, non da input.
- **Upload**: validazione di tipo e dimensione, ricodifica su canvas (EXIF e GPS rimossi), limite finale 5 MB, poi validazione del bucket lato server.
- **Dati personali solo in memoria**: diario e foto non vanno in `localStorage` né nella cache del service worker. Al logout si rimuovono la sessione Supabase (`sb-*`), le chiavi locali private e la `sessionStorage`, e lo stato del diario in memoria viene azzerato.
- **Service worker**: precache solo degli asset statici e del catalogo; `runtimeCaching` vuoto (niente risposte Supabase, token o foto); `/auth/*` escluso dal fallback di navigazione.
- **Backend in memoria per i test E2E**: si attiva solo con `--mode e2e`. Il build di produzione si interrompe se `VITE_E2E_MEMORY_BACKEND=true`.
- **Nessun analytics, nessun tracking, nessun font o script di terzi.**

## Versione demo (GitHub Pages)

La demo è un **build separato** (`npm run build:demo`), non un interruttore della versione vera.

- `__DEMO__` è sostituito con `true`/`false` al momento del build. Nel build live il backend demo, la pagina `/demo` e il banner non esistono (verificato da `scripts/check-build.mjs` e da un test E2E): non c'è parametro, URL o valore in `localStorage` che li attivi.
- Il build demo **si ferma** se trova `VITE_SUPABASE_URL` o `VITE_SUPABASE_PUBLISHABLE_KEY`, e `check-build` lo rifiuta se contiene un indirizzo `*.supabase.co`, la libreria Supabase o una chiave. La CSP della demo ha `connect-src 'self'`: il browser blocca qualsiasi chiamata esterna. Un test E2E registra tutte le richieste di una sessione completa: nessuna esce dall'origine.
- Persone di prova (Seppia, Pietro, Ospite) con ruoli **solo locali**: non esistono su Supabase, non si esportano e non si importano. Cambiare `localStorage` fa solo diventare un'altra persona di prova, in una demo senza dati reali.
- Niente login Google, nemmeno simulato; email solo nel dominio riservato `@demo.invalid` (gli inviti della demo rifiutano indirizzi veri).
- Dati e foto restano in IndexedDB di quel browser. Le foto sono Blob, mai Base64 in `localStorage`. Prima di caricare una foto la demo avvisa di usare foto di prova.
- Nessun dato demo entra mai nella versione vera: l'esportazione della pagina `/demo` ha un formato proprio (`pastata-demo-export`) che il pannello non accetta, e i backup scaricati dal pannello della demo portano `origin: "demo"` e la versione vera li rifiuta.
- GitHub Pages non applica `public/_headers`: CSP e `noindex` sono nel meta tag; `frame-ancestors` e HSTS non si possono impostare lì (limite noto, accettabile per una demo senza dati reali).

## Controlli automatici sui build

`scripts/check-build.mjs` gira dopo ogni `npm run build` e `npm run build:demo`, e nel workflow di GitHub. Blocca:
foto JPEG/HEIC e file privati, sourcemap, chiavi `service_role` o segrete, token GitHub/AWS, chiavi private, JWT con
ruolo diverso da `anon`, indirizzi email personali; nella demo anche Supabase; nel live anche il codice demo e di test.
Il workflow `deploy-demo.yml` rifiuta inoltre di pubblicare se in git sono tracciati file `private/` o foto JPEG.

## Header (`public/_headers`, Cloudflare Pages)

- `Content-Security-Policy`: `default-src 'self'`; script e stili solo `'self'`; immagini `'self' data: blob: https://*.supabase.co`; connessioni `'self' https://*.supabase.co`; `frame-ancestors 'none'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `upgrade-insecure-requests`.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`, `Strict-Transport-Security`.
- `Permissions-Policy`: fotocamera solo per il sito stesso; microfono, geolocalizzazione e pagamenti disattivati.
- `X-Robots-Tag: noindex` su `/regalo`, `/diario*`, `/admin*`; `robots.txt` esclude anche `/profilo` e `/auth/`.

Gli stessi header si applicano a `vite preview`, quindi i test E2E girano con la CSP attiva (verificato in `e2e/platform.spec.ts`).

## Repository pubblico

- `private/` è in `.gitignore`: la foto di Pastata #001 non è mai entrata nel repository (verificabile con `git log --all -- private`).
- `.env*` in `.gitignore` tranne `.env.example`.
- Le dipendenze di `npm audit` segnalate come moderate riguardano strumenti di build (catena `workbox-build` → `minimatch`), non il codice che arriva al browser.

## Cose da fare dopo il deploy (umane)

- In Supabase: Auth → URL Configuration con i soli URL reali (vedi `DEPLOYMENT_GUIDE.md`).
- Creare l'invito owner per l'email di Seppia dal SQL editor.
- Ripetere a mano le verifiche del §9 della guida di deploy con due account Google reali.
- Il **login Google reale non è stato testato**: in sviluppo non c'erano credenziali. I test E2E usano un backend in memoria che imita le sessioni.
- Elenco completo dei punti aperti prima della versione vera: `docs/LIVE_RELEASE_CHECKLIST.md`.
