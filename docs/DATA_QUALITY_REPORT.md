# Report qualità dati — catalogo PASTATA?!

Generato da `npm run catalog:report` il 2026-12-16 a partire da `data/recipes.json`, `data/build-log.json` e `data/curation.json`. Nessun numero è scritto a mano.

## Sintesi

| Voce | Valore | Obiettivo | Stato |
| --- | --- | --- | --- |
| Candidati raccolti (file grezzi) | 176 | 130–160 | raggiunto |
| Ricette nel catalogo | 158 | ≥ 100 | raggiunto |
| Ricette valide (schema Zod) | 158 | tutte | raggiunto |
| URL originali distinti | 158 | ≥ 100 | raggiunto |
| Fonti editoriali indipendenti (autori/pubblicazioni) | 158 | ≥ 100 | raggiunto |
| …di cui con esistenza verificata (letta o indicizzata) | 158 | ≥ 100 | raggiunto |
| Domini/piattaforme distinti | 119 | ≥ 15 | raggiunto |
| Entro 25 minuti | 65 (41%) | ≥ 70% | **non raggiunto** |
| Entro 35 minuti | 114 (72%) | ≥ 90% | **non raggiunto** |
| Oltre 45 minuti | 25 | 0 | **non raggiunto** |

### Cosa significa "verificata"

Dalla milestone 07 ogni ricetta del catalogo ha un record di audit (`data/audit/m07/`) scritto dopo aver letto la pagina della fonte: dati strutturati della ricetta quando c'erano, altrimenti il testo. Le fonti che rispondono 403, 404 o 429 non sono state aggirate: quelle ricette sono archiviate o in riserva. Per questo:

- **fetched** (pagina letta direttamente): **158**.
- **search_indexed** (URL e contenuto visti nei risultati del motore di ricerca: titolo, autore, estratti con ingredienti e tempi): **0**.
- Le ricette con base **title** (0) hanno fonte esistente ma contenuto ricostruito editorialmente dal titolo e dalla tecnica nota: lo dichiara la pagina della ricetta, in rosso, nel blocco Fonte.

Nessuna fonte è contata come "letta" se non lo è stata. Le fonti in `not_accessible` non sono contate tra le verificate.

| Verifica | Ricette |
| --- | --- |
| fetched | 158 |

| Base del contenuto | Ricette |
| --- | --- |
| page | 158 |

## Piattaforme e domini

| Piattaforma | Ricette |
| --- | --- |
| website | 156 |
| tiktok | 1 |
| youtube | 1 |

<details><summary>119 domini</summary>

