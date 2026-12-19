import type { ModelOutput, RewriteInput } from './types';

/** Versione delle regole di stile e degli esempi: cambia quando cambiano, così si sa con quali è nata una riscrittura. */
export const STYLE_VERSION = '2026-12-19.1';

/**
 * Lo stile dei passaggi di PASTATA?!, ricavato dalle misure sul catalogo (213 ricette, 1307 passaggi)
 * e scritto come istruzioni per il modello.
 */
export const STYLE_RULES = `STILE DEI PASSAGGI
- Imperativo, seconda persona singolare («Taglia», «Scola»): mai infinito, «noi», «voi».
- Un passaggio per fase: una frase, al massimo due.
- Aperture ammesse: «Intanto», «Nel frattempo», «Quando l'acqua bolle», «Mentre la pasta cuoce», «In una padella…».
- Punto di cottura con «finché», se il racconto lo dice.
- Tempi in cifre («5 minuti», ma «un minuto»), intervalli «2-3 minuti», mai «min». Temperature: «180 °C».
- Fuoco: «a fuoco medio», «a fuoco dolce», «togli dal fuoco», «a fuoco spento».
- Nessuna dose nei passaggi (grammi, ml, cucchiai, numero di uova o spicchi): le dosi stanno negli ingredienti e cambiano con le persone. Scrivi «metà del…», «il resto», «un terzo» o solo l'articolo («le uova», «lo spicchio d'aglio»).
- Punto finale; «;» tra azioni della stessa fase; apostrofo dritto; «po'», «finché»; ingredienti in minuscolo.
- Niente «!», virgolette, «q.b.», aggettivi da pubblicità, commenti, saluti.`;

/**
 * Due esempi per il modello. Il "dopo" sono passaggi veri del catalogo, copiati come sono.
 * Il "prima" è un racconto informale scritto apposta con le stesse informazioni, né più né meno:
 * può dire le dosi (nei passaggi non ci vanno), e dice un tempo solo dove il passaggio lo dice.
 * `minutes` e `timerMin` ci sono solo dove il racconto dà quella durata; `technique` solo dove il primo verbo
 * non lascia dubbi (cuoci… al dente → boil, scola e condisci → toss, servi → plate).
 * Il primo è il più ricco (tempo esplicito, lavorazioni in parallelo, salsa frullata): è quello che resta
 * quando si manda un solo esempio per risparmiare.
 */
