# Report qualità dati — catalogo PASTATA?!

Generato da `npm run catalog:report` il 2026-12-15 a partire da `data/recipes.json`, `data/build-log.json` e `data/curation.json`. Nessun numero è scritto a mano.

## Sintesi

| Voce | Valore | Obiettivo | Stato |
| --- | --- | --- | --- |
| Candidati raccolti (file grezzi) | 110 | 130–160 | **non raggiunto** |
| Ricette nel catalogo | 108 | ≥ 100 | raggiunto |
| Ricette valide (schema Zod) | 108 | tutte | raggiunto |
| URL originali distinti | 108 | ≥ 100 | raggiunto |
| Fonti editoriali indipendenti (autori/pubblicazioni) | 108 | ≥ 100 | raggiunto |
| …di cui con esistenza verificata (letta o indicizzata) | 108 | ≥ 100 | raggiunto |
| Domini/piattaforme distinti | 100 | ≥ 15 | raggiunto |
| Entro 25 minuti | 70 (65%) | ≥ 70% | **non raggiunto** |
| Entro 35 minuti | 104 (96%) | ≥ 90% | raggiunto |
| Oltre 45 minuti | 0 | 0 | raggiunto |

### Cosa significa "verificata"

L'ambiente di sviluppo non può aprire i siti di cucina (il proxy di rete li blocca); lo strumento di ricerca web invece funziona. Per questo:

- **fetched** (pagina letta direttamente): **0**.
- **search_indexed** (URL e contenuto visti nei risultati del motore di ricerca: titolo, autore, estratti con ingredienti e tempi): **108**.
- Le ricette con base **title** (19) hanno fonte esistente ma contenuto ricostruito editorialmente dal titolo e dalla tecnica nota: lo dichiara la pagina della ricetta, in rosso, nel blocco Fonte.

Nessuna fonte è contata come "letta" se non lo è stata. Le fonti in `not_accessible` non sono contate tra le verificate.

| Verifica | Ricette |
| --- | --- |
| search_indexed | 108 |

| Base del contenuto | Ricette |
| --- | --- |
| snippet | 89 |
| title | 19 |

## Piattaforme e domini

| Piattaforma | Ricette |
| --- | --- |
| website | 105 |
| youtube | 2 |
| tiktok | 1 |

<details><summary>100 domini</summary>

| Dominio | Ricette |
| --- | --- |
| blog.giallozafferano.it | 8 |
| youtube.com | 2 |
| abcnews.go.com | 1 |
| agrodolce.it | 1 |
| andy-cooks.com | 1 |
| avirtualvegan.com | 1 |
| bbcgoodfoodme.com | 1 |
| beyondkimchee.com | 1 |
| billyparisi.com | 1 |
| bitemybun.com | 1 |
| blog.cookaround.com | 1 |
| brianlagerstrom.com | 1 |
| budgetbytes.com | 1 |
| buonissimo.it | 1 |
| cavolettodibruxelles.it | 1 |
| chefjeanpierre.com | 1 |
| chiaramaci.com | 1 |
| chilipeppermadness.com | 1 |
| connoisseurusveg.com | 1 |
| cookieandkate.com | 1 |
| cookist.it | 1 |
| cucchiaio.it | 1 |
| cucinabotanica.com | 1 |
| culturecheesemag.com | 1 |
| dailyherald.com | 1 |
| deliciousmagazine.co.uk | 1 |
| directoalpaladar.com | 1 |
| dissapore.com | 1 |
| donnahay.com.au | 1 |
| fattoincasadabenedetta.it | 1 |
| feelgoodfoodie.net | 1 |
| food52.com | 1 |
| foodbymaria.com | 1 |
| foodfromportugal.com | 1 |
| foodnetwork.com | 1 |
| gamberorosso.it | 1 |
| giadzy.com | 1 |
| giverecipe.com | 1 |
| grantourismotravels.com | 1 |
| gustoblog.it | 1 |
| hadiaslebanesecuisine.com | 1 |
| halfbakedharvest.com | 1 |
| hebbarskitchen.com | 1 |
| hot-thai-kitchen.com | 1 |
| hovogliadidolce.it | 1 |
| huangkitchen.com | 1 |
| hungryhuy.com | 1 |
| ilclubdellericette.it | 1 |
| indianhealthyrecipes.com | 1 |
| irishexaminer.com | 1 |
| jamieoliver.com | 1 |
| joshuaweissman.com | 1 |
| justonecookbook.com | 1 |
| kalofagas.ca | 1 |
| kawalingpinoy.com | 1 |
| labna.it | 1 |
| lacucinaimperfetta.com | 1 |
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
| pastagrammar.com | 1 |
| pbs.org | 1 |
| quechoisir.org | 1 |
| rainbowplantlife.com | 1 |
| recipetineats.com | 1 |
| redhousespice.com | 1 |
| ricetta.it | 1 |
| ricettasprint.it | 1 |
| ricette.donnamoderna.com | 1 |
| ricette.giallozafferano.it | 1 |
| ricettedalmondo.it | 1 |
| ricettedellanonna.net | 1 |
| salepepe.it | 1 |
| sbs.com.au | 1 |
| scattidigusto.it | 1 |
| senzalinea.it | 1 |
| smittenkitchen.com | 1 |
| soniaperonaci.it | 1 |
| splendidtable.org | 1 |
| sunglowkitchen.com | 1 |
| sunset.com | 1 |
| tarasmulticulturaltable.com | 1 |
| tavolartegusto.it | 1 |
| thedailymeal.com | 1 |
| thegreekfoodie.com | 1 |
| thekoreanvegan.com | 1 |
| themediterraneandish.com | 1 |
| thewoksoflife.com | 1 |
| tiktok.com | 1 |
| veganricha.com | 1 |
| vegolosi.it | 1 |
| vetricommunity.org | 1 |
| vincenzosplate.com | 1 |

