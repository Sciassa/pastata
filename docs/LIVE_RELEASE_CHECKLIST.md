# Checklist prima della versione vera (live)

Stato al 16.12.2026. La **demo** può andare online subito (vedi `DEMO_GUIDE.md`). La **versione vera** (Supabase + Google)
richiede i passaggi qui sotto. Ogni voce dice se è **chiusa** (con la prova), **aperta**, o **da fare da Pietro**.

## A. Problemi di sicurezza trovati nell'audit della milestone 02

| # | Problema | Stato | Prova |
|---|---|---|---|
| A1 | `claim_invite()` accettava `user_metadata.email_verified`, che l'utente può scrivere da solo: con la registrazione via email attiva, un impostore poteva accettare un invito altrui, anche da owner | **chiuso** — migrazione `20261216000002`: email e conferma lette da `auth.users` | `npm run test:db`, test "impostore": fallisce senza la migrazione, passa con |
| A2 | Le policy di update del diario non bloccavano il cambio di `created_by`: chi poteva modificare una voce poteva intestarla a un altro | **chiuso** — trigger `keep_created_by` (migrazione `20261216000001`) | `npm run test:db`, 3 casi (membro, collaboratore, voti) |
| A3 | `created_by NOT NULL` con `on delete set null`: cancellare un account che aveva scritto nel diario falliva | **chiuso** — colonna nullable, stessa migrazione | `npm run test:db`, "account cancellato" |
| A4 | Le ricette archiviate o eliminate riapparivano se il server non rispondeva (offline o progetto in pausa) | **chiuso** — ultime righe note salvate in locale e riconciliate anche offline | revisione del codice (`src/state/catalog.tsx`); scenario non coperto da E2E perché serve un backend che cada a metà |
| A5 | Un backup del pannello fatto nella demo si poteva ripristinare nella versione vera | **chiuso** — i backup portano `origin`; la versione vera rifiuta `demo` | E2E `pannello: un backup della demo non si importa` |
| A6 | Inviti: l'email dell'invito è normalizzata in minuscolo e accettata una sola volta | verificato | test RLS esistenti (§2, §7) |
| A7 | Il ripristino da backup non reimporta il diario (solo ricette e impostazioni) | **aperto, voluto** — il diario contiene dati personali e foto: si ripristina dal backup di Supabase o a mano, non con un file caricato dal browser | `DEPLOYMENT_GUIDE.md` §7 |
| A8 | Nessuna pipeline di controllo automatica | **chiuso** — `.github/workflows/ci.yml` (lint, unit, build live e demo con `check-build`) | file nel repository |

## B. Mai verificato su servizi reali (serve un account)

- [ ] **Login Google vero**, con due account reali (uno invitato, uno no). I test usano un backend in memoria. — *Pietro*
- [ ] **Policy RLS su Supabase vero**: ripetere a mano le verifiche di `DEPLOYMENT_GUIDE.md` §5. I test girano su
      Postgres locale con uno shim di `auth` e `storage`, non sul server Supabase. — *Pietro*
- [ ] **Storage**: caricare una foto, aprirla con URL firmato, verificare che l'URL scada e che un account non invitato
      non la apra. — *Pietro*
- [ ] **Callback OAuth** sull'indirizzo `pages.dev` e poi sul dominio definitivo. — *Pietro*

## C. Configurazione (DEPLOYMENT_GUIDE.md)

- [ ] Eseguire **tutte e sette** le migrazioni, nell'ordine (§1).
- [ ] Supabase Auth: **provider Email disattivato** (solo Google), o almeno "Confirm email" acceso (§2).
- [ ] Redirect URL solo verso gli indirizzi veri, niente `*` sul dominio.
- [ ] Bucket `diary-photos` **Private**.
- [ ] Nessuna variabile oltre a `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` su Cloudflare; **mai** `VITE_APP_MODE=demo`
      sul progetto live (il build live verrebbe fatto come demo: `check-build` lo segnala).
- [ ] Invito owner per l'email Google di Seppia dal SQL editor (§4).
- [ ] Foto #001 nello storage privato con `npm run import:pastata-001` (§4). Mai nel repository né nella demo.
- [ ] Primo backup delle foto con `npm run backup:photos -- export private/…` e `verify` (§7), copia fuori dal repository.
- [ ] Variabili del repository GitHub `SUPABASE_URL` e `SUPABASE_ANON_KEY` (chiave publishable) per il workflow mensile; nessuna `service_role` nei workflow.
- [ ] Aprire il pannello una volta da owner: sincronizza `catalog_limits.staticIds` con le ricette statiche attive. Finché non è fatto, il database rifiuta nuove ricette (tetto di 215).

## D. Prima di pubblicare

- [ ] `npm run build` passa (contiene `check-build` live: niente codice demo, niente segreti, niente foto).
- [ ] `npm test`, `npm run test:e2e`, `npm run test:db` verdi.
- [ ] La demo e la versione vera sono due progetti separati: nessun dato della demo va copiato in produzione.
- [ ] QR della cartolina generato solo con il dominio vero: `npm run print:postcard -- --url https://…/regalo`.

## E. Limiti noti, accettati

- GitHub Pages (demo) non permette header HTTP: niente `frame-ancestors` né HSTS sulla demo. Non contiene dati reali.
- Le azioni nel workflow sono fissate alla versione principale (`@v4`, `@v5`), non a un commit: da questo ambiente non era
  possibile leggere i repository delle azioni per ricavare gli hash. Si può irrigidire in seguito.
- Catalogo: 89 ricette verificate dai risultati di ricerca (non dalla pagina letta), 19 ricostruite dal solo titolo;
  65% entro 25 minuti (obiettivo 70%). Dettagli in `DATA_QUALITY_REPORT.md`.
