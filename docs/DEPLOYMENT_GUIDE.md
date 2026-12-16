# Guida al deploy — PASTATA?!

Per Pietro (e, dopo il passaggio, per Seppia). Ogni passaggio indica se serve **un account**, **una conferma umana** o **un'informazione che ancora manca**.

Tempo stimato: circa 60–90 minuti la prima volta. Costo: 0 €, escluso il dominio.

**Ordine consigliato**
1. Supabase
2. Google OAuth
3. Cloudflare Pages su `*.pages.dev`
4. Owner e foto #001
5. Verifiche
6. Dominio (quando c'è)
7. Passaggio a Seppia (`OWNER_HANDOVER.md`)

> Decisione da prendere prima: **di chi sono gli account?** La strada più pulita è creare Supabase, Cloudflare e Google Cloud direttamente con l'account di Seppia, il giorno della consegna o dopo. Se Pietro prepara tutto prima con i propri account, servirà poi il trasferimento descritto in `OWNER_HANDOVER.md`. Entrambe le strade funzionano: questa guida vale per tutte e due.

---

> **Versione demo.** Per far provare il sito senza account c'è anche la demo su GitHub Pages, separata da tutto
> questo: vedi `docs/DEMO_GUIDE.md` (sezione "Per Pietro"). Non usa Supabase, Google né Cloudflare.
> Prima della versione vera, ripassa `docs/LIVE_RELEASE_CHECKLIST.md`.

## 0. Prerequisiti locali

- Node.js ≥ 20.19 (consigliato 22), npm, git.
- Comandi:

```bash
git clone https://github.com/Sciassa/pastata.git
```

```bash
cd pastata && npm ci
```

```bash
npm run build
```

`npm run build` controlla il catalogo, esegue il type-check e produce `dist/`. Se passa, il progetto è pronto per l'hosting.

Per provarlo in locale senza backend:

```bash
npm run dev
```

Il catalogo funziona; diario e login mostrano "backend non configurato".

---

## 1. Supabase *(account Supabase, gratuito)*

1. Su <https://supabase.com> crea un'organizzazione con piano **Free** e un progetto (regione consigliata: `eu-central-1` Francoforte o `eu-west`). Salva la password del database in un password manager: non va nel repository.
2. **Schema.** Dashboard → *SQL Editor* → incolla ed esegui, **in quest'ordine**, il contenuto di:
   1. `supabase/migrations/20261214000001_init.sql`
   2. `supabase/migrations/20261214000002_storage.sql`
   3. `supabase/migrations/20261215000001_diary_unknown_recipe.sql`
   4. `supabase/migrations/20261216000001_story_and_created_by.sql` (pagina "La nostra storia", autore delle voci non modificabile)
   5. `supabase/migrations/20261216000002_claim_invite_confirmed_email.sql` (gli inviti si accettano solo con email confermata dal server)
   6. `supabase/migrations/20261217000001_catalog_owner_and_proposals.sql` (solo la proprietaria modifica il catalogo; proposte e decisioni sulle candidate)
   7. `supabase/migrations/20261217000002_catalog_cap_and_validation.sql` (tetto di 215 ricette attive contando anche quelle aggiunte dal pannello, controllo di forma su ogni ricetta salvata)

   In alternativa, con la Supabase CLI: `supabase link` e poi `supabase db push`. Le migrazioni sono idempotenti: rieseguirle non duplica nulla.
3. **Bucket.** La seconda migrazione crea il bucket privato `diary-photos`. Verifica in *Storage* che sia segnato come **Private**.
4. **Ricette.** Non c'è niente da importare: il catalogo è statico, dentro il sito (`data/recipes.json`). Il database conserva solo modifiche, ricette nuove ed eliminazioni fatte dal pannello.
5. **Chiavi.** *Project Settings → API*: copia **Project URL** e la chiave **publishable** (o `anon`). La `service_role` / secret key **non** va mai in Cloudflare né nel repository.

## 2. Google OAuth *(account Google; conferma umana sulla console)*

1. <https://console.cloud.google.com> → nuovo progetto "PASTATA".
2. *APIs & Services → OAuth consent screen*:
   - tipo **External**, nome app `PASTATA?!`, email di supporto;
   - scope solo `openid`, `email`, `profile`.
   - Finché l'app è in modalità *Testing*, aggiungi come *Test users* le email Google di Seppia, di Pietro e dei collaboratori. In alternativa pubblica l'app: con soli scope di base non serve la verifica di Google.
3. *Credentials → Create credentials → OAuth client ID*, tipo **Web application**:
   - *Authorized JavaScript origins*: `https://<progetto>.pages.dev` (e più avanti il dominio definitivo), `http://localhost:5173` per lo sviluppo.
   - *Authorized redirect URIs*: **`https://<ref-progetto>.supabase.co/auth/v1/callback`**. È l'indirizzo di Supabase, non quello del sito: lo trovi in Supabase → *Authentication → Providers → Google*.
4. In Supabase → *Authentication → Providers → Google*: abilita e incolla **Client ID** e **Client Secret**. Il secret resta solo lì.
   Nella stessa pagina **disattiva il provider Email** (registrazione con email e password): PASTATA?! usa solo Google.
   Se resta attivo, tieni almeno **Confirm email** acceso. Il database accetta un invito solo se l'email è confermata
   dal server (migrazione `20261216000002`), ma meno porte aperte è meglio.
5. Supabase → *Authentication → URL Configuration*:
   - **Site URL**: `https://<progetto>.pages.dev`
   - **Redirect URLs**: `https://<progetto>.pages.dev/auth/callback**` e `http://localhost:5173/auth/callback**`. Il `**` serve perché l'app aggiunge `?next=…` per tornare alla pagina di partenza.

> **Stato attuale:** il codice del login è completo (PKCE, callback, errori, sessione scaduta, logout), ma **non è stato provato con un account Google reale**, perché durante lo sviluppo non c'erano credenziali. Va provato al passo 5.

## 3. Cloudflare Pages *(account Cloudflare, gratuito)*

1. Dashboard Cloudflare → *Workers & Pages → Create → Pages → Connect to Git* → repository `pastata` (serve autorizzare l'app GitHub di Cloudflare sul repository).
2. Build settings:
   - Framework preset: **None** (oppure Vite)
   - Build command: `npm run build`
   - Output directory: `dist`
   - Environment variables (Production e Preview):
     - `VITE_SUPABASE_URL` = Project URL
     - `VITE_SUPABASE_PUBLISHABLE_KEY` = chiave publishable
     - `NODE_VERSION` = `22`
3. *Save and Deploy*. L'indirizzo sarà `https://<progetto>.pages.dev`. Nome consigliato: `pastata`, se libero.
4. `public/_headers` (CSP e sicurezza) e `public/_redirects` (routing della SPA) vengono applicati automaticamente.
5. **Non pubblicare il link prima della revisione:** il progetto `pages.dev` è raggiungibile da chiunque abbia l'indirizzo, ma i dati privati restano protetti dal database. `/regalo` è `noindex`.

Alternativa senza Git: `npm run build`, poi `npx wrangler pages deploy dist --project-name pastata`. Richiede il login a Cloudflare.

## 4. Owner e Pastata #001 *(accesso alla dashboard Supabase)*

**Nominare l'owner.** Nessun login diventa owner da solo. Nel *SQL Editor*:

```sql
insert into public.invites (email, role) values ('email-google-di-seppia@gmail.com', 'owner')
on conflict (email) do update set role = 'owner', accepted_at = null;
```

Al primo accesso con quell'account Google l'invito diventa ruolo owner. Se Pietro deve preparare i contenuti prima della consegna, può creare anche un invito `owner` per sé e, dopo la consegna, farsi retrocedere o rimuovere da Seppia (pannello → Accessi). L'ultimo owner non può essere rimosso.

Gli altri accessi (Pietro, amici) li crea poi l'owner dal pannello: *Pannello → Accessi → Invita*, con email e ruolo (membro o collaboratore).

**Foto della prima pastata.** Sulla macchina di Pietro, dove sta il file originale:

1. Copia la foto in `private/pastata-001.jpg`. La cartella è ignorata da git.
2. Prova senza caricare nulla:

```bash
npm run import:pastata-001 -- private/pastata-001.jpg --dry-run
```

   Crea `private/pastata-001.preview.webp`: controlla che sia la foto giusta, solo ridimensionata e compressa.
3. Caricamento reale. La chiave di servizio va **solo** nella shell, per questo comando, e non viene salvata da nessuna parte:

```bash
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<secret> OWNER_EMAIL=<email-owner> npm run import:pastata-001 -- private/pastata-001.jpg
```

   L'owner deve aver già fatto almeno un accesso all'app. Lo script crea la voce **Pastata #001** (data "non registrata", nessuna ricetta, nessun voto: si completano dall'app) e carica la foto nel bucket privato senza metadati EXIF/GPS. È rieseguibile senza creare doppioni.

**Dedica del regalo.** Il testo predefinito è in `src/domain/settings.ts` (`DEFAULT_DEDICATION`); `{n}` diventa il numero reale di ricette. Due modi per cambiarlo:
- modificare quel file e rifare il deploy: il testo vale per tutti, anche senza login;
- *Pannello → Contenuti → Dedica*: il testo salvato è privato, quindi lo vede **solo chi ha fatto l'accesso**. Gli altri vedono il testo predefinito.

## 5. Verifiche dopo il deploy *(due account Google reali)*

Account A = owner, account B = Google non invitato.

- [ ] Home, catalogo, ricetta, estrazione, cucina e spesa funzionano senza login.
- [ ] *Profilo → Accedi con Google* con A: torni alla pagina di partenza e il Profilo mostra il ruolo Owner.
- [ ] Il diario mostra Pastata #001 con la foto. Il pulsante "Scarica foto" funziona.
- [ ] Con B, da una finestra in incognito: il diario dice "privato" e il pannello nega l'accesso.
- [ ] Con B, dalla console del browser: `fetch` diretto a `<ref>.supabase.co/rest/v1/diary_entries` con la chiave publishable restituisce `[]`.
- [ ] L'URL di una foto copiato e aperto dopo 10 minuti, o da B, non funziona.
- [ ] Logout: il diario sparisce. Ricaricando la pagina non resta nulla di privato.
- [ ] Installazione PWA su Android (Chrome: *Installa app*) e iOS (Safari: *Condividi → Aggiungi a Home*). In modalità aereo il catalogo si apre.
- [ ] *Pannello → Dati e backup → Scarica backup* produce un file JSON.
- [ ] Lighthouse (Chrome DevTools, mobile) sull'URL pubblico: registra i punteggi reali in `docs/PROGRESS.md`.

## 6. Dominio definitivo *(acquisto di Pietro; informazione mancante: il nome)*

1. Acquista il dominio. Cloudflare Registrar vende a prezzo di costo e semplifica il DNS; va bene anche un altro registrar.
2. Cloudflare Pages → progetto → *Custom domains → Set up a domain*. Se il DNS è su Cloudflare, il record viene creato da solo; altrimenti aggiungi il `CNAME` indicato, oppure sposta i nameserver su Cloudflare. HTTPS è automatico, con certificato gestito.
3. Aggiorna gli URL:
   - Supabase → *URL Configuration*: Site URL = `https://dominio`; aggiungi `https://dominio/auth/callback**` tra i Redirect URLs (tieni quello `pages.dev` finché serve).
   - Google Cloud → client OAuth: aggiungi `https://dominio` alle *JavaScript origins*. Il redirect URI di Supabase non cambia.
4. Rigenera la cartolina con il QR **reale**:

```bash
npm run print:postcard -- --url https://dominio/regalo
```

   I file pronti per la stampa sono in `print/*.pdf`. Senza `--url` il riquadro del QR resta vuoto e dichiarato: nessun QR finto.

## 7. Backup e ripristino

- **Dall'app** (owner): *Pannello → Dati e backup → Scarica backup*. Contiene ricette modificate e nuove, eliminazioni, impostazioni, diario (con voti e riferimenti alle foto), raccolte, membri e inviti. Le foto vanno scaricate a parte (vedi sotto). *Ripristina* reimporta ricette e impostazioni, non il diario.
- **Database completo**: Supabase → *Database → Backups*. Il piano Free ha backup giornalieri limitati; in alternativa `pg_dump` con la connection string, conservando il file **fuori** dal repository.
- **Foto** (script, dal computer di Seppia o di Pietro). La chiave di servizio sta solo nella shell, per quel comando:

```bash
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<secret> npm run backup:photos -- export private/backup-foto-2026-12-22
```

  Scarica tutte le foto del diario con un `manifest.json` (impronte SHA-256, voce del diario, dimensioni, didascalia). La cartella deve stare in `private/` (ignorata da git) o fuori dal repository: altrimenti lo script si rifiuta. Poi copia la cartella su un disco o un cloud personale.
  - Controllo del backup, senza rete: `npm run backup:photos -- verify <cartella>`.
  - Ripristino: prima `npm run backup:photos -- restore <cartella> --dry-run` (mostra il piano), poi senza `--dry-run`. È solo additivo: ricarica le foto mancanti e ricollega le righe del diario, non sovrascrive e non cancella nulla. Le foto di voci del diario non più esistenti vengono ignorate.
  - In alternativa, a mano: Supabase → *Storage → diary-photos* → download.
- **Progetto in pausa** (dopo 1 settimana senza uso): Supabase → progetto → *Restore project*. Il sito resta online e il catalogo funziona anche durante la pausa.
- **Ripristino da zero** (nuovo progetto Supabase):
  1. Ripeti i passi 1–2.
  2. Ricrea l'invito owner.
  3. Accedi.
  4. *Pannello → Ripristina* con il JSON.
  5. Il diario non si reimporta dal pannello: ripristina il dump `pg_dump` (voci, voti, righe delle foto) oppure ricrea le voci dall'app.
  6. Ricarica le foto con `npm run backup:photos -- restore <cartella>`: le voci devono già esistere, con gli stessi id del dump.

## 8. Aggiornare il sito

Ogni push sul branch di produzione collegato a Cloudflare Pages avvia un nuovo deploy. Agli utenti l'app installata mostra "È disponibile una nuova versione di PASTATA?!", senza ricaricare la pagina di nascosto.

Le ricette nuove arrivano dalla coda: il workflow *Catalogo settimanale* aggiorna le candidate (e avvia il deploy, così compaiono nel pannello), Seppia le approva, il workflow *Catalogo mensile* le pubblica il 1° del mese (variabili del repository `SUPABASE_URL` e `SUPABASE_ANON_KEY`, vedi `OWNER_HANDOVER.md`). Per aggiungerne a mano al catalogo statico: file in `data/raw/`, poi `npm run catalog:build && npm run catalog:report`. Il formato è in `docs/RECIPE_RAW_FORMAT.md`. Più semplice: *Pannello → Ricette → Nuova ricetta*, senza codice.

## 9. Riepilogo: cosa serve da Pietro

| Cosa | Perché | Quando |
| --- | --- | --- |
| Account Supabase, Google Cloud e Cloudflare (suoi o di Seppia) | infrastruttura | prima del 17.12 |
| Email Google di Seppia | invito owner e test user OAuth | prima del 17.12 |
| File originale della foto #001 sulla propria macchina | import nello storage privato | dopo il passo 4 |
| Nome del dominio | QR, URL autorizzati | quando acquistato |
| Testo della dedica, se diverso | pagina `/regalo` | facoltativo |
