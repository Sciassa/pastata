# Rilascio di PASTATA?! — passo passo per Pietro

Lista corta e ordinata. Il dettaglio di ogni passo è in `DEPLOYMENT_GUIDE.md` (indicato tra parentesi).
Costo: 0 €. Il dominio è l'unica spesa possibile ed è **facoltativo**: senza dominio il sito funziona su
`https://<progetto>.pages.dev`.

## Prima: decidi di chi sono gli account

Account di Seppia fin da subito, così non serve nessun trasferimento (`OWNER_HANDOVER.md`, strada A), oppure account
tuoi da trasferire dopo il 22 (strada B). Il resto della lista vale per entrambe le strade.

## Il 17.12 (circa 90 minuti)

1. **Unisci la PR #3** su GitHub, dopo averla guardata. La demo si aggiorna da sola.
2. **Supabase** (§1, 15 min): progetto Free in Europa; nel SQL Editor esegui le **7 migrazioni** in ordine; controlla
   che il bucket `diary-photos` sia *Private*; copia Project URL e chiave *publishable*. La chiave `service_role` non
   va mai in Cloudflare, in GitHub o in chat.
3. **Google OAuth** (§2, 15 min): progetto Google Cloud, schermata di consenso con soli `openid email profile`,
   client *Web application* con redirect `https://<ref>.supabase.co/auth/v1/callback`; ID e secret in Supabase →
   Providers → Google. Disattiva il provider Email. Aggiungi come *test users* la tua email e quella di Seppia.
4. **Cloudflare Pages** (§3, 10 min): collega il repository, build `npm run build`, output `dist`, variabili
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `NODE_VERSION=22`. Nient'altro, mai `VITE_APP_MODE`.
5. **URL in Supabase** (§2.5): Site URL e Redirect URLs con l'indirizzo `pages.dev` appena creato. Aggiungi lo stesso
   indirizzo alle *JavaScript origins* del client Google.
6. **Owner** (§4): nel SQL Editor l'invito `owner` per l'email Google di Seppia. Se prepari tu i contenuti, crea un
   invito `owner` anche per te e fai un primo accesso.
7. **Foto della Pastata #001** (§4), dal tuo computer, dove c'è l'originale:
   - copia la foto in `private/pastata-001.jpg` (cartella ignorata da git);
   - `npm run import:pastata-001 -- private/pastata-001.jpg --dry-run` e guarda l'anteprima;
   - poi il comando reale con `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `OWNER_EMAIL` solo nella shell.
     L'owner indicato deve aver già fatto un accesso.
8. **Verifiche** (§5, 15 min) con due account Google, uno invitato e uno no: login, diario privato, foto che non si
   apre dall'account non invitato, logout. Apri il pannello da owner una volta: comunica al database le ricette statiche (tetto di 215); prima di farlo il database rifiuta ricette nuove.
9. **Primo backup**: *Pannello → Dati e backup → Scarica backup* e
   `npm run backup:photos -- export private/backup-foto-2026-12-17`, poi `verify`. Copia tutto fuori dal repository.
10. **Catalogo mensile** (`OWNER_HANDOVER.md`): nel repository GitHub, *Settings → Secrets and variables → Actions →
    Variables*: `SUPABASE_URL` e `SUPABASE_ANON_KEY` (la chiave publishable). Nessuna chiave segreta.

## QR e cartolina

- **Senza dominio**: `npm run print:postcard -- --url https://<progetto>.pages.dev/regalo`.
- **Con dominio**: solo se decidi di comprarlo (nessun acquisto è stato fatto). Prima collegalo (§6), aggiorna gli URL
  in Supabase e Google, poi `npm run print:postcard -- --url https://<dominio>/regalo`.
- Apri il PDF in `print/`, inquadra il QR con il telefono e controlla che apra `/regalo` prima di stampare.

## Il 22.12, alla consegna

1. Seppia fa il suo primo accesso con Google: diventa owner.
2. Se hai usato account tuoi, segui `OWNER_HANDOVER.md` §2 (strada B) e poi la pulizia §3: rimuovi il tuo ruolo
   owner dal pannello, ruota le chiavi, cancella le copie locali della foto se Seppia lo preferisce.

## Cose che restano da verificare dal vivo

- Login Google reale e callback (mai provati con un account vero in sviluppo).
- RLS e storage sul server Supabase vero (testati su Postgres locale).
- I due workflow del catalogo con un database vero.