| Dominio | Ricette |
| --- | --- |
| blog.giallozafferano.it | 33 |
| blog.cookaround.com | 3 |
| altacucina.co | 2 |
| cucinaregionaleitaliana.it | 2 |
| foodnetwork.com | 2 |
| lacucinaitaliana.it | 2 |
| vegolosi.it | 2 |
| abcnews.go.com | 1 |
| agnolotti.it | 1 |
| andy-cooks.com | 1 |
| avirtualvegan.com | 1 |
| bbcgoodfood.com | 1 |
| bbcgoodfoodme.com | 1 |
| bertolli.it | 1 |
| bitemybun.com | 1 |
| bonduelle.it | 1 |
| brianlagerstrom.com | 1 |
| budgetbytes.com | 1 |
| buonissimo.it | 1 |
| cademartori.it | 1 |
| casapappagallo.it | 1 |
| caterinacellai.it | 1 |
| cavolettodibruxelles.it | 1 |
| chefjeanpierre.com | 1 |
| chiaramaci.com | 1 |
| connoisseurusveg.com | 1 |
| cookpad.com | 1 |
| corriere.it | 1 |
| cucchiaio.it | 1 |
| cucinabotanica.com | 1 |
| culturecheesemag.com | 1 |
| dailyherald.com | 1 |
| directoalpaladar.com | 1 |
| dissapore.com | 1 |
| donnahay.com.au | 1 |
| evabaldini.it | 1 |
| favfamilyrecipes.com | 1 |
| feastingathome.com | 1 |
| feelgoodfoodie.net | 1 |
| foodbymaria.com | 1 |
| foodfromportugal.com | 1 |
| giadzy.com | 1 |
| giverecipe.com | 1 |
| gorgonzola.com | 1 |
| grantourismotravels.com | 1 |
| gustoblog.it | 1 |
| hadiaslebanesecuisine.com | 1 |
| halfbakedharvest.com | 1 |
| hebbarskitchen.com | 1 |
| hot-thai-kitchen.com | 1 |
| hovogliadidolce.it | 1 |
| huangkitchen.com | 1 |
| hungryhuy.com | 1 |
| identitagolose.it | 1 |
| ifs-food.it | 1 |
| ilcalabresedelnord.com | 1 |
| ilclubdellericette.it | 1 |
| ilgiornaledelcibo.it | 1 |
| indianhealthyrecipes.com | 1 |
| innovazioneinpentola.it | 1 |
| irishexaminer.com | 1 |
| isabeleats.com | 1 |
| italiaatavola.net | 1 |
| jamieoliver.com | 1 |
| joshuaweissman.com | 1 |
| kalofagas.ca | 1 |
| kawalingpinoy.com | 1 |
| labna.it | 1 |
| lacucinadimanu.it | 1 |
| lacucinaimperfetta.com | 1 |
| livesicilia.it | 1 |
| loveandlemons.com | 1 |
| mangiarebene.com | 1 |
| minimalistbaker.com | 1 |
| misya.info | 1 |
| muybuenoblog.com | 1 |
| mykoreankitchen.com | 1 |
| norecipes.com | 1 |
| offbeatbudapest.com | 1 |
| okonomikitchen.com | 1 |
| omnivorescookbook.com | 1 |
| patpuglia.it | 1 |
| pbs.org | 1 |
| petitchef.it | 1 |
| presidentformaggi.it | 1 |
| quechoisir.org | 1 |
| rainbowplantlife.com | 1 |
| recipetineats.com | 1 |
| redhousespice.com | 1 |
| ricardocuisine.com | 1 |
| ricetta.it | 1 |
| ricettafacileconcinzia.it | 1 |
| ricette.giallozafferano.it | 1 |
| ricettecondivise.it | 1 |
| ricettedalmondo.it | 1 |
| ricettedellanonna.net | 1 |
| sainsburysmagazine.co.uk | 1 |
| salepepe.it | 1 |
| saltandlavender.com | 1 |
| sbs.com.au | 1 |
| scattidigusto.it | 1 |
| senzalinea.it | 1 |
| sicucina.it | 1 |
| skinnyspatula.com | 1 |
| smittenkitchen.com | 1 |
| soniaperonaci.it | 1 |
| splendidtable.org | 1 |
| sunglowkitchen.com | 1 |
| sunset.com | 1 |
| tarasmulticulturaltable.com | 1 |
| tavolartegusto.it | 1 |
| thedailymeal.com | 1 |
| thegreekfoodie.com | 1 |
| thehappyfoodie.co.uk | 1 |
| thekoreanvegan.com | 1 |
| themediterraneandish.com | 1 |
| thewoksoflife.com | 1 |
| veganricha.com | 1 |
| vetricommunity.org | 1 |

</details>

## Distribuzioni

### Categoria

| Categoria | Ricette | % |
| --- | --- | --- |
| Cremose | 23 | 15% |
| Mare | 19 | 12% |
| Regionali rivisitate | 14 | 9% |
| Salvacena | 13 | 8% |
| Carne e salumi | 12 | 8% |
| Verdure | 12 | 8% |
| Fusion asiatiche | 11 | 7% |
| Pesti e salse verdi | 11 | 7% |
| Speziate | 11 | 7% |
| Pomodoro | 9 | 6% |
| Croccanti | 8 | 5% |
| Formaggi | 8 | 5% |
| Gourmet accessibili | 7 | 4% |

### Tempo totale

| Fascia | Ricette | % |
| --- | --- | --- |
| ≤ 20 min | 9 | 6% |
| 21–25 min | 56 | 35% |
| 26–30 min | 33 | 21% |
| 31–35 min | 16 | 10% |
| 36–40 min | 14 | 9% |
| 41–45 min | 5 | 3% |
| > 45 min | 25 | 16% |

