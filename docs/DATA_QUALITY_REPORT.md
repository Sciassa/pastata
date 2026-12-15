# Report qualità dati — catalogo PASTATA?!

Generato da `npm run catalog:report` il 2026-12-15 a partire da `data/recipes.json`, `data/build-log.json` e `data/curation.json`. Nessun numero è scritto a mano.

## Sintesi

| Voce | Valore | Obiettivo | Stato |
| --- | --- | --- | --- |
| Candidati raccolti (file grezzi) | 111 | 130–160 | **non raggiunto** |
| Ricette nel catalogo | 109 | ≥ 100 | raggiunto |
| Ricette valide (schema Zod) | 109 | tutte | raggiunto |
| URL originali distinti | 109 | ≥ 100 | raggiunto |
| Fonti editoriali indipendenti (autori/pubblicazioni) | 109 | ≥ 100 | raggiunto |
| …di cui con esistenza verificata (letta o indicizzata) | 109 | ≥ 100 | raggiunto |
| Domini/piattaforme distinti | 101 | ≥ 15 | raggiunto |
| Entro 25 minuti | 71 (65%) | ≥ 70% | **non raggiunto** |
| Entro 35 minuti | 105 (96%) | ≥ 90% | raggiunto |
| Oltre 45 minuti | 0 | 0 | raggiunto |

### Cosa significa "verificata"

L'ambiente di sviluppo non può aprire i siti di cucina (il proxy di rete li blocca); lo strumento di ricerca web invece funziona. Per questo:

- **fetched** (pagina letta direttamente): **0**.
- **search_indexed** (URL e contenuto visti nei risultati del motore di ricerca: titolo, autore, estratti con ingredienti e tempi): **109**.
- Le ricette con base **title** (19) hanno fonte esistente ma contenuto ricostruito editorialmente dal titolo e dalla tecnica nota: lo dichiara la pagina della ricetta, in rosso, nel blocco Fonte.

Nessuna fonte è contata come "letta" se non lo è stata. Le fonti in `not_accessible` non sono contate tra le verificate.

| Verifica | Ricette |
| --- | --- |
| search_indexed | 109 |

| Base del contenuto | Ricette |
| --- | --- |
| snippet | 90 |
| title | 19 |

## Piattaforme e domini

| Piattaforma | Ricette |
| --- | --- |
| website | 106 |
| youtube | 2 |
| tiktok | 1 |

<details><summary>101 domini</summary>

| Dominio | Ricette |
| --- | --- |
| blog.giallozafferano.it | 8 |
| youtube.com | 2 |
| abcnews.go.com | 1 |
| agrodolce.it | 1 |
| altacucina.co | 1 |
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
| Cremose | 10 | 9% |
| Croccanti | 10 | 9% |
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
| ≤ 20 min | 42 | 39% |
| 21–25 min | 29 | 27% |
| 26–30 min | 18 | 17% |
| 31–35 min | 16 | 15% |
| 36–40 min | 3 | 3% |
| 41–45 min | 1 | 1% |
| > 45 min | 0 | 0% |

Minimo 14 min · mediana 24 min · massimo 45 min.

### Valutazioni (1–5)

| Stelle | Costo | Velocità | Complessità |
| --- | --- | --- | --- |
| ★ | 26 | 1 | 10 |
| ★★ | 63 | 19 | 58 |
| ★★★ | 20 | 18 | 36 |
| ★★★★ | 0 | 29 | 5 |
| ★★★★★ | 0 | 42 | 0 |

### Cucina, formato, diete

| Cucina | Ricette |
| --- | --- |
| italiana | 25 |
| italiana-regionale | 25 |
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
- Ricette senza i tre abbinamenti (vino, birra, analcolico): **0**. Stili distinti usati: vino 103, birra 68, analcolico 84.
- Fonti non accessibili: **0**.
- Ricette con adattamenti editoriali dichiarati: **109**; con tempi o quantità stimati: **109**.

## Problemi culinari e correzioni

