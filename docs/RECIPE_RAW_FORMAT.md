# Formato dei record grezzi (ricerca ricette)

Ogni batch di ricerca è un file `data/raw/batch-<N>.json` contenente un **array JSON** di record.
La pipeline `scripts/build-catalog.ts` valida, deduplica, numera e calcola i rating di velocità.

Regole editoriali (vincolanti):

- **Non copiare** testi, descrizioni, foto o video della fonte. Titolo italiano, descrizione e passaggi
  sono riscritti con parole proprie, in italiano, preservando la correttezza culinaria.
- Quantità **per 2 persone** (scalare se la fonte è per 4 ecc. e annotarlo in `adapted`).
- Pasta secca: indicativamente 160–200 g totali per 2 persone.
- Niente prezzi in euro, mai.
- Se un dato non è accessibile, non inventarlo come se fosse della fonte: segnalo in `source.missing_info`
  e, se viene completato con giudizio editoriale, scriverlo in `adapted`.
- Una fonte editoriale (creator/autore/pubblicazione) = **una sola ricetta**. Lo stesso creator su TikTok,
  Instagram, YouTube e sito personale è la stessa fonte (`author_key` identico).

```jsonc
{
  "candidate_id": "B1-07",                 // prefisso batch + progressivo
  "title_it": "Rigatoni alla crema di peperoni e crudo croccante",
  "title_original": "titolo come appare sulla fonte",
  "description_it": "1–2 frasi originali, concrete, niente marketing.",
  "source": {
    "url": "https://… URL canonico della ricetta (non la home)",
    "platform": "website | tiktok | instagram | youtube",
    "domain": "giallozafferano.it",
    "publication": "GialloZafferano",       // testata/sito/canale
    "author": "Nome autore o @handle",       // se ignoto: come la pubblicazione
    "author_key": "giallozafferano",         // chiave normalizzata della fonte editoriale indipendente
    "verification": "fetched | search_indexed | not_accessible",
    "verified_at": "2026-12-14",
    "evidence": "Cosa è stato effettivamente visto: es. 'pagina letta: lista ingredienti 6 voci, tempo 20 min, dosi 4 persone'",
    "missing_info": "es. 'tempi non indicati'"
  },
  "cuisine": "italiana | italiana-regionale | giapponese | coreana | cinese | thai | indiana | mediorientale | messicana | filippina | americana | francese | spagnola | greca | turca | nordafricana | fusion | internazionale",
  "region": "opzionale, es. 'Sicilia'",
  "category": "cremose | croccanti | pomodoro | formaggi | pesto-salse-verdi | carne-salumi | mare | verdure | fusion-asiatiche | speziate | salvacena | gourmet-accessibili | regionali-rivisitate",
  "tags": ["one-pot", "piccante", "vegetariana", "vegana", "fresca", "croccante", "veloce", "dispensa", "estiva", "invernale", "senza-lattosio"],
  "pasta_shape": "spaghetti | spaghettoni | linguine | bucatini | tagliatelle | pappardelle | fettuccine | mafaldine | rigatoni | mezze-maniche | penne | paccheri | calamarata | fusilli | casarecce | trofie | strozzapreti | orecchiette | farfalle | conchiglie | lumache | ditalini | orzo | gnocchetti-sardi | tortiglioni | ziti | lasagne | noodles | udon | ramen | radiatori | gemelli | cavatappi | maccheroni",
  "pasta_alternatives": ["mezze-maniche", "penne"],
  "servings": 2,
  "ingredients": [
    {
      "name": "rigatoni",
      "qty": 180,                             // numero o null per q.b.
      "unit": "g | kg | ml | l | pz | cucchiaio | cucchiaino | spicchio | pizzico | qb | foglia | rametto | fetta | ciuffo | manciata | bicchiere | scatola | vasetto | cm",
      "group": "pasta | condimento | dispensa | guarnizione",
      "essential": true,                      // senza questo la ricetta non è la stessa
      "optional": false,
      "pantry": false,                        // comunemente presente in casa (olio, sale, pepe, aglio…)
      "note": "opzionale, es. 'a temperatura ambiente'"
    }
  ],
  "prep_min": 5,
  "cook_min": 12,
  "total_min": 18,                          // tempo REALE complessivo, includendo l'ebollizione dell'acqua ma contando le attività simultanee una volta
  "cost_rating": 2,                         // 1–5, vedi docs/RECIPE_RATING_METHODOLOGY.md
  "complexity_rating": 2,                   // 1–5
  "steps": [
    {
      "text": "Passaggio riscritto con parole proprie, imperativo, concreto.",
      "minutes": 10,                        // durata indicativa o null
      "timer_min": 10,                      // se ha senso un timer (es. cottura pasta), altrimenti null
      "technique": "boil | salt-water | chop | grate | saute | fry | toast | simmer | blend | whisk | roast | drain | reserve-water | toss | emulsify | plate | rest | marinate | bake | mix | zest | crisp"
    }
  ],
  "substitutions": ["Pecorino → Parmigiano per un gusto più dolce"],
  "mistakes": ["Non aggiungere il formaggio a fuoco acceso: si raggruma"],
  "food_safety": ["solo se pertinente: uova crude, frutti di mare, ecc."],
  "allergens": ["glutine", "latte", "uova", "pesce", "crostacei", "molluschi", "frutta-a-guscio", "arachidi", "soia", "sedano", "senape", "sesamo", "solfiti", "lupini"],
  "equipment": ["pentola", "padella", "frullatore a immersione"],
  "pairing": {
    "wine": { "style": "Bianco secco sapido (es. Vermentino)", "why": "motivazione concreta: acidità, grassezza, sapidità…" },
    "beer": { "style": "Pilsner", "why": "…" },
    "soft": { "style": "Acqua frizzante con scorza di limone", "why": "…" }
  },
  "adapted": "Cosa è stato adattato o stimato: es. 'dosi scalate da 4 a 2; tempi totali stimati includendo l'ebollizione'",
  "visual": {
    "sauce": "rosso | arancio | crema | bianco | verde | giallo | nero | marrone | rosa | olio",
    "hero": ["tomato", "chili"]             // 1–4 chiavi dalla lista glifi qui sotto, le più riconoscibili
  }
}
```

## Glifi disponibili per `visual.hero`

`tomato, cherry-tomato, garlic, onion, chili, lemon, lime, orange, basil, parsley, herbs, cheese, egg,
cream, butter, cured-meat, sausage, chicken, beef, shrimp, mussel, clam, squid, anchovy, tuna, salmon,
mushroom, zucchini, eggplant, bell-pepper, pea, broccoli, greens, pumpkin, potato, olive, caper,
pistachio, walnut, nut, breadcrumb, black-pepper, saffron, legume, corn, sesame, soy, ginger, miso,
coconut, avocado, peanut, cauliflower, artichoke, leek, carrot, ricotta, sea-urchin, bottarga, honey, fennel`
