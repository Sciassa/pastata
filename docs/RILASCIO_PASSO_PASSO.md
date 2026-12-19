# Rilascio di PASTATA?! — la lista corta

Solo l'ordine dei passi. Ogni passo, con schermate, campi e comandi, è in **`OPERAZIONI_PIETRO.md`** (stesse sigle).
Stato: 19.12.2026, dopo M10 (Le ricette di Seppia). Le date della tabella sono quelle del piano originale: i passi
valgono nello stesso ordine in qualunque giorno li si faccia.

Costo: solo il dominio `pastata.it` (circa 3,65 € il primo anno, circa 11 € i successivi). Nessun abbonamento,
nessuna carta su Cloudflare. Senza dominio il sito funziona lo stesso su un indirizzo `workers.dev`.

## Prima di tutto

1. Leggi il rapporto della pull request 4 (M09, M09.1 e M10) e, se ti convince, **uniscila** a `main`. La demo si aggiorna da sola.
   Unire non pubblica nulla su Cloudflare: il deploy automatico è spento finché non lo accendi tu.

## 17 dicembre — circa 2 ore e mezza

| # | Passo | Guida |
|---|---|---|
| 1 | Account Cloudflare e Google Cloud; Node.js e Git sul PC; scaricare il progetto | A1–A3 |
| 2 | `npm run cloudflare:login` | A4 |
| 3 | Ambiente di **prova**: `cloudflare:setup`, `deploy:preview` | A5 |
| 4 | Credenziali Google, poi `cloudflare:secrets -- --preview` | A6 |
| 5 | `owner:bootstrap -- --preview`, primo accesso | A7 |
| 6 | **Prova generale con due account Google**: diario, foto, codice `TEST-…`, passaggio di proprietà; poi **Le ricette di Seppia** e la **riscrittura vera** con il secondo account | A8 (punti 8 e 9), `M10_AI_REWRITE.md` §9 |
| 7 | Ambiente **vero**: `cloudflare:setup`, `deploy:production`, `cloudflare:secrets`, `owner:bootstrap` | A9 |
| 8 | Salvare `wrangler.jsonc` su GitHub | A10 |
| 9 | Comprare `pastata.it` su OVHcloud, portarlo su Cloudflare, cambiare i nameserver | B1–B3 |
| 10 | Quando il dominio è attivo: `cloudflare:domain`, indirizzo di ritorno su Google, reindirizzamento da `pastata.it` | B4–B7 |
| 11 | Dedica e contenuti dal pannello | C1 |
| 12 | Foto della Pastata #001: `import:pastata-001` (prima `--dry-run`) | C2 |
| 13 | Backup su chiavetta: `backup:export`, `backup:verify` | C3 |
| 14 | **Codice regalo vero** dal pannello; scriverlo subito; non provarlo | C4 |
| 15 | Cartolina: `print:postcard`, stampa, QR provato dal telefono | C5 |
| 16 | Lista finale. Sul sito vero non scrivere nella sezione di Seppia e non riscattare il codice vero | C6 |

Se il dominio non si attiva prima della stampa: piano B (B8), la cartolina punta all'indirizzo `workers.dev`.

## 18–21 dicembre

Niente. Non ci sono server da tenere accesi né ping da mandare.

## 22 dicembre — 10 minuti

| # | Passo | Guida |
|---|---|---|
| 1 | `health:check` (o aprire il sito dal telefono) e `gift:status` | D |
| 2 | Consegna. Seppia inquadra il QR, entra con Google, scrive il codice | D, `GIFT_REDEMPTION.md` |
| 3 | Se qualcosa non va: tabella dei problemi | D, `DISASTER_RECOVERY.md` |

## Dopo

- Una volta l'anno: rinnovo del dominio.
- Ogni tanto: un backup.
- Se e quando vorrete: passaggio degli account tecnici a Seppia (`OWNER_HANDOVER.md`).

## Cosa non è stato verificato da chi ha scritto il codice

Tutto ciò che richiede account veri: Cloudflare, Google, OVHcloud, un telefono Android reale. La prova generale
del passo 6 esiste per questo. L'elenco completo è in `M09_RELEASE_STATUS.md`. Da M10 si aggiunge la riscrittura
con l'AI: è stata provata solo con un modello simulato (`M10_AI_REWRITE.md` §10).
