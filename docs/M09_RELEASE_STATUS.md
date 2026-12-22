# PASTATA?! — stato del rilascio (M09)

> **Documento storico (nota del 22.12.2026).** Non esistono più: Pastata #001 speciale e la sua importazione, pagina «La
> nostra storia», dedica, cartolina e materiali di stampa, scheda «Regalo» del pannello, codice scritto a mano,
> `GIFT_PEPPER`. La gestione passa con un QR che cambia solo i ruoli (`GIFT_REDEMPTION.md`); il ritorno a versioni
> anteriori allo schema `0005` è bloccato (`DISASTER_RECOVERY.md` §3).

Aggiornato il 17.12.2026.

> **Aggiornamento M10 (19.12.2026).** Il limite di 215 ricette valeva solo per la preparazione iniziale del regalo
> ed è stato tolto: il catalogo può crescere senza un numero massimo. Dove questo documento parla del «limite di
> 215» o della «prenotazione del catalogo» descrive la situazione di M09; lo stato attuale è in
> `docs/M10_ARCHITECTURE.md`.

## Verdetto

**GO per la configurazione e i test reali, con riserve.**

Il codice è completo e tutti i controlli eseguibili senza account veri sono passati. **Niente è stato pubblicato**
e niente è stato provato su Cloudflare, Google o OVHcloud veri: il sito non è online. «Pronto» qui significa
«pronto per essere configurato da Pietro seguendo `OPERAZIONI_PIETRO.md`», non «rilasciato».

Le riserve:

1. Nessuna verifica su infrastruttura reale (elenco al §3). La prova generale con due account Google (fase A8
   della guida) è il vero collaudo e va fatta **prima** di creare il codice regalo vero.
2. Lighthouse mobile sotto 90 nelle misure locali (Home 78–80, Ricette 70).
3. Su Windows sono provati in automatico i comandi che non richiedono account (job `windows` della CI); quelli con
   account (login, setup, segreti, deploy vero) si provano per la prima volta sul PC di Pietro.
4. Il ritorno automatico alla versione precedente (M09.1) è provato con Cloudflare simulato, non su Cloudflare vero.

## 1. Criteri di accettazione

| Criterio | Stato | Nota |
|---|---|---|
| Il progetto mantiene tutte le funzionalità precedenti | sì | 68 prove nel browser invariate e superate; differenze in `M09_MIGRATION_AUDIT.md` §6 |
| Il frontend mantiene il design approvato | sì | Nessun restyling; pagine nuove (regalo, privacy, sezioni del pannello) con lo stesso sistema grafico; QA su 8 larghezze |
| Il catalogo è preservato | sì | 213 attive, 15 archiviate, invariato |
| Supabase non è necessario in produzione | sì | Libreria rimossa; `check-build` ne vieta ogni traccia |
| Il backend Cloudflare è implementato | sì | `worker/`; provato in locale |
| D1 configurabile con procedura documentata | sì, **non provata su account vero** | `cloudflare:setup`, `db:migrate:remote` |
| KV configurabile con procedura documentata | sì, **non provata su account vero** | `cloudflare:setup` |
| Le fotografie sono private e compresse | sì | Servite solo dal Worker; circa 300 KB, massimo 500 KB |
| Il limite di 215 è realmente imposto | sì in M09; **superato in M10** | Nel Worker, anche con salvataggi contemporanei; da M09.1 anche mentre si pubblica un catalogo nuovo. In M10 il limite è stato tolto: il catalogo non ha un numero massimo (`docs/M10_ARCHITECTURE.md`) |
| Il login Google è implementato | sì, **non provato con Google vero** | Provato con un provider finto che usa lo stesso protocollo |
| Il codice regalo è monouso e sicuro | sì | 100 bit, solo HMAC nel database, riscatto atomico |
| Non devo conoscere l'email di Seppia | sì | Seppia entra con il suo Google e scrive il codice |
| Il passaggio di proprietà è implementato | sì | Stessa transazione del riscatto |
| Il diario conserva i dati preesistenti | sì | Non esistevano dati in produzione; nel passaggio di proprietà i dati restano (test) |
| La Pastata #001 è importabile | sì, in locale | `import:pastata-001`; in produzione la esegue Pietro dal suo PC |
| Le automazioni sono adattate | sì, **non provate su GitHub contro il sito vero** | Leggono dall'API pubblica; nessuna chiave |
| I backup sono verificabili e ripristinabili | sì, in locale | Andata e ritorno identica byte per byte |
| La demo continua a funzionare | sì | 18 prove; build separata |
| La PWA continua a funzionare | sì, **non provata su un telefono reale** | Prove nel browser su manifest, service worker, offline |
| Le build passano | sì | Vera e demo |
| I test automatici passano | sì | `M09_TEST_REPORT.md` |
| Non sono presenti segreti nel repository | sì | Controllo automatico in build e CI |
| La documentazione è aggiornata | sì | Elenco al §4 |
| Guida Windows passo passo | sì | `OPERAZIONI_PIETRO.md` |
| Audit economico | sì | `M09_COSTS_AND_LIMITS.md` |
| Strategia di rollback | sì | Automatica nel deploy quando è sicuro, manuale in `DISASTER_RECOVERY.md` §3 |
| Pull request aperta, non unita | sì | Sciassa/pastata, pull request 4 |
| Test che richiedono infrastruttura reale indicati | sì | §3 e `M09_TEST_REPORT.md` §6 |