| Ricetta | Segnalazione |
| --- | --- |
| #001 Mezze maniche ricotta, limone ed erbe | tempo totale 20 min sotto il minimo realistico 22 (acqua 10 + pasta 11 + 1) |
| #001 Mezze maniche ricotta, limone ed erbe | ingrediente non citato nei passaggi: "maggiorana fresca" |
| #001 Mezze maniche ricotta, limone ed erbe | ingrediente non citato nei passaggi: "menta fresca" |
| #001 Mezze maniche ricotta, limone ed erbe | ingrediente non citato nei passaggi: "origano" |
| #004 Spaghettoni mollicati con colatura di alici e prezzemolo | tempo totale 21 min sotto il minimo realistico 23 (acqua 10 + pasta 12 + 1) |
| #011 Spaghetti burro, acciughe e scorza di limone | tempo totale 20 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #012 Spaghetti aglio e olio con pomodori secchi e pangrattato dorato | tempo totale 18 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #014 Fusilli integrali con hummus agli agrumi | tempo totale 18 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #014 Fusilli integrali con hummus agli agrumi | ingrediente non citato nei passaggi: "limone non trattato" |
| #014 Fusilli integrali con hummus agli agrumi | ingrediente non citato nei passaggi: "lime" |
| #015 Pasta e fagioli lampo con borlotti e rosmarino | ingrediente non citato nei passaggi: "ditalini" |
| #020 Spaghetti alla eoliana con tonno, pomodorini, capperi e olive | tempo totale 20 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #021 Spaghetti con piselli, pomodoro ed erbe | tempo totale 20 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #022 Pasta e cavolfiore risottata con pecorino | ingrediente non citato nei passaggi: "mezze maniche o pasta mista" |
| #024 Spaghetti all'assassina in padella di ferro | nessun passaggio esplicito di cottura della pasta |
| #025 Casarecce alla caprese con pomodori marinati e fiordilatte | tempo totale 20 min sotto il minimo realistico 22 (acqua 10 + pasta 11 + 1) |
| #026 Pasta alla Norma con melanzane fritte e ricotta salata | ingrediente non citato nei passaggi: "rigatoni" |
| #028 Spaghetti alla poverella con uova fritte e pecorino | tempo totale 18 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #029 Spaghetti con peperoni cruschi, aglio e mollica fritta | tempo totale 20 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #034 Linguine con funghi crudi al limone, aglio e timo | tempo totale 18 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #035 Conchiglie al tonno con pomodorini e capperi croccanti | tempo totale 18 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #039 Rigatoni all'harissa e mascarpone con basilico | tempo totale 20 min sotto il minimo realistico 22 (acqua 10 + pasta 11 + 1) |
| #040 Orecchiette in un'unica pentola con salsiccia, asparagi, limone e basilico | nessun passaggio esplicito di cottura della pasta |
| #041 Spaghetti con acciughe, aglio, limone e pangrattato croccante | tempo totale 18 min sotto il minimo realistico 20 (acqua 10 + pasta 9 + 1) |
| #042 Pasta lampo al pesto di pomodori secchi, mandorle e ricotta | tempo totale 18 min sotto il minimo realistico 22 (acqua 10 + pasta 11 + 1) |
| #043 Mezze maniche al tonno, capperi e pomodorini | tempo totale 22 min sotto il minimo realistico 23 (acqua 10 + pasta 12 + 1) |
| #044 Spaghetti alla checca con pomodoro crudo e mozzarella | tempo totale 20 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #046 Rigatoni alla zozzona con salsiccia, guanciale e tuorlo | ingrediente non citato nei passaggi: "passata o pelati" |
| #048 Spaghetti con gamberi, peperoncino e pomodorini | tempo totale 20 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #049 Pasta alla zuppa di cipolle con gruviera e porro croccante | ingrediente non citato nei passaggi: "mezze maniche" |
| #049 Pasta alla zuppa di cipolle con gruviera e porro croccante | ingrediente non citato nei passaggi: "groviera (Gruyère)" |
| #050 Pasta cremosa ricotta e limone | tempo totale 18 min sotto il minimo realistico 24 (acqua 10 + pasta 13 + 1) |
| #050 Pasta cremosa ricotta e limone | ingrediente non citato nei passaggi: "basilico o menta" |
| #052 Spaghetti piccanti al limone con pangrattato croccante | tempo totale 20 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #053 Pasta primavera con zucchine, piselli e pomodorini | tempo totale 22 min sotto il minimo realistico 23 (acqua 10 + pasta 12 + 1) |
| #053 Pasta primavera con zucchine, piselli e pomodorini | ingrediente non citato nei passaggi: "basilico o prezzemolo" |
| #057 Penne masala all'indiana con verdure | ingrediente non citato nei passaggi: "foglie di fieno greco secche (kasuri methi)" |
| #059 Spaghetti al kimchi con pancetta, funghi e mozzarella | ingrediente non citato nei passaggi: "champignon" |
| #064 Fettuccine all'aglio in stile vietnamita-californiano | tempo totale 18 min sotto il minimo realistico 20 (acqua 10 + pasta 9 + 1) |
| #066 Spaghetti Napolitan, la pasta al ketchup dei caffè giapponesi | tempo totale 20 min sotto il minimo realistico 22 (acqua 10 + pasta 11 + 1) |
| #066 Spaghetti Napolitan, la pasta al ketchup dei caffè giapponesi | ingrediente non citato nei passaggi: "champignon" |
| #067 Fusilli vegani cremosi al limone e asparagi con crema di tofu | ingrediente non citato nei passaggi: "prezzemolo o basilico" |
| #068 Fettuccine vegane con alfredo leggera di cavolfiore | tag "vegana" dichiarato ma ingredienti animali presenti: tag rimosso |
| #069 Espagueti verde, spaghetti messicani alla crema di peperoni verdi arrostiti | ingrediente non citato nei passaggi: "feta delicata o ricotta salata sbriciolata" |
| #070 Spaghetti mediterranei all'olio con carciofini, olive e feta | tempo totale 17 min sotto il minimo realistico 19 (acqua 10 + pasta 8 + 1) |
| B4-18 | tempo totale 18 min sotto il minimo realistico 20 (acqua 10 + pasta 9 + 1) |
| #072 Spaghetti greci al burro nocciola con formaggi secchi | tempo totale 15 min sotto il minimo realistico 20 (acqua 10 + pasta 9 + 1) |
| #073 Orzo greco cremoso con spinaci, feta, aneto e limone | nessun passaggio esplicito di cottura della pasta |
| #074 Spaghetti ai gamberi alla portoghese con burro, limone e prezzemolo | ingrediente non citato nei passaggi: "parmigiano grattugiato" |
| #075 Rigatoni cremosi al gochujang con burro e parmigiano | tempo totale 20 min sotto il minimo realistico 23 (acqua 10 + pasta 12 + 1) |
| #076 Spaghetti con bolognese vegana di lenticchie rosse e noci | ingrediente non citato nei passaggi: "gherigli di noce" |
| #076 Spaghetti con bolognese vegana di lenticchie rosse e noci | ingrediente non citato nei passaggi: "origano e timo secchi" |
| #083 Älplermagronen: pasta e patate svizzere con formaggio d'alpeggio e cipolle dorate | ingrediente non citato nei passaggi: "mezze maniche o maccheroni" |
| #084 Túrós csusza: pasta ungherese con formaggio fresco, panna acida e pancetta croccante | ingrediente non citato nei passaggi: "quark o ricotta vaccina ben asciutta" |
| #084 Túrós csusza: pasta ungherese con formaggio fresco, panna acida e pancetta croccante | ingrediente non citato nei passaggi: "aneto o erba cipollina" |
| #086 Tallarines verdes: spaghetti peruviani al pesto di spinaci, basilico e formaggio fresco | tempo totale 20 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #088 Spaghetti alla salsa di noci ligure | tempo totale 18 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #090 Espagueti rojo: spaghetti messicani al pomodoro, chipotle e panna | ingrediente non citato nei passaggi: "feta o primo sale" |
| #092 Campanelle al burro nocciola con zucca croccante, salvia e pinoli | ingrediente non citato nei passaggi: "campanelle (o radiatori)" |
| #096 Fusilli con sgombro in scatola, pomodorini schiacciati e olive taggiasche | tempo totale 18 min sotto il minimo realistico 22 (acqua 10 + pasta 11 + 1) |
| #097 Ditalini cacio e uova al burro e prezzemolo | tempo totale 18 min sotto il minimo realistico 21 (acqua 10 + pasta 10 + 1) |
| #100 Tagliatelle con piselli schiacciati, crème fraîche e prosciutto crudo strappato | tempo totale 16 min sotto il minimo realistico 18 (acqua 10 + pasta 7 + 1) |
| #103 Tagliatelle al limone di Anna Del Conte con burro, erbe e parmigiano | tempo totale 15 min sotto il minimo realistico 18 (acqua 10 + pasta 7 + 1) |