Minimo 18 min · mediana 30 min · massimo 360 min.

### Valutazioni (1–5)

| Stelle | Costo | Velocità | Complessità |
| --- | --- | --- | --- |
| ★ | 80 | 30 | 15 |
| ★★ | 40 | 30 | 97 |
| ★★★ | 30 | 33 | 36 |
| ★★★★ | 6 | 56 | 6 |
| ★★★★★ | 2 | 9 | 4 |

### Cucina, formato, diete

| Cucina | Ricette |
| --- | --- |
| italiana | 57 |
| italiana-regionale | 37 |
| internazionale | 17 |
| americana | 12 |
| fusion | 7 |
| greca | 5 |
| cinese | 4 |
| giapponese | 3 |
| indiana | 3 |
| messicana | 3 |
| coreana | 2 |
| francese | 2 |
| thai | 2 |
| filippina | 1 |
| mediorientale | 1 |
| spagnola | 1 |
| turca | 1 |

Formati di pasta distinti: **29**. Ricette vegetariane: **82**, vegane: **29**, piccanti: **51**.

## Duplicati

- Duplicati esatti (stesso URL canonico): **0**.
- Stessa fonte editoriale (stesso autore): **1** — il secondo candidato è escluso, perché ogni ricetta deve venire da una fonte diversa.
- Possibili duplicati semantici (ingredienti, titolo, tecniche, salsa): **0** — segnalati, non eliminati in automatico.



### Candidati esclusi