## 2. Differenze rispetto al prompt di M09

| Richiesta | Cosa c'è | Perché |
|---|---|---|
| Comando `gift:generate` | Il codice si crea dal pannello; da riga di comando ci sono `gift:status` e `gift:revoke` | Il segreto che firma il codice vive solo nel Worker: nessuno script può leggerlo, ed è meglio così |
| Comando `catalog:sync` | Non esiste | L'elenco delle ricette di base viaggia con il deploy: non c'è nulla da sincronizzare |
| Lighthouse ≥ 90 | Non raggiunto | Richiederebbe di cambiare come il sito costruisce le pagine, fuori dallo scopo di una migrazione |

## 3. Da verificare su infrastruttura reale

- Deploy dei due ambienti; creazione di D1 e KV; migrazioni remote.
- Accesso con Google vero: schermata di consenso, callback, due account.
- Diario e foto su D1 e KV veri; tempi di propagazione delle foto.
- Riscatto del regalo con due account veri (codice di prova).
- Dominio: acquisto, nameserver, certificato, `pastata.it` → `www.pastata.it`.
- `health:check` sugli indirizzi veri (cookie, intestazioni, solo HTTPS).
- Installazione sul Nothing Phone e catalogo offline.
- Deploy automatico da GitHub e permessi del token (facoltativo).
- Catalogo mensile contro il sito vero.
- `wrangler rollback` (anche quello automatico del deploy), `wrangler deployments status`, Time Travel di D1.
- ~~Prenotazione del catalogo su D1 remoto (primo `deploy:preview`).~~ Superato in M10: la prenotazione non esiste
  più; al suo posto il deploy controlla gli identificativi del catalogo (`docs/M10_ARCHITECTURE.md`).
- Che Google dia lo stesso identificativo alla stessa persona con credenziali nuove (facoltativo, `GOOGLE_OAUTH_RECOVERY.md` §5).
- `storage:audit` e `storage:clean-preview` su KV remoto (dopo la prova generale).
- Comandi con account su Windows PowerShell; criterio di esecuzione degli script su un PC nuovo (A2).
- Stampa della cartolina e lettura del QR dalla carta.

## 4. Documentazione

| Documento | Stato |
|---|---|
| `OPERAZIONI_PIETRO.md` | nuovo |
| `M09_ARCHITECTURE.md`, `M09_MIGRATION_AUDIT.md`, `M09_SECURITY_AUDIT.md`, `M09_TEST_REPORT.md`, `M09_COSTS_AND_LIMITS.md`, `M09_RELEASE_STATUS.md`, `M09_PROGRESS.md` | nuovi |
| `DISASTER_RECOVERY.md`, `GIFT_REDEMPTION.md`, `README.md` | nuovi |
| `GOOGLE_OAUTH_RECOVERY.md` | nuovo (M09.1) |
| `RILASCIO_PASSO_PASSO.md`, `DEPLOYMENT_GUIDE.md`, `OWNER_HANDOVER.md`, `LIVE_RELEASE_CHECKLIST.md`, `SECURITY.md`, `COSTS.md` | riscritti per Cloudflare |
| `CLAUDE.md`, `DECISIONS.md`, `PROGRESS.md`, `PROJECT_BRIEF.md`, `DEMO_GUIDE.md` | aggiornati |
| `FEATURE_MATRIX.md`, `IMPLEMENTATION_PLAN.md`, `M07_STATO.md` | segnati come storici |
| `legacy/supabase/` | archivio del vecchio backend |

## 5. Prossimo passo

Leggere la pull request, poi iniziare da `OPERAZIONI_PIETRO.md`, fase A1.