</details>

## Distribuzioni

### Categoria

| Categoria | Ricette | % |
| --- | --- | --- |
| Fusion asiatiche | 11 | 10% |
| Mare | 11 | 10% |
| Verdure | 11 | 10% |
| Croccanti | 10 | 9% |
| Cremose | 9 | 8% |
| Carne e salumi | 8 | 7% |
| Pesti e salse verdi | 8 | 7% |
| Pomodoro | 8 | 7% |
| Salvacena | 8 | 7% |
| Speziate | 8 | 7% |
| Regionali rivisitate | 7 | 6% |
| Formaggi | 5 | 5% |
| Gourmet accessibili | 4 | 4% |

### Tempo totale

| Fascia | Ricette | % |
| --- | --- | --- |
| ≤ 10 min | 0 | 0% |
| 11–15 min | 4 | 4% |
| 16–20 min | 38 | 35% |
| 21–25 min | 28 | 26% |
| 26–30 min | 18 | 17% |
| 31–35 min | 16 | 15% |
| 36–45 min | 4 | 4% |
| > 45 min | 0 | 0% |

Minimo 14 min · mediana 24 min · massimo 45 min.

### Valutazioni (1–5)

| Stelle | Costo | Velocità | Complessità |
| --- | --- | --- | --- |
| ★ | 22 | 20 | 10 |
| ★★ | 68 | 46 | 57 |
| ★★★ | 18 | 38 | 36 |
| ★★★★ | 0 | 4 | 5 |
| ★★★★★ | 0 | 0 | 0 |

### Cucina, formato, diete

| Cucina | Ricette |
| --- | --- |
| italiana-regionale | 25 |
| italiana | 24 |
| internazionale | 16 |
| americana | 10 |
| fusion | 8 |
| giapponese | 4 |
| greca | 4 |
| cinese | 3 |
| coreana | 3 |
| francese | 2 |
| indiana | 2 |
| messicana | 2 |
| filippina | 1 |
| mediorientale | 1 |
| spagnola | 1 |
| thai | 1 |
| turca | 1 |

Formati di pasta distinti: **23**. Ricette vegetariane: **64**, vegane: **20**, piccanti: **47**.

## Duplicati

- Duplicati esatti (stesso URL canonico): **0**.
- Stessa fonte editoriale (stesso autore): **1** — il secondo candidato è escluso, perché ogni ricetta deve venire da una fonte diversa.
- Possibili duplicati semantici (ingredienti, titolo, tecniche, salsa): **1** — segnalati, non eliminati in automatico.

