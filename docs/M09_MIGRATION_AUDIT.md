# PASTATA?! — audit della migrazione da Supabase a Cloudflare (M09)

> **Documento storico (nota del 22.12.2026).** Non esistono più: Pastata #001 speciale e la sua importazione, pagina «La
> nostra storia», dedica, cartolina e materiali di stampa, scheda «Regalo» del pannello, codice scritto a mano,
> `GIFT_PEPPER`. La gestione passa con un QR che cambia solo i ruoli (`GIFT_REDEMPTION.md`); il ritorno a versioni
> anteriori allo schema `0005` è bloccato (`DISASTER_RECOVERY.md` §3).

Cosa dipendeva da Supabase, con cosa è stato sostituito, cosa è cambiato per chi usa il sito. Stato: 17.12.2026.

> **Aggiornamento M10 (19.12.2026).** Il limite di 215 ricette valeva solo per la preparazione iniziale del regalo
> ed è stato tolto: il catalogo può crescere senza un numero massimo. Dove questo documento parla del «limite» o
> del «tetto di 215» descrive la migrazione com'era in M09; lo stato attuale è in `docs/M10_ARCHITECTURE.md`.

## 1. Perché

Il piano gratuito di Supabase mette in pausa un progetto dopo un periodo senza attività, e va riattivato a mano.
Per un regalo che può restare chiuso per mesi non va bene. Cloudflare Workers, D1 e KV non hanno, nelle pagine
ufficiali lette il 17.12.2026, una regola di sospensione per inattività (assenza non dichiarata in modo esplicito:
`M09_COSTS_AND_LIMITS.md`).

## 2. Dati da migrare

**Nessuno.** Il progetto Supabase vero non è mai stato creato: fino a M08 esistevano solo lo schema, i test su
Postgres locale e la demo nel browser. Non c'è quindi un passaggio di dati tra database. La Pastata #001 entra
nel nuovo sistema con `npm run import:pastata-001` (foto privata, nessun dato inventato).

## 3. Inventario delle dipendenze e sostituzioni

| Prima (Supabase) | Dopo (Cloudflare) | Note |
|---|---|---|
| `@supabase/supabase-js` nel browser | `src/lib/backend/cloudflare.ts`: chiamate `fetch` a `/api/*` sulla stessa origine | Libreria rimossa da `package.json`. Nessuna chiave nel browser |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Nessuna variabile per il sito | `.env.example` aggiornato; `check-build` rifiuta ogni traccia di Supabase nella build |
| Supabase Auth (Google) | OIDC nel Worker: `worker/lib/oidc.ts`, sessioni in D1 | Il *client secret* sta solo nel Worker |
| Token in `localStorage` (gestiti dalla libreria) | Cookie `__Host-pastata_session`, HttpOnly | Nessun token leggibile da JavaScript |
| Postgres + Row Level Security | D1 + controlli nel Worker (`worker/lib/authz.ts`) | Vedi §4 |
| Funzioni SQL (`claim_invite`, `save_recipe`, limite 215, `next_pastata_number`) | Codice del Worker con istruzioni condizionali e `batch` | Stesse garanzie, provate con richieste contemporanee. Il limite di 215 è stato tolto in M10 (`docs/M10_ARCHITECTURE.md`) |
| Trigger (`keep_created_by`, ultimo proprietario) | `created_by` non è mai accettato dal browser; trigger D1 per l'ultimo proprietario | |
| Storage privato + URL firmati | KV + `GET /api/photos/<id>` con sessione | Nessun indirizzo condivisibile |
| 7 migrazioni in `supabase/migrations/` | 1 migrazione in `worker/migrations/0001_init.sql` | Le vecchie sono in `legacy/supabase/` |
| Test RLS su Postgres (`npm run test:db`) | Test dell'API su D1 e KV emulati (`npm run test:worker`) e prove nel browser sullo stack vero in locale (`npm run test:e2e:worker`) | `test:db` non esiste più |
| `scripts/import-private-photo.ts`, `scripts/backup-photos.ts` (chiave `service_role`) | `scripts/ops/import-pastata-001.ts`, `scripts/ops/backup.ts` (accesso `wrangler`) | Nessuna chiave amministrativa in file o variabili |
| Variabili `SUPABASE_URL` e `SUPABASE_ANON_KEY` nei workflow | Variabile `PASTATA_API_URL` (indirizzo pubblico del sito) | Il mensile legge un indirizzo pubblico, senza chiavi |
| Cloudflare Pages (previsto) | Workers Static Assets | Un solo deploy per sito e API |
| `public/_redirects` | `not_found_handling` in `wrangler.jsonc` | File rimosso; `check-build` controlla che non torni |
| CSP con `*.supabase.co` | CSP con `connect-src 'self'`, `img-src 'self' data: blob:` | `public/_headers` |
| Invito owner dal SQL editor | `npm run owner:bootstrap` | Rifiuta se un proprietario esiste già |
| Passaggio di proprietà: trasferimento di progetto + invito | Codice regalo monouso | Pietro non deve conoscere l'email di Seppia |