Correzioni automatiche applicate in build: **14** (allergeni aggiunti dagli ingredienti, nomi normalizzati).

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

## Milestone 04: prima e dopo

Baseline: catalogo al commit `edd0588` (108 ricette). Revisione senza i file di audit esterni (non ricevuti nella sessione): le correzioni sono patch per ricetta in `data/review-m4.json`, applicate dalla pipeline e tracciate nel log.

| Voce | Prima | Dopo |
| --- | --- | --- |
| Ricette attive | 108 | 109 |
| Ricette revisionate (patch M04) | — | 0 |
| Ricette aggiunte | — | 1 |
| Ricette accorpate in un'altra (id conservato come alias) | — | 0 |
| Ricette archiviate | — | 0 |
| Fonti editoriali indipendenti | 108 | 109 |
| Fonti lette direttamente | 0 | 0 |
| Fonti viste solo negli estratti di ricerca | 108 | 109 |
| …di cui ricostruite dal solo titolo | 19 | 19 |
| Fonti non verificabili | 0 | 0 |
| Entro 25 minuti | 70 (65%) | 71 (65%) |
| Entro 35 minuti | 104 (96%) | 105 (96%) |
| Tempo totale cambiato (ricette presenti prima e dopo) | — | 0 |
| Stelle del costo cambiate | — | 41 |
| Stelle della velocità cambiate (anche per la nuova scala) | — | 107 |
| Stelle della complessità cambiate | — | 0 |
| Con motivazione della complessità | 0 | 0 |

