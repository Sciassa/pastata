# Project brief — PASTATA?!

Sintesi operativa del Master Development Prompt (Founding Edition) ricevuto il 14.12.2026.

## Contesto
- Committente: Pietro. Destinatario e proprietario finale: Seppia.
- Le "pastate": serate in cui cucinano insieme paste sfiziose, economiche, rapide, a volte sperimentali, spesso viste sui social. Nate a cena dalla zia di Seppia. Ne hanno fatte 3–4, senza un inventario preciso.
- Una sera: Super Smash Bros, Seppia ha vinto per circa due ore di fila (easter egg opzionale, solo testuale).
- Foto autentica della prima pastata → **Pastata #001**. Ricetta, data, voti e commenti non sono noti: non si inventano.
- Una ricetta già cucinata da loro viene da un video TikTok di @denise_maestri (non necessariamente quella della foto).

## Vincoli
- Pronto per revisione entro il 17.12.2026; consegna 22.12.2026. Pietro è all'estero dal 18 al 21.
- Budget totale ≤ 20 € (dominio e materiale fisico compresi; il dominio lo compra Pietro). Infrastruttura gratuita: da M09 Cloudflare Workers, D1 e KV nei piani Free (prima era previsto Supabase Free, sostituito perché mette in pausa i progetti inattivi).
- Nessuna pubblicazione definitiva senza approvazione. Nessun dominio hardcodato.
- Repository GitHub **pubblico** → foto e dati personali mai nel repo.

## Prodotto (P0)
Brand originale (wordmark, mascotte seppia dot-matrix), home editoriale, ≥100 ricette da ≥100 fonti indipendenti verificate,
visual per ogni ricetta, rating, abbinamenti, catalogo con ricerca e filtri, estrazione casuale, login Google reale (da M09 gestito dal Worker),
diario privato con foto, preferiti, pannello proprietario con ruoli lato database, responsive, PWA, sicurezza (RLS), export,
pagina regalo, build, documentazione di deploy e handover.

## P1
Porzioni dinamiche, lista della spesa, modalità cucina con timer e wake lock, "cosa abbiamo in casa", Hall of Fame, dark mode,
offline del catalogo, materiali stampabili.

## P2
Easter egg Smash, statistiche avanzate, predisposizione Capacitor.