| Ricetta A | Ricetta B | Punteggio | Dettaglio |
| --- | --- | --- | --- |
| #020 Spaghetti alla eoliana con tonno, pomodorini, capperi e olive | #043 Mezze maniche al tonno, capperi e pomodorini | 0.64 | ingredienti 0.67 · titolo 0.38 · tecniche 0.83 |

### Candidati esclusi

| Candidato | Motivo |
| --- | --- |
| B3-09 | curatela: stesso piatto di B1-24 (spaghetti all'assassina); tenuta la versione con contenuto verificabile negli estratti |
| B4-18 | same-source con linguine-one-pan-con-pomodorini-cipolla-e-yleo (feelgoodfoodie) |

## Completezza

- Record incompleti (meno di 3 passaggi o ingredienti, campi mancanti): **0**.
- Ricette senza visual: **0**. Tutti i visual sono illustrazioni originali generate dal codice (`data/assets_manifest.json`).
- Asset senza licenza verificata: **0** (nessun asset di terzi).
- Ricette senza i tre abbinamenti (vino, birra, analcolico): **0**. Stili distinti usati: vino 102, birra 67, analcolico 83.
- Fonti non accessibili: **0**.
- Ricette con adattamenti editoriali dichiarati: **108**; con tempi o quantità stimati: **108**.

## Problemi culinari e correzioni

| Ricetta | Segnalazione |
| --- | --- |
| #024 Spaghetti all'assassina in padella di ferro | nessun passaggio esplicito di cottura della pasta |
| #040 Orecchiette in un'unica pentola con salsiccia, asparagi, limone e basilico | nessun passaggio esplicito di cottura della pasta |
| #068 Fettuccine vegane con alfredo leggera di cavolfiore | tag "vegana" dichiarato ma ingredienti animali presenti: tag rimosso |
| #073 Orzo greco cremoso con spinaci, feta, aneto e limone | nessun passaggio esplicito di cottura della pasta |

Correzioni automatiche applicate in build: **12** (allergeni aggiunti dagli ingredienti, nomi normalizzati).

### Note di revisione

- #034 Linguine con funghi crudi al limone, aglio e timo: L'URL punta alla pubblicazione su Food Network della ricetta di Nigella Lawson, non al sito personale.
- #038 Fettuccine croccanti e morbide con ceci, alloro e limone: L'URL è una ripubblicazione AP (Daily Herald) di una ricetta Milk Street.
- #024 Spaghetti all'assassina in padella di ferro: Ricetta one-pot (assassina): la pasta cuoce in padella, nessun passaggio di bollitura separato.
- #040 Orecchiette in un'unica pentola con salsiccia, asparagi, limone e basilico: Ricetta one-pot: nessun passaggio di bollitura separato.
- #073 Orzo greco cremoso con spinaci, feta, aneto e limone: Ricetta one-pot: nessun passaggio di bollitura separato.
- #059 Spaghetti al kimchi con pancetta, funghi e mozzarella: Il kimchi commerciale può contenere salsa di pesce o gamberetti: allergeni pesce e crostacei indicati per prudenza.
- #098 Rasta pasta vegana: penne ai tre peperoni, spezie jerk e latte di cocco: Gli ingredienti visti potrebbero venire dalla variante vegana pubblicata dallo stesso sito, non dalla pagina citata.
- #102 Insalata di fusilli integrali, cannellini e verdure al chimichurri: Evidenza minima: ingredienti visti senza quantità; dosi stimate.
- #104 Spaghetti somali con suugo suqaar: ragù lampo di manzo allo xawaash: La lista ingredienti potrebbe venire da una ripubblicazione della stessa ricetta di Hawa Hassan, non dalla pagina di The Splendid Table.
- #105 Fettuccine Alfredo come all'origine: solo burro e Parmigiano Reggiano: Pubblicata da ABC News; la fonte editoriale registrata è il ristorante Alfredo alla Scrofa, autore della ricetta.
- #106 Calamarata napoletana con calamari e pomodorini: Evidenza parziale: poche quantità viste, il resto stimato.
- #107 Harak osbao: pasta e lenticchie siriana con melassa di melograno, cipolle e pane croccanti: Evidenza minima: ingredienti visti senza quantità; dosi stimate.
- #108 Tagliatelle alla fondue di porri, panna ed erba cipollina: Visti nei risultati 4 dei 6 ingredienti; gli altri sono un completamento editoriale dichiarato.
- Per alcune fonti l'URL esatto è stato ricostruito o normalizzato dai risultati di ricerca (shortlink ?p= di un sito di chef, ID video ricavato da un mirror, slug di un blog dedotto dal titolo): esistenza confermata nei risultati, pagina non letta.
- Per alcuni blog (es. Misya, Cucina Botanica) il nome dell'autrice deriva da conoscenza generale del sito, non dalla pagina letta.
- La coppia 'pasta alla eoliana con tonno' / 'mezze maniche tonno e capperi' è stata tenuta: ingredienti vicini ma condimento (crudo vs cotto) e fonte diversi.
- Batch 5: l'URL di Connoisseurus Veg è nella forma ?p= (unico URL di pagina visto nei risultati); quello di Grantourismo è la forma percent-encoded dell'URL in cirillico.
- Formati fuori elenco mappati sul più vicino e dichiarati nell'adattamento: busiate → casarecce, campanelle → radiatori. Alcuni ingredienti esteri sostituiti con equivalenti reperibili in Italia (es. queso fresco → feta o primo sale).

<details><summary>Ricette con contenuto ricostruito dal solo titolo (19)</summary>

- #027 Spaghetti con topinambur, aglio e acciughe — Il Cavoletto di Bruxelles (cavolettodibruxelles.it)
- #028 Spaghetti alla poverella con uova fritte e pecorino — Blog di Renata Briano su GialloZafferano (blog.giallozafferano.it)
- #029 Spaghetti con peperoni cruschi, aglio e mollica fritta — Cuor di Ricetta (blog su GialloZafferano) (blog.giallozafferano.it)
- #039 Rigatoni all'harissa e mascarpone con basilico — delicious. magazine (UK) (deliciousmagazine.co.uk)
- #040 Orecchiette in un'unica pentola con salsiccia, asparagi, limone e basilico — Half Baked Harvest (halfbakedharvest.com)
- #041 Spaghetti con acciughe, aglio, limone e pangrattato croccante — The Daily Meal (thedailymeal.com)
- #044 Spaghetti alla checca con pomodoro crudo e mozzarella — Pasta Grammar (pastagrammar.com)
- #045 Pasta e patate alla napoletana con provola affumicata — YouTube - Chef Max Mariola (youtube.com)
- #046 Rigatoni alla zozzona con salsiccia, guanciale e tuorlo — YouTube - Giorgione Orto e Cucina (youtube.com)
- #050 Pasta cremosa ricotta e limone — Chef Billy Parisi (billyparisi.com)
- #051 Linguine one-pan con pomodorini, cipolla e basilico — Feelgoodfoodie (feelgoodfoodie.net)
- #052 Spaghetti piccanti al limone con pangrattato croccante — Giadzy (giadzy.com)
- #053 Pasta primavera con zucchine, piselli e pomodorini — PBS - American Masters (video) (pbs.org)
- #067 Fusilli vegani cremosi al limone e asparagi con crema di tofu — Vegan Richa (veganricha.com)
- #069 Espagueti verde, spaghetti messicani alla crema di peperoni verdi arrostiti — Muy Bueno (muybuenoblog.com)
- #079 Spaghetti alla malese con ragù al curry e foglie di curry — Huang Kitchen (huangkitchen.com)
- #080 Macarrones con chorizo alla spagnola — Tara's Multicultural Table (tarasmulticulturaltable.com)
- #081 Spaghetti wafu ai gamberi, pomodorini, sake e soia — Bite My Bun (bitemybun.com)
- #082 Orzo con feta croccante in padella, pomodorini ed erbe — Food by Maria (foodbymaria.com)

</details>

## File

- `data/recipes.json` catalogo validato · `data/sources.csv` una riga per fonte con evidenza del controllo · `data/assets_manifest.json` origine e licenza dei visual · `data/build-log.json` esclusioni, correzioni, duplicati.
- Rigenerare: `npm run catalog:build && npm run catalog:report`.