### Valutazioni prima e dopo

La velocità "prima" usa la scala precedente (10/15/20/30 minuti), "dopo" la scala M04 (20/25/30/40).

| Stelle | Costo prima | Costo dopo | Velocità prima | Velocità dopo | Complessità prima | Complessità dopo |
| --- | --- | --- | --- | --- | --- | --- |
| ★ | 22 | 26 | 20 | 1 | 10 | 10 |
| ★★ | 68 | 63 | 46 | 19 | 57 | 58 |
| ★★★ | 18 | 20 | 38 | 18 | 36 | 36 |
| ★★★★ | 0 | 0 | 4 | 29 | 5 | 5 |
| ★★★★★ | 0 | 0 | 0 | 42 | 0 | 0 |

### Reperibilità

| Livello | Ricetta come scritta | Con le alternative indicate |
| --- | --- | --- |
| A — Spesa semplice | 68 (62%) | 107 (98%) |
| B — Qualcosa di particolare | 29 (27%) | 2 (2%) |
| C — Pastata sperimentale | 12 (11%) | 0 (0%) |

Obiettivo: almeno l'85% realizzabile con una spesa normale o con una variante semplice documentata → 98% (raggiunto).
Ricette con almeno un ingrediente specialistico (livello C): **16**: #29, #54, #56, #57, #61, #62, #65, #69, #71, #75, #79, #81, #90, #98, #104, #107.

### Cucina (prima e dopo)

| Cucina | Prima | Dopo |
| --- | --- | --- |
| americana | 10 | 10 |
| cinese | 3 | 3 |
| coreana | 3 | 3 |
| filippina | 1 | 1 |
| francese | 2 | 2 |
| fusion | 8 | 8 |
| giapponese | 4 | 4 |
| greca | 4 | 4 |
| indiana | 2 | 2 |
| internazionale | 16 | 16 |
| italiana | 24 | 25 |
| italiana-regionale | 25 | 25 |
| mediorientale | 1 | 1 |
| messicana | 2 | 2 |
| spagnola | 1 | 1 |
| thai | 1 | 1 |
| turca | 1 | 1 |

### Prezzi del listino interno

Le stelle del costo sono calcolate da `scripts/lib/prices.ts` sulle quantità per due persone (non sulle confezioni intere); fasce 3/5/8/12 euro. Gli euro restano in `data/cost-report.json` e non entrano mai nell'app.

| Base del prezzo | Voci del listino |
| --- | --- |
| stima | 121 |
| fonte-indiretta | 1 |

Nessun prezzo è misurato a scaffale: i siti dei supermercati non erano raggiungibili dalla rete della sessione. Le stime sono dichiarate come tali.

### Accorpamenti

Nessuno.

## File

- `data/recipes.json` catalogo validato · `data/sources.csv` una riga per fonte con evidenza del controllo · `data/assets_manifest.json` origine e licenza dei visual · `data/build-log.json` esclusioni, correzioni, duplicati.
- Rigenerare: `npm run catalog:build && npm run catalog:report`.