Dove resta la parola «Supabase»: in `legacy/`, nei documenti storici (`DECISIONS.md`, `PROGRESS.md`, piani e
report delle milestone precedenti) e nei controlli che ne vietano il ritorno. Nel sito pubblicato non c'è.

## 4. Dalle policy RLS ai controlli del Worker

| Regola di prima | Dove sta ora | Prova |
|---|---|---|
| Solo i membri leggono diario, voti, foto | `requireMember` su tutte le rotte del diario e delle foto | `worker/test/diary.test.ts`, E2E stack |
| Un membro modifica solo le proprie voci; collaboratore e proprietario tutte | confronto `created_by` + `isEditor` | `diary.test.ts` |
| Nessuno può intestare una voce a un altro | `created_by` viene dalla sessione, mai dal corpo della richiesta | `diary.test.ts` |
| Solo il proprietario scrive catalogo, impostazioni, inviti, ruoli | `requireOwner` | `catalog.test.ts`, `auth.test.ts` |
| Non si resta senza proprietario | trigger D1 `members_last_owner_*` | `auth.test.ts`, `gift.test.ts` |
| Invito valido una volta, per quell'email verificata | `claimInvite`: email verificata da Google, consumo condizionale | `auth.test.ts` |
| ~~Tetto di 215 anche con scritture contemporanee~~ | ~~`INSERT … SELECT` condizionale~~ | ~~`catalog.test.ts` (concorrenza)~~ Superato in M10: il tetto non esiste più (`docs/M10_ARCHITECTURE.md`) |
| Foto raggiungibili solo con permesso | byte serviti dal Worker dopo il controllo | `diary.test.ts`, E2E stack |
| Un account cancellato non rompe il diario | `ON DELETE SET NULL` sulle voci | `auth.test.ts` |

Differenza di fondo: con RLS il database rifiutava anche una richiesta scritta male dall'app. Ora c'è un solo
punto di controllo, il Worker; il database non è raggiungibile da Internet se non attraverso di lui (o con
l'accesso all'account Cloudflare). Per questo i test dell'API coprono ogni rotta con ogni ruolo.

## 5. Funzionalità: prima e dopo

| Funzione | Stato |
|---|---|
| Catalogo, filtri, ricerca, estrazione, scheda, slider porzioni, modalità cucina, lista della spesa | invariati (non usano il backend) |
| Preferiti e raccolte | invariati; salvati in D1 per chi ha fatto l'accesso |
| Diario, voti, Hall of Fame | invariati |
| Foto private | invariate per chi le guarda; più leggere (vedi §6) |
| Pannello: ricette, contenuti, candidate, proposte, accessi, backup | invariato; in più **Regalo** e **Spazio foto** |
| Pagina regalo | nuova: accesso con Google, codice, «scarta» |
| Profilo | in più: esci da tutti i dispositivi, cancella account, informativa |
| Pagina privacy | nuova |
| PWA e uso offline del catalogo | invariati |
| Demo su GitHub Pages | invariata |
| Automatismi del catalogo | invariati nel comportamento; leggono dall'API invece che da Supabase |
| Backup | più completo: dati e foto in un'unica cartella con impronte, ripristino provato |

## 6. Differenze che si notano (regressioni comprese)

| Differenza | Effetto | Perché |
|---|---|---|
| Ogni 90 giorni bisogna rifare «Accedi con Google» | Un tocco in più ogni tre mesi | Sessioni a durata fissa, senza rinnovo silenzioso: meno codice e meno rischi |
| Foto compresse a circa 300 KB (massimo 500 KB) | Meno dettaglio di una foto originale | 1 GB gratuito deve durare anni (`M09_COSTS_AND_LIMITS.md`) |
| Una foto appena caricata può non comparire subito su un altro telefono (fino a un minuto circa) | L'app riprova da sola | KV è a consistenza finale |
| Limiti giornalieri del piano gratuito | Oltre le quote l'API dà errore fino a mezzanotte UTC; il catalogo resta visibile | Scelta di non avere mai addebiti |
| Il pannello non serve più ad «allineare» l'elenco delle ricette di base | Un passaggio in meno al primo avvio | L'elenco viaggia con il deploy |
| `npm run test:db` non esiste più | Sostituito da `test:worker` e `test:e2e:worker` | Non c'è più Postgres |
| Lighthouse mobile misurato in locale: Home 78–80, Ricette 70, Regalo 81–84, Guida 82 | Obiettivo 90 non raggiunto, come in M08 | Il server locale non comprime i file: i numeri veri vanno rimisurati dopo il deploy |

Nessuna funzione esistente è stata tolta.

## 7. Cosa è stato archiviato

- `supabase/` → `legacy/supabase/` (schema, policy, test). Non viene eseguito né pubblicato.
- Le istruzioni Supabase nelle guide sono state sostituite. I documenti storici restano com'erano, con una nota in
  testa che rimanda a questa migrazione.
- Tornare alla versione Supabase: il codice è nella cronologia di git, su `main` prima dell'unione di questa PR.
