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

- Il primo login **non** rende owner nessuno. `claim_invite()` crea il membro solo se esiste un invito per l'email **verificata** nel token (Google la verifica) e concede esattamente il ruolo dell'invito.
- Un membro può cambiare solo il proprio nome visualizzato: il trigger `members_guard_update` rifiuta cambi di ruolo, email o id da chi non è owner.
- L'ultimo owner non può essere rimosso né retrocesso (`protect_last_owner`).
- Le funzioni di ruolo (`is_member`, `is_editor`, `is_owner`) sono `security definer` con `search_path` fissato.

## Tabelle e policy (`supabase/migrations/`)

| Tabella | Lettura | Scrittura |
| --- | --- | --- |
| `members` | membri | update del proprio nome; delete solo owner |
| `invites` | solo owner | solo owner |
| `recipes` (override, tombstone, ricette nuove) | tutti (il catalogo è pubblico) | insert/update editor; delete owner |
| `site_settings` (dedica, profilo, nomi categorie) | tutti, solo chiavi pubbliche | solo owner |
| `collections` | solo le proprie | solo le proprie |
| `diary_entries`, `diary_ratings`, `diary_photos` | membri | autore o editor; delete autore o editor |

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
