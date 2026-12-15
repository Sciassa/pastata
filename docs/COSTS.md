# Costi e limiti — PASTATA?!

Obiettivo: infrastruttura **gratuita**. L'unico costo previsto è il dominio, acquistato da Pietro dopo la revisione.

| Componente | Piano | Costo | Note |
| --- | --- | --- | --- |
| Hosting (Cloudflare Pages) | Free | 0 € | sito statico; nessun Worker o Function a pagamento |
| Database, Auth, Storage (Supabase) | Free | 0 € | nessuna carta di credito richiesta |
| Google OAuth (Google Cloud) | gratuito | 0 € | solo schermata di consenso e client OAuth; nessuna API a consumo |
| Font (Archivo, IBM Plex Mono) | SIL OFL 1.1 | 0 € | self-hosted |
| Illustrazioni, logo, mascotte | originali | 0 € | generati dal codice |
| Repository (GitHub) | Free | 0 € | |
| **Dominio** | — | **da sostenere** | il prezzo dipende dall'estensione e dal registrar; budget complessivo del regalo: max 25 € |
| Stampa cartolina, fascetta, certificato | — | eventuale | PDF pronti in `print/`, stampabili anche a casa |

Nessuna API di intelligenza artificiale, nessun servizio a consumo, nessuna funzione che richieda un abbonamento.

## Limiti dei piani gratuiti

Verificati il 15.12.2026 sulle pagine ufficiali ([Supabase pricing](https://supabase.com/pricing), [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits)). Possono cambiare: ricontrollarli prima del deploy.

**Supabase Free**
- Database 500 MB per progetto: il catalogo statico non sta nel database, quindi è largamente sufficiente.
- Storage file 1 GB: con foto da 200–500 KB sono circa 2.000–5.000 foto.
- Egress 5 GB al mese.
- 50.000 utenti attivi al mese (qui ne servono 2–5).
- Massimo 2 progetti attivi.
- **Pausa dopo 1 settimana di inattività.** Il progetto si riattiva dalla dashboard (*Restore project*). Mentre è in pausa il catalogo continua a funzionare: è statico, nel sito e nella cache offline. Diario e login mostrano un avviso con le istruzioni (pagina Profilo → Stato). Non c'è traffico artificiale per evitare la pausa: sarebbe un aggiramento dei termini.

**Cloudflare Pages Free**
- 500 build al mese, una alla volta, timeout 20 minuti.
- 20.000 file per sito (PASTATA?! ne pubblica meno di 100), 25 MiB per file.
- Banda per i siti statici non a consumo.

## Avvisi di quota nell'app

- Upload: errore comprensibile se lo storage rifiuta il file per spazio o dimensione ("Spazio gratuito esaurito: elimina qualche foto o controlla la quota nel pannello Supabase."), senza tentativi automatici infiniti.
- Le foto vengono compresse prima dell'upload (obiettivo ≤ 500 KB) proprio per restare lontani dal limite di 1 GB.
- In Supabase conviene attivare le email di avviso sull'utilizzo (Organization → Billing → Usage). Il piano Free non passa mai da solo a un piano a pagamento.