| Candidato | Motivo |
| --- | --- |
| B3-02 | curatela: accorpata (M04): tonno, capperi e pomodorini: la eoliana differisce solo per le olive; variante nelle sostituzioni |
| B3-03 | curatela: accorpata (M04): checca e caprese: pomodoro crudo e latticino fresco sulla pasta; variante alla checca nelle sostituzioni |
| B3-04 | curatela: accorpata (M04): stessa pasta e patate con provola; la fonte di Max Mariola è verificata solo dal titolo |
| B3-09 | curatela: stesso piatto di B1-24 (spaghetti all'assassina); tenuta la versione con contenuto verificabile negli estratti |
| B3-10 | curatela: accorpata (M04): stessa idea di ricotta e limone; tenuta la versione GialloZafferano, variante di Billy Parisi nelle sostituzioni |
| B4-12 | curatela: accorpata (M04): miso o doenjang con funghi: stessa struttura, variante al doenjang nelle sostituzioni |
| B4-23 | curatela: accorpata (M04): gochujang cremoso: la versione di #47 copre il profilo, la variante senza vodka è nelle sostituzioni |
| B4-18 | same-source con linguine-one-pan-con-pomodorini-cipolla-e-yleo (feelgoodfoodie) |

## Completezza

- Record incompleti (meno di 3 passaggi o ingredienti, campi mancanti): **0**.
- Ricette senza visual: **0**. Tutti i visual sono illustrazioni originali generate dal codice (`data/assets_manifest.json`).
- Asset senza licenza verificata: **0** (nessun asset di terzi).
- Ricette senza i tre abbinamenti (vino, birra, analcolico): **0**. Stili distinti usati: vino 101, birra 56, analcolico 82.
- Fonti non accessibili: **0**.
- Ricette con adattamenti editoriali dichiarati: **158**; con tempi o quantità stimati: **34**.

## Problemi culinari e correzioni

| Ricetta | Segnalazione |
| --- | --- |
| B2-08 | passaggio 4: quantità scritta nel testo ("25 g"): non segue le persone |
| B4-18 | tempo totale 18 min sotto il minimo realistico 20 (acqua 10 + pasta 9 + 1) |

Correzioni automatiche applicate in build: **296** (allergeni aggiunti dagli ingredienti, nomi normalizzati).

### Note di revisione

- #034 Linguine con funghi crudi al limone, aglio e timo: L'URL punta alla pubblicazione su Food Network della ricetta di Nigella Lawson, non al sito personale.
- #038 Fettuccine croccanti e morbide con ceci, alloro e limone: L'URL è una ripubblicazione AP (Daily Herald) di una ricetta Milk Street.
- B1-24: Ricetta one-pot (assassina): la pasta cuoce in padella, nessun passaggio di bollitura separato.
- #040 Orecchiette in un'unica pentola con salsiccia, asparagi, limone e basilico: Ricetta one-pot: nessun passaggio di bollitura separato.
- #073 Orzo greco cremoso con spinaci, feta, aneto e limone: Ricetta one-pot: nessun passaggio di bollitura separato.
- #059 Spaghetti al kimchi con pancetta, funghi e mozzarella: Il kimchi commerciale può contenere salsa di pesce o gamberetti: allergeni pesce e crostacei indicati per prudenza.
- #098 Rasta pasta vegana: penne ai tre peperoni, spezie jerk e latte di cocco: Gli ingredienti visti potrebbero venire dalla variante vegana pubblicata dallo stesso sito, non dalla pagina citata.
- #102 Insalata di fusilli, fagioli bianchi e verdure con salsa alle erbe tipo chimichurri: Evidenza minima: ingredienti visti senza quantità; dosi stimate.
- #104 Spaghetti somali con suugo suqaar: ragù di manzo allo xawaash: La lista ingredienti potrebbe venire da una ripubblicazione della stessa ricetta di Hawa Hassan, non dalla pagina di The Splendid Table.
- #105 Fettuccine Alfredo come all'origine: solo burro e Parmigiano Reggiano: Pubblicata da ABC News; la fonte editoriale registrata è il ristorante Alfredo alla Scrofa, autore della ricetta.
- #106 Calamarata napoletana con calamari e pomodorini: Evidenza parziale: poche quantità viste, il resto stimato.
- #107 Harak osbao: pasta e lenticchie siriana con melassa di melograno, cipolle e pane croccanti: Evidenza minima: ingredienti visti senza quantità; dosi stimate.
- #108 Tagliatelle alla fondue di porri, panna ed erba cipollina: Visti nei risultati 4 dei 6 ingredienti; gli altri sono un completamento editoriale dichiarato.
- Per alcune fonti l'URL esatto è stato ricostruito o normalizzato dai risultati di ricerca (shortlink ?p= di un sito di chef, ID video ricavato da un mirror, slug di un blog dedotto dal titolo): esistenza confermata nei risultati, pagina non letta.
- Per alcuni blog (es. Misya, Cucina Botanica) il nome dell'autrice deriva da conoscenza generale del sito, non dalla pagina letta.
- La coppia 'pasta alla eoliana con tonno' / 'mezze maniche tonno e capperi' è stata tenuta: ingredienti vicini ma condimento (crudo vs cotto) e fonte diversi.
- Batch 5: l'URL di Connoisseurus Veg è nella forma ?p= (unico URL di pagina visto nei risultati); quello di Grantourismo è la forma percent-encoded dell'URL in cirillico.
- Formati fuori elenco mappati sul più vicino e dichiarati nell'adattamento: busiate → casarecce, campanelle → radiatori. Alcuni ingredienti esteri sostituiti con equivalenti reperibili in Italia (es. queso fresco → feta o primo sale).

<details><summary>Ricette con contenuto ricostruito dal solo titolo (0)</summary>



</details>

## Milestone 07: audit delle fonti, ricetta per ricetta

Ogni record in `data/audit/m07/<candidato>.json` dice come è stata letta la fonte, le porzioni dichiarate, cosa è stato corretto e la decisione. La pipeline applica le correzioni e lega l'esito a un'impronta: se il record cambia, cambia l'impronta. Le nuove candidate entrano solo se **verified**; le storiche restano anche se **corrected_pending_review** (stime dichiarate nella scheda), altrimenti vengono archiviate.

| Voce | Valore |
| --- | --- |
| Record di audit | 235 |
| Ricette attive | 158 |
| …verified | 124 |
| …corrected_pending_review (stime dichiarate) | 34 |
| Archiviate (fonte non leggibile o diversa dalla scheda) | 10 |
| Candidate in coda per la proprietaria (riserve e non verificate) | 76 |

| Lettura della fonte | Record |
| --- | --- |
| pagina con dati strutturati | 148 |
| pagina (testo) | 61 |
| non letta | 25 |
| fonte alternativa | 1 |

| Esito / decisione | Record |
| --- | --- |
| verified / publish | 124 |
| corrected_pending_review / publish | 34 |
| needs_review / reserve | 27 |
| corrected_pending_review / reserve | 25 |
| verified / reserve | 15 |
| needs_review / archive | 10 |

<details><summary>Archiviate (10)</summary>

- #004 Spaghettoni mollicati con colatura di alici e prezzemolo: fonte (agrodolce.it) e alternativa non leggibili (HTTP 403, rete non consentita): dosi e metodo non verificabili
- #005 Trofie al pesto di pistacchi, robiola e mortadella croccante: fonte (cookist.it) non più disponibile (HTTP 404) e nessuna alternativa leggibile: dosi e metodo non verificabili
- #006 Rigatoni zucca, salsiccia e robiola: fonte (fattoincasadabenedetta.it) non leggibile (HTTP 403) e nessuna alternativa: dosi e metodo non verificabili
- #010 Spaghetti aglio, olio, peperoncino e gamberi: fonte (gamberorosso.it) non leggibile (HTTP 403) e nessuna alternativa: dosi e metodo non verificabili
- #012 Spaghetti aglio e olio con pomodori secchi e pangrattato dorato: fonte (ricette.donnamoderna.com) non leggibile (HTTP 403) e nessuna alternativa: dosi e metodo non verificabili
- #024 Spaghetti all'assassina in padella di ferro: la pagina letta (ricettasprint.it) è una variante al forno con pasta lessata, non il metodo in padella di ferro della scheda: dosi e metodo non verificabili
- #033 Ditalini con erbe stufate, ceci e yogurt: fonte (food52.com) non leggibile (HTTP 429) e alternativa (PDF) non scaricabile: dosi e metodo non verificabili
- #037 Rigatoni con salsa verde di cavolo nero, piselli e ricotta: fonte (cookieandkate.com) non leggibile (HTTP 403, rete non consentita) e nessuna alternativa: dosi e metodo non verificabili
- #039 Rigatoni all'harissa e mascarpone con basilico: fonte (deliciousmagazine.co.uk) non leggibile (HTTP 403) e nessuna alternativa: dosi e metodo non verificabili
- #054 Spaghetti burro e miso con tonno e cavolo cappuccio: fonte (justonecookbook.com) non leggibile (HTTP 403, rete non consentita) e nessuna alternativa: dosi e metodo non verificabili

</details>

## Milestone 04: prima e dopo

Baseline: catalogo al commit `edd0588` (108 ricette). Revisione senza i file di audit esterni (non ricevuti nella sessione): le correzioni sono patch per ricetta in `data/review-m4.json`, applicate dalla pipeline e tracciate nel log.

| Voce | Prima | Dopo |
| --- | --- | --- |
| Ricette attive | 108 | 158 |
| Ricette revisionate (patch M04) | — | 108 |
| Ricette aggiunte | — | 28 |
| Ricette accorpate in un'altra (id conservato come alias) | — | 6 |
| Ricette archiviate | — | 0 |
| Fonti editoriali indipendenti | 108 | 158 |
| Fonti lette direttamente | 0 | 158 |
| Fonti viste solo negli estratti di ricerca | 108 | 0 |
| …di cui ricostruite dal solo titolo | 19 | 0 |
| Fonti non verificabili | 0 | 0 |
| Entro 25 minuti | 70 (65%) | 65 (41%) |
| Entro 35 minuti | 104 (96%) | 114 (72%) |
| Tempo totale cambiato (ricette presenti prima e dopo) | — | 80 |
| Stelle del costo cambiate | — | 48 |
| Stelle della velocità cambiate (anche per la nuova scala) | — | 72 |
| Stelle della complessità cambiate | — | 22 |
| Con motivazione della complessità | 0 | 158 |

### Valutazioni prima e dopo

La velocità "prima" usa la scala precedente (10/15/20/30 minuti), "dopo" la scala M04 (20/25/30/40).

| Stelle | Costo prima | Costo dopo | Velocità prima | Velocità dopo | Complessità prima | Complessità dopo |
| --- | --- | --- | --- | --- | --- | --- |
| ★ | 22 | 80 | 20 | 30 | 10 | 15 |
| ★★ | 68 | 40 | 46 | 30 | 57 | 97 |
| ★★★ | 18 | 30 | 38 | 33 | 36 | 36 |
| ★★★★ | 0 | 6 | 4 | 56 | 5 | 6 |
| ★★★★★ | 0 | 2 | 0 | 9 | 0 | 4 |

### Reperibilità

| Livello | Ricetta come scritta | Con le alternative indicate |
| --- | --- | --- |
| A — Spesa semplice | 113 (72%) | 157 (99%) |
| B — Qualcosa di particolare | 31 (20%) | 1 (1%) |
| C — Pastata sperimentale | 14 (9%) | 0 (0%) |

Obiettivo: almeno l'85% realizzabile con una spesa normale o con una variante semplice documentata → 99% (raggiunto).
Ricette con almeno un ingrediente specialistico (livello C): **14**: #29, #56, #57, #61, #62, #69, #71, #79, #81, #90, #98, #104, #107, #117.

### Cucina (prima e dopo)

| Cucina | Prima | Dopo |
| --- | --- | --- |
| americana | 10 | 12 |
| cinese | 3 | 4 |
| coreana | 3 | 2 |
| filippina | 1 | 1 |
| francese | 2 | 2 |
| fusion | 8 | 7 |
| giapponese | 4 | 3 |
| greca | 4 | 5 |
| indiana | 2 | 3 |
| internazionale | 16 | 17 |
| italiana | 24 | 57 |
| italiana-regionale | 25 | 37 |
| mediorientale | 1 | 1 |
| messicana | 2 | 3 |
| spagnola | 1 | 1 |
| thai | 1 | 2 |
| turca | 1 | 1 |

### Prezzi del listino interno

Le stelle del costo sono calcolate da `scripts/lib/prices.ts` sulle quantità per due persone (non sulle confezioni intere); fasce 3/5/8/12 euro. Gli euro restano in `data/cost-report.json` e non entrano mai nell'app.

| Base del prezzo | Voci del listino |
| --- | --- |
| stima | 121 |
| fonte-indiretta | 1 |

Nessun prezzo è misurato a scaffale: i siti dei supermercati non erano raggiungibili dalla rete della sessione. Le stime sono dichiarate come tali.

### Accorpamenti

| Ricetta accorpata | In | Motivo |
| --- | --- | --- |
| B3-10 | #001 Mezze maniche ricotta, limone ed erbe | accorpata (M04): stessa idea di ricotta e limone; tenuta la versione GialloZafferano, variante di Billy Parisi nelle sostituzioni |
| B3-04 | #008 Pasta, patate e provola risottata | accorpata (M04): stessa pasta e patate con provola; la fonte di Max Mariola è verificata solo dal titolo |
| B3-02 | #020 Spaghetti alla eoliana con tonno, pomodorini, capperi e olive | accorpata (M04): tonno, capperi e pomodorini: la eoliana differisce solo per le olive; variante nelle sostituzioni |
| B3-03 | #025 Casarecce alla caprese con pomodori marinati e fiordilatte | accorpata (M04): checca e caprese: pomodoro crudo e latticino fresco sulla pasta; variante alla checca nelle sostituzioni |
| B4-23 | #047 Rigatoni alla vodka piccanti con gochujang e guanciale | accorpata (M04): gochujang cremoso: la versione di #47 copre il profilo, la variante senza vodka è nelle sostituzioni |
| B4-12 | #060 Penne cremose vegane al miso e funghi, in una pentola | accorpata (M04): miso o doenjang con funghi: stessa struttura, variante al doenjang nelle sostituzioni |

## File

- `data/recipes.json` catalogo validato · `data/sources.csv` una riga per fonte con evidenza del controllo · `data/assets_manifest.json` origine e licenza dei visual · `data/build-log.json` esclusioni, correzioni, duplicati.
- Rigenerare: `npm run catalog:build && npm run catalog:report`.
