# PASTATA?! — stato del rilascio (M09)

Aggiornato il 17.12.2026.

## Verdetto

**GO per la configurazione e i test reali, con riserve.**

Il codice è completo e tutti i controlli eseguibili senza account veri sono passati. **Niente è stato pubblicato**
e niente è stato provato su Cloudflare, Google o OVHcloud veri: il sito non è online. «Pronto» qui significa
«pronto per essere configurato da Pietro seguendo `OPERAZIONI_PIETRO.md`», non «rilasciato».

Le riserve:

1. Nessuna verifica su infrastruttura reale (elenco al §3). La prova generale con due account Google (fase A8
   della guida) è il vero collaudo e va fatta **prima** di creare il codice regalo vero.
2. Lighthouse mobile sotto 90 nelle misure locali (Home 78–80, Ricette 70).
3. I comandi sono stati provati su Linux, non su Windows.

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
| Il limite di 215 è realmente imposto | sì | Nel Worker, anche con salvataggi contemporanei |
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
| Strategia di rollback | sì | `DISASTER_RECOVERY.md` |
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
- `wrangler rollback` e Time Travel di D1.
- Comandi su Windows PowerShell.
- Stampa della cartolina e lettura del QR dalla carta.

## 4. Documentazione

| Documento | Stato |
|---|---|
| `OPERAZIONI_PIETRO.md` | nuovo |
| `M09_ARCHITECTURE.md`, `M09_MIGRATION_AUDIT.md`, `M09_SECURITY_AUDIT.md`, `M09_TEST_REPORT.md`, `M09_COSTS_AND_LIMITS.md`, `M09_RELEASE_STATUS.md`, `M09_PROGRESS.md` | nuovi |
| `DISASTER_RECOVERY.md`, `GIFT_REDEMPTION.md`, `README.md` | nuovi |
| `RILASCIO_PASSO_PASSO.md`, `DEPLOYMENT_GUIDE.md`, `OWNER_HANDOVER.md`, `LIVE_RELEASE_CHECKLIST.md`, `SECURITY.md`, `COSTS.md` | riscritti per Cloudflare |
| `CLAUDE.md`, `DECISIONS.md`, `PROGRESS.md`, `PROJECT_BRIEF.md`, `DEMO_GUIDE.md` | aggiornati |
| `FEATURE_MATRIX.md`, `IMPLEMENTATION_PLAN.md`, `M07_STATO.md` | segnati come storici |
| `legacy/supabase/` | archivio del vecchio backend |

## 5. Prossimo passo

Leggere la pull request, poi iniziare da `OPERAZIONI_PIETRO.md`, fase A1.
