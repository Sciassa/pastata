# Screenshot di QA

Generati con Playwright (Chromium, `deviceScaleFactor` 1) dal build `--mode e2e`, senza sessione: niente dati personali, niente diario. Nomi: `<percorso>-<larghezza>-<tema>.png`.

Revisione in due giri (15.12.2026):
1. **Mobile 390.** Mascotte ridisegnata (a 16 px sembrava una batteria), cuore delle card spostato, placeholder di ricerca accorciato.
2. **Desktop 1440 e tema scuro**, con stati da membro e proprietario verificati a parte con dati di test non salvati qui. Correzioni: filtri a stelle resi leggibili (numero + stella, intervallo evidenziato), riquadro dell'estrazione allineato, titolo nascosto per l'ordine dei titoli nel catalogo.

Rigenerare: `npm run test:e2e` copre l'assenza di overflow su 9 viewport; gli screenshot si rifanno con uno script Playwright sul build `--mode e2e` (`npx vite build --mode e2e --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 4321`).

**M10 (19.12.2026) — `m10/`.** Le ricette di Seppia: catalogo con il filtro «Provenienza», sezione vista da ospite e da Seppia, scheda, editor (racconto, sistemazione automatica, proposta bloccata, proposta buona, anteprima), ricetta pubblicata. A 390 px (`deviceScaleFactor` 2) e 1440 px, dal build `--mode e2e` con dati di prova e un «modello» simulato dal test: nessuna risposta è di Workers AI. Le barre fisse sono rese statiche solo per la cattura a pagina intera. Il giro completo a 8 larghezze è descritto in `docs/M10_TEST_REPORT.md` §3.
