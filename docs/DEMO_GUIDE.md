# La versione demo — guida semplice

## Cos'è

Una copia di PASTATA?! che funziona **tutta nel browser**, senza account e senza server.
Serve a provare tutto (ricettario, diario, foto, pannello) senza toccare la versione vera (Cloudflare e Google), da cui è del tutto separata.

Indirizzo, quando GitHub Pages è attivo: **https://sciassa.github.io/pastata/**
(gli indirizzi interni hanno un `#`, per esempio `https://sciassa.github.io/pastata/#/ricette`).

## Come si usa

1. Apri il sito. In alto c'è una striscia gialla: **MODALITÀ DEMO — dati salvati su questo dispositivo**.
2. Ricette, estrazione, lista della spesa e modalità cucina funzionano subito.
3. Per diario e pannello tocca **Prova come Seppia** (nella striscia gialla, oppure in Diario → "Entra nella versione demo").
4. Puoi scegliere tra tre persone di prova:
   - **Seppia**, proprietario: ha il Pannello (ricette, ruoli, backup);
   - **Pietro**, collaboratore: ha il suo diario, niente pannello;
   - **Ospite**, un account qualunque, con il suo diario.
   Sono persone finte: nomi e ruoli valgono solo nella demo.
5. Per uscire o cambiare persona: striscia gialla → "Sei Seppia · cambia".
6. **Le ricette di Seppia** (dalla home o dal catalogo): tutti vedono la ricetta di esempio. Come **Seppia** compare
   «Scrivi una ricetta»: puoi crearne una, pubblicarla, modificarla, archiviarla, eliminarla. Come Pietro o Ospite
   no: è così anche nella versione vera, dove può scrivere un solo account.
7. Nell'editor, «Riscrivi in stile PASTATA?!» nella demo **non usa l'AI**: fa solo un riordino automatico (passaggi
   separati, maiuscole, punteggiatura) e lo dice. La riscrittura vera c'è solo sul sito vero.

## Dove finiscono i dati

- Restano **in questo browser, su questo dispositivo**. Un altro telefono non li vede.
- Non passano da nessun server e non finiscono mai nella versione vera.
- **Non è un archivio permanente**: se svuoti i dati di navigazione, o il browser libera spazio, si perdono.
- Per le foto usa **foto di prova**, non foto personali.

## Copia, ripristino, azzeramento

Dalla pagina **Versione demo** (striscia gialla → link):

- **Scarica**: un file con diario, foto, ricette modificate e impostazioni.
- **Ricarica da un file**: rimette i dati di un file scaricato prima. Chiede conferma, perché sostituisce quelli attuali.
  Accetta solo file della demo; persone e ruoli non si importano mai.
- **Azzera**: cancella tutto ciò che la demo ha salvato in quel browser. Chiede conferma.

## Cosa la demo NON fa

- Niente login con Google: c'è solo nella versione vera.
- Niente AI: nessuna chiamata a servizi esterni, nessuna risposta «finta» spacciata per vera.
- Niente sincronizzazione tra dispositivi.
- Niente notifiche.
- Niente trasferimento della gestione con il QR: `/regalo` rimanda alla home.
- I dati della demo non si trasferiscono nella versione vera: i backup della demo vengono rifiutati.

## Per Pietro: pubblicarla la prima volta

Il workflow `.github/workflows/deploy-demo.yml` è pronto. Al primo push ha passato install, controlli, test e build, e si
è fermato al passo `configure-pages` perché GitHub Pages non è ancora attivo. Servono due impostazioni sul sito di GitHub
(account del proprietario del repository):

1. **Settings → Pages → Build and deployment → Source: "GitHub Actions".**
2. **Settings → Environments → github-pages → Deployment branches and tags**: aggiungi la regola per il branch
   `restyle-demo` (di solito GitHub ammette solo il branch predefinito).
3. **Actions → "Demo su GitHub Pages" → Run workflow** sul branch `restyle-demo` (oppure un nuovo push su quel branch).
4. Dopo 1–2 minuti apri https://sciassa.github.io/pastata/.

Il repository è già pubblico, quindi GitHub Pages è gratuito. Nessun token o segreto da configurare.

## Provarla sul computer

```bash
npm ci
```

```bash
npm run dev:demo
```

Poi apri l'indirizzo che compare (finisce con `/pastata/`). Per la versione compilata: `npm run build:demo` e
`npm run preview:demo`.