export const FEW_SHOT: readonly { input: RewriteInput; output: ModelOutput }[] = [
  {
    // Lavorazioni in parallelo e salsa frullata (catalogo: tallarines-verdes-spaghetti-peruviani-al-pesto-qmmq).
    input: {
      title: 'Tallarines verdes',
      pastaShape: 'spaghetti',
      servings: 4,
      ingredients: [
        { name: 'spaghetti', qty: 400, unit: 'g' },
        { name: "olio extravergine d'oliva", qty: 60, unit: 'ml' },
        { name: 'cipolla', qty: 1, unit: 'pz' },
        { name: 'aglio', qty: 2, unit: 'spicchio' },
        { name: 'spinaci novelli', qty: 200, unit: 'g' },
        { name: 'basilico fresco', qty: 72, unit: 'g' },
        { name: 'latte evaporato non zuccherato', qty: 125, unit: 'ml' },
        { name: 'gherigli di noci tostati', qty: 25, unit: 'g' },
        { name: 'queso fresco (o feta)', qty: 150, unit: 'g' },
        { name: 'sale e pepe', qty: null, unit: 'qb' },
      ],
      times: { prep: 10, cook: 15, total: 25 },
      text:
        "metto sul fuoco tanta acqua salata. scaldo l'olio in un tegame a fuoco medio e ci cuocio cipolla e aglio x circa 6 minuti mescolando, finche sono morbidi, poi lascio raffreddare. intanto cuocio gli spaghetti al dente. nel frullatore metto il soffritto freddo con spinaci basilico latte evaporato noci e il queso fresco sbriciolato e frullo finche viene una purea densa, regolo di sale e pepe. scolo la pasta e tengo da parte un mestolino d'acqua di cottura, rimetto gli spaghetti nella pentola con l'acqua che ho tenuto e il pesto e mescolo finche sono ben conditi, servo subito",
    },
    output: {
      steps: [
        {
          text: "Metti sul fuoco abbondante acqua salata. Scalda l'olio in un tegame a fuoco medio e cuoci cipolla e aglio per circa 6 minuti, mescolando, finché sono morbidi; lascia raffreddare.",
          minutes: 6,
          timerMin: 6,
          technique: null,
        },
        { text: 'Intanto cuoci gli spaghetti al dente.', minutes: null, timerMin: null, technique: 'boil' },
        {
          text: 'Nel frullatore metti il soffritto freddo con spinaci, basilico, latte evaporato, noci e queso fresco sbriciolato e frulla fino a una purea densa; regola di sale e pepe.',
          minutes: null,
          timerMin: null,
          technique: null,
        },
        {
          text: "Scola la pasta tenendo da parte un mestolino d'acqua di cottura; rimetti gli spaghetti nella pentola con l'acqua tenuta da parte e il pesto e mescola finché sono ben conditi. Servi subito.",
          minutes: null,
          timerMin: null,
          technique: 'toss',
        },
      ],
      warnings: [],
      missingInformation: [],
    },
  },
  {
    // Sugo semplice e veloce (catalogo: ditalini-cacio-e-uova-al-burro-e-prezzemolo-c0r0).
    input: {
      title: 'Ditalini cacio e uova al burro e prezzemolo',
      pastaShape: 'ditalini',
      servings: 4,
      ingredients: [
        { name: 'ditali rigati', qty: 350, unit: 'g' },
        { name: 'uova', qty: 4, unit: 'pz' },
        { name: 'pecorino grattugiato', qty: 50, unit: 'g' },
        { name: 'parmigiano grattugiato', qty: 50, unit: 'g' },
        { name: 'aglio', qty: 1, unit: 'spicchio' },
        { name: 'burro', qty: null, unit: 'qb' },
        { name: 'prezzemolo tritato', qty: null, unit: 'qb' },
        { name: 'sale', qty: null, unit: 'qb' },
        { name: 'pepe nero', qty: null, unit: 'qb' },
      ],
      times: { prep: 4, cook: 18, total: 22 },
      text:
        "metto su tanta acqua salata e quando bolle ci cuocio i ditali al dente. intanto in una ciotola sbatto le 4 uova con un pizzico di sale poi ci metto dentro pecorino parmigiano e un po di prezemolo tritato. in una padella bella ampia sciolgo una noce di burro e ci faccio dorare lo spicchio d'aglio sbucciato. scolo la pasta al dente ma mi tengo da parte un po di acqua di cottura, la verso nella padella con un mestolo di quell'acqua e il composto di uova e manteco a fiamma bassa finche le uova si rapprendono un pochino intorno alla pasta senza seccarsi. servo subito con altro prezzemolo e pepe macinato al momento",
    },
    output: {
      steps: [
        { text: 'Porta a bollore abbondante acqua salata e cuoci i ditali al dente.', minutes: null, timerMin: null, technique: 'boil' },
        {
          text: "Intanto in una ciotola sbatti le uova con un pizzico di sale, poi incorpora pecorino, parmigiano e un po' di prezzemolo tritato.",
          minutes: null,
          timerMin: null,
          technique: null,
        },
        { text: "In una padella ampia sciogli una noce di burro e lascia dorare lo spicchio d'aglio sbucciato.", minutes: null, timerMin: null, technique: null },
        {
          text: "Scola la pasta al dente tenendo da parte un po' di acqua di cottura; versala nella padella con un mestolo d'acqua di cottura e il composto di uova e manteca a fiamma bassa, finché le uova si rapprendono leggermente intorno alla pasta senza seccarsi.",
          minutes: null,
          timerMin: null,
          technique: 'toss',
        },
        { text: 'Servi subito con altro prezzemolo e pepe macinato al momento.', minutes: null, timerMin: null, technique: 'plate' },
      ],
      warnings: [],
      missingInformation: [],
    },
  },
];
