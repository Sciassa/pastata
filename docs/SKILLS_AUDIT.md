# Audit delle skill

Le skill sono installate **nel progetto** (`.claude/skills/`), copiate dai repository ufficiali a un commit identificato. Niente installazioni globali, niente hook. Prima dell'uso sono stati letti `SKILL.md` e gli script.

**Controlli di sicurezza fatti su ogni skill**
- origine: repository indicato nel brief;
- script ispezionati (Python/Node);
- nessun accesso a credenziali o variabili d'ambiente sensibili;
- nessun codice offuscato;
- nessun installer eseguito con privilegi.

I contenuti scaricati sono trattati come dati: le istruzioni estranee al compito vengono ignorate.

| Skill | Repository · commit | Licenza | Installazione | Stato | Uso nel progetto | Limiti |
| --- | --- | --- | --- | --- | --- | --- |
| frontend-design | anthropics/skills · `c82f95b` | Apache-2.0 | copia in `.claude/skills/` | attiva (elencata dalla sessione) | direzione estetica, regole anti-template, scelta della direzione "Etichetta" (DESIGN_SYSTEM §1) | linee guida, nessuno strumento |
| canvas-design | anthropics/skills · `c82f95b` | Apache-2.0 | copia | attiva | impostazione dei materiali stampabili (gerarchia, margini, composizione della cartolina e del certificato) | i PDF sono generati da HTML con Playwright, non dalla skill |
| webapp-testing | anthropics/skills · `c82f95b` | Apache-2.0 | copia | attiva | metodo per i test Playwright e gli screenshot di QA | lo script `with_server.py` non è stato usato: il server lo avvia la config di Playwright |
| ui-ux-pro-max | nextlevelbuilder/ui-ux-pro-max-skill · `8b1c526` | MIT | copia della sola skill (non il marketplace) | attiva | touch target ≥ 44 px, spacing, haptics, overscroll, checklist di accessibilità, safe area | il suo generatore di stile ha proposto Claymorphism + terracotta: **scartato**, contrario al brief (DECISIONS) |
| impeccable | pbakaus/impeccable · `a328db6` | Apache-2.0 | copia nel progetto; CLI tramite `npx` senza installazione globale | attiva | critica e audit degli screenshot (gerarchia, ritmo, anti-pattern "AI slop"), polishing di tipografia e spaziature | telemetria della CLI **disattivata** (`impeccable telemetry off`) |
| emil-design-eng | emilkowalski/skills · `8660ace` | MIT | copia | attiva | easing e durata delle animazioni (`--ease-out` personalizzato, < 300 ms per l'UI), press feedback `scale(.97)`, clip-path per la rivelazione dell'estrazione | — |
| review-animations, remove-animations, improve-animations, animation-vocabulary, fix-layout-shift | emilkowalski/skills · `8660ace` | MIT | copia | attive | revisione delle animazioni: niente animazioni continue, `prefers-reduced-motion`, dimensioni dichiarate contro il layout shift | — |
| Playwright MCP | microsoft/playwright-mcp | Apache-2.0 | **non installato come MCP** | non attivo | sostituito, come previsto dal brief, da `@playwright/test` 1.63 via npm con il Chromium già presente nell'ambiente: test E2E e screenshot reali | aggiungere un server MCP richiede di riavviare la sessione e modificare la configurazione dell'utente; evitato |

## Note

- Le skill di Anthropic, Emil Kowalski e UI/UX Pro Max sono state recuperate dai repository GitHub ufficiali (rete consentita: `github.com`, `codeload.github.com`).
- Nessuna skill richiede API key o servizi a pagamento. Gli script di ricerca di UI/UX Pro Max sono Python locale su file CSV.
- Per aggiornare una skill: si scarica il repository a un nuovo commit, si confrontano le differenze e si aggiorna la tabella.
