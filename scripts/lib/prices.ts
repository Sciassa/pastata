/**
 * Listino interno indicativo (M04) per calcolare le stelle del costo. Mai mostrato nell'interfaccia.
 *
 * ONESTÀ DEI DATI: le voci con basis 'misurato' riportano il prezzo pieno a scaffale (senza promozioni) letto il
 * 16/12/2026 nel catalogo online di ALDI Italia (aldi.it), con prodotto, URL e data; il prezzo al kg è ricalcolato
 * dal prezzo pieno e dal formato. ALDI è un discount: i suoi prezzi sono più bassi della fascia media.
 * Le altre voci restano STIME editoriali (basis: 'stima') di prezzi pieni da supermercato italiano, fascia media,
 * dicembre 2026: soprattutto frutta e verdura fresche, Parmigiano e spezie, che il catalogo online ALDI non
 * elenca. Carrefour (Cloudflare 403), Esselunga (non raggiungibile) e Conad (ricerca 403, prezzi a 0 senza punto
 * vendita) non erano leggibili; Bennet chiede nel robots.txt visite solo 04:00–08:45 UTC; Coop, Iperal, Pam e
 * CosìComodo caricano i prezzi solo nel browser. 'fonte-indiretta' = riscontro esterno non da scaffale.
 * Per sostituire una stima con un prezzo rilevato: aggiornare la voce con store, url, date, basis 'misurato'.
 */

export type PriceBasis = 'misurato' | 'fonte-indiretta' | 'stima';

export interface PriceEntry {
  key: string;
  match: RegExp;
  /** Prezzo al kg (o al litro: densità ~1). */
  perKg?: number;
  /** Prezzo al pezzo, per ciò che si compra a pezzi. */
  perPiece?: number;
  /** Peso medio di un pezzo in grammi (per convertire "pz" quando il prezzo è al kg). */
  pieceG?: number;
  /** Confezione tipica per il costo della prima spesa: grammi o pezzi. */
  pack: number;
  basis: PriceBasis;
  store?: string;
  url?: string;
  date?: string;
  note?: string;
}

const S = 'stima' as const;
const M = 'misurato' as const;
const DM = '2026-12-16';
const ALDI = 'ALDI Italia, catalogo online aldi.it';

// L'ordine conta: vince la prima voce che corrisponde al nome normalizzato (minuscolo).
export const PRICES: PriceEntry[] = [
  // --- voci a costo nullo o da riconoscere prima delle altre
  { key: 'crosta', match: /crosta di/, perKg: 0, pack: 1, basis: S, note: 'avanzo che si conserva' },
  { key: 'brodo', match: /brodo|dado/, perKg: 0.6, pack: 1000, basis: S, note: 'brodo da dado o granulare' },
  // --- pasta
  { key: 'pasta-uovo-fresca', match: /fresc\w* all'uovo|all'uovo fresc/, perKg: 6.5, pack: 250, basis: S },
  { key: 'pasta-uovo-secca', match: /all'uovo|tagliatelle|pappardelle/, perKg: 2.58, pack: 500, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/cucina-tagliatelle-all-uovo-000000000000180302', date: DM, note: "Cucina tagliatelle all'uovo 500 g a 1,29 € (prezzo pieno)" },
  { key: 'noodles', match: /noodles/, perKg: 7, pack: 250, basis: S },
  { key: 'pasta-speciale', match: /busiate|trofie|fusilli integrali|integral/, perKg: 3.4, pack: 500, basis: S },
  { key: 'pasta-secca', match: /^(spaghett|linguine|bucatini|penne|rigatoni|mezze maniche|fusilli|farfalle|conchiglie|ditali|orecchiette|paccheri|calamarata|casarecce|maccheroni|campanelle|orzo|fettuccine|pasta mista|ditalini|spaghettoni)/, perKg: 1.58, pack: 500, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/armando-spaghettone-000000000000612194', date: DM, note: "Armando Spaghettone 500 g a 0,79 €" },
  // --- latticini e formaggi
  { key: 'parmigiano', match: /parmigiano|grana/, perKg: 22, pack: 200, basis: S },
  { key: 'pecorino', match: /pecorino|fiore sardo|kefalotyri/, perKg: 18.5, pack: 100, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/regione-che-vai-pecorino-romano-dop-grattugiato-000000000000179413', date: DM, note: "Regione che vai Pecorino Romano DOP grattugiato 100 g a 1,85 € (prezzo pieno)" },
  { key: 'ricotta-salata', match: /ricotta salata|mizithra/, perKg: 15, pack: 250, basis: S },
  { key: 'ricotta', match: /ricotta|quark/, perKg: 4.83, pack: 300, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/bonla-formaggi-ricotta-000000000000199772', date: DM, note: "Bonlà ricotta 300 g a 1,45 €" },
  { key: 'robiola', match: /robiola|stracchino|crescenza/, perKg: 14, pack: 100, basis: S },
  { key: 'spalmabile', match: /spalmabile/, perKg: 10, pack: 150, basis: S },
  { key: 'mascarpone', match: /mascarpone/, perKg: 5.38, pack: 500, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/cucina-mascarpone-000000000000754739', date: DM, note: "Cucina mascarpone 500 g a 2,69 €" },
  { key: 'burrata', match: /burrata/, perKg: 18, pack: 125, basis: S },
  { key: 'mozzarella', match: /mozzarella|fiordilatte/, perKg: 10.63, pack: 300, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/galbani-mozzarella-santa-lucia-000000000000298944', date: DM, note: "Galbani Mozzarella Santa Lucia, 300 g sgocciolati a 3,19 € (prezzo pieno)" },
  { key: 'feta', match: /feta|primo sale/, perKg: 15.93, pack: 150, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/lyttos-feta-dop-senza-lattosio-000000000000730802', date: DM, note: "Lyttos Feta DOP senza lattosio 150 g a 2,39 €; primo sale Bonlà 200 g a 1,75 € (8,75 €/kg)" },
  { key: 'gorgonzola', match: /gorgonzola/, perKg: 13.59, pack: 220, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/galbani-gorgonzola-dop-000000000000630344', date: DM, note: "Galbani Gorgonzola DOP 220 g a 2,99 €" },
  { key: 'provola', match: /provola|scamorza/, perKg: 13, pack: 250, basis: S },
  { key: 'provolone', match: /provolone/, perKg: 16, pack: 200, basis: S },
  { key: 'formaggi-stagionati', match: /groviera|gruy|fontina|appenzeller|alpeggio|cheddar|emmental|manchego|semidura|formaggio grattugiato/, perKg: 7.23, pack: 400, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/milsani-emmental-bavarese-000000000000309682', date: DM, note: "Milsani Emmental bavarese 400 g a 2,89 € (prezzo pieno)" },
  { key: 'formaggio-vegetale', match: /formaggio vegetale/, perKg: 25, pack: 200, basis: S },
  { key: 'lievito-alimentare', match: /lievito alimentare/, perKg: 45, pack: 125, basis: S },
  { key: 'burro', match: /^burro(?! vegetale)/, perKg: 7.56, pack: 250, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/bonla-burro-000000000000435060', date: DM, note: "Bonlà burro 250 g a 1,89 € (prezzo pieno; in promozione 1,79 €)" },
  { key: 'burro-vegetale', match: /burro vegetale/, perKg: 9, pack: 250, basis: S },
  { key: 'panna-acida', match: /panna acida|crème fra|creme fra/, perKg: 10, pack: 200, basis: S },
  { key: 'panna', match: /panna/, perKg: 6.64, pack: 375, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/parmalat-panna-chef-leggera-000000000000625198', date: DM, note: "Parmalat Panna Chef leggera 375 ml a 2,49 €" },
  { key: 'yogurt', match: /yogurt/, perKg: 5, pack: 170, basis: S },
  { key: 'latte-evaporato', match: /latte evaporato/, perKg: 5, pack: 410, basis: S },
  { key: 'latte-cocco', match: /latte di cocco|crema di cocco/, perKg: 5.5, pack: 400, basis: S },
  { key: 'bevanda-soia', match: /bevanda di soia/, perKg: 1.8, pack: 1000, basis: S },
  { key: 'latte', match: /^latte/, perKg: 0.79, pack: 1000, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/milsani-latte-scremato-uht-000000000000307260', date: DM, note: "Milsani latte scremato UHT 1 l a 0,79 €; l'intero costa 0,89 € (formato non indicato)" },
  { key: 'uova', match: /^uov|tuorl/, perPiece: 0.315, pieceG: 55, pack: 6, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/i-colori-del-sapore-uova-da-allevamento-da-terra-000000000000481497', date: DM, note: "I colori del sapore, allevamento a terra, 6 uova a 1,89 €" },
  { key: 'tofu', match: /tofu/, perKg: 10, pack: 250, basis: S },
  // --- salumi e carne
  { key: 'speck', match: /speck/, perKg: 21.0, pack: 90, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/regione-che-vai-speck-alto-adige-igp-000000000000298751', date: DM, note: "Regione che vai Speck Alto Adige IGP 90 g a 1,89 €" },
  { key: 'crudo', match: /prosciutto crudo/, perKg: 18.33, pack: 150, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/il-tagliere-del-re-prosciutto-crudo-000000000000715555', date: DM, note: "Il Tagliere del Re prosciutto crudo 150 g a 2,75 €" },
  { key: 'guanciale', match: /guanciale/, perKg: 22, pack: 150, basis: S },
  { key: 'pancetta', match: /pancetta|bacon/, perKg: 9.95, pack: 200, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/il-tagliere-del-re-pancetta-affumicata-a-cubetti-000000000298716001', date: DM, note: "Il Tagliere del Re pancetta affumicata a cubetti 200 g a 1,99 € (prezzo pieno)" },
  { key: 'nduja', match: /nduja/, perKg: 30, pack: 180, basis: S },
  { key: 'chorizo', match: /chorizo|salame/, perKg: 25, pack: 150, basis: S },
  { key: 'mortadella', match: /mortadella/, perKg: 18, pack: 150, basis: S },
  { key: 'salsiccia', match: /salsiccia/, perKg: 7.56, pack: 250, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/il-podere-pasta-di-salsiccia-000000000000300493', date: DM, note: "Il Podere pasta di salsiccia 250 g a 1,89 €" },
  { key: 'wurstel', match: /würstel|wurstel/, perKg: 8, pack: 250, basis: S },
  { key: 'macinato-manzo', match: /manzo/, perKg: 13, pack: 400, basis: S },
  { key: 'macinato-maiale', match: /maiale|carne macinata/, perKg: 9.5, pack: 400, basis: S },
  { key: 'pollo', match: /^(petto di |cosce di )?pollo\b/, perKg: 8.13, pack: 600, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/il-podere-petto-di-pollo-intero-000000000000298681', date: DM, note: "Il Podere petto di pollo intero 600 g a 4,88 € (prezzo pieno)" },
  // --- pesce
  { key: 'gamberi', match: /gamber/, perKg: 13.96, pieceG: 15, pack: 250, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/golden-seafood-gamberi-sgusciati-al-naturale-000000000201744001', date: DM, note: "Golden Seafood gamberi sgusciati al naturale, surgelati, 250 g a 3,49 € (prezzo pieno)" },
  { key: 'calamari', match: /calamar|totan/, perKg: 15, pack: 400, basis: S, note: 'puliti, anche surgelati' },
  { key: 'cozze', match: /cozze/, perKg: 4.5, pack: 1000, basis: S },
  { key: 'vongole', match: /vongole/, perKg: 14, pack: 500, basis: S },
  { key: 'sarde', match: /sarde|alici fresche/, perKg: 9, pack: 500, basis: S },
  { key: 'acciughe', match: /acciug|alici sott/, perKg: 29.9, pieceG: 4, pack: 100, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/gourmet-finest-cuisine-filetti-di-alici-000000000000300774', date: DM, note: "Gourmet Finest Cuisine filetti di alici 100 g a 2,99 €; il peso sgocciolato non è indicato" },
  { key: 'colatura', match: /colatura/, perKg: 110, pack: 100, basis: S },
  { key: 'tonno', match: /tonno/, perKg: 21.36, pack: 140, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/almare-seafood-filetti-di-tonno-al-naturale-000000000000577264', date: DM, note: "Almare Seafood filetti di tonno al naturale, 140 g sgocciolati a 2,99 €: prezzo sul peso sgocciolato" },
  { key: 'sgombro', match: /sgombro/, perKg: 14, pack: 125, basis: S },
  { key: 'salmone', match: /salmone/, perKg: 26, pack: 250, basis: S },
  { key: 'bottarga', match: /bottarga/, perKg: 160, pack: 40, basis: S },
  // --- pomodoro
  { key: 'pomodori-secchi', match: /pomodori secchi/, perKg: 18, pieceG: 8, pack: 180, basis: S },
  { key: 'concentrato', match: /concentrato/, perKg: 7, pack: 130, basis: S },
  { key: 'passata', match: /passata|pelati|polpa|frantumati/, perKg: 1.43, pack: 690, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/cucina-cucina-passata-rustica-classica-000000000606351003', date: DM, note: "Cucina passata rustica 690 g a 0,99 €; polpa 400 g 0,45 €, pelati 400 g 0,49 €" },
  { key: 'pomodorini', match: /pomodorin/, perKg: 4.5, pieceG: 15, pack: 500, basis: S },
  { key: 'pomodori', match: /pomodor/, perKg: 3, pieceG: 150, pack: 500, basis: S },
  // --- verdure (prezzi medi annuali; d'inverno le estive costano di più)
  { key: 'peperoni-cruschi', match: /cruschi/, perKg: 90, pieceG: 6, pack: 50, basis: S },
  { key: 'peperoni', match: /peperon(?!cino)|friggitell|poblano/, perKg: 3.8, pieceG: 200, pack: 500, basis: S },
  { key: 'asparagi', match: /asparag/, perKg: 8, pack: 500, basis: S },
  { key: 'carciofini', match: /carciofini/, perKg: 18, pack: 280, basis: S },
  { key: 'carciofi', match: /carciof/, perPiece: 1.1, pack: 3, basis: S },
  { key: 'funghi-misti', match: /funghi misti|shiitake|pleurotus/, perKg: 10, pack: 300, basis: S },
  { key: 'funghi', match: /funghi|champignon/, perKg: 5.5, pack: 400, basis: S },
  { key: 'friarielli', match: /friarielli|cime di rapa|broccolett/, perKg: 4, pack: 500, basis: S },
  { key: 'spinaci-surgelati', match: /spinaci surgelati/, perKg: 3.2, pack: 450, basis: S },
  { key: 'foglie', match: /spinac|rucola|pak choi|erbe e foglie/, perKg: 9, pack: 125, basis: S },
  { key: 'piselli', match: /piselli/, perKg: 2.42, pack: 450, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/i-colori-del-sapore-piselli-finissimi-000000000000559859', date: DM, note: "I colori del sapore piselli finissimi surgelati 450 g a 1,09 €" },
  { key: 'verdure-miste', match: /verdure miste/, perKg: 3, pack: 600, basis: S },
  { key: 'erbe-fresche', match: /^(erbe fresche|erbe e foglie|basilico|prezzemolo|coriandolo|aneto|menta fresca|maggiorana fresca|finocchietto|salvia|timo fresco|rosmarino|foglie di curry)/, perKg: 30, pack: 30, basis: S, note: 'mazzetto o vasetto' },
  { key: 'patate', match: /patat/, perKg: 1.5, pieceG: 180, pack: 1500, basis: S },
  { key: 'cipolle', match: /cipoll(?!otto|ina)/, perKg: 1.6, pieceG: 150, pack: 1000, basis: S },
  { key: 'cipollotto', match: /^(cipollott|erba cipollina)/, perPiece: 0.25, pieceG: 25, pack: 6, basis: S },
  { key: 'scalogno', match: /scalogn/, perKg: 6, pieceG: 30, pack: 250, basis: S },
  { key: 'porro', match: /porr/, perKg: 3, pieceG: 200, pack: 2, basis: S },
  { key: 'zucchine', match: /zucchin/, perKg: 2.8, pieceG: 200, pack: 500, basis: S },
  { key: 'melanzane', match: /melanzan/, perKg: 2.8, pieceG: 300, pack: 1, basis: S },
  { key: 'zucca', match: /zucca/, perKg: 2.2, pack: 1000, basis: S },
  { key: 'cavolfiore', match: /cavolfior|broccol|cavolo|cavoletti|verza/, perKg: 2.6, pack: 1000, basis: S },
  { key: 'carote-sedano', match: /carot|sedano|finocchio\b/, perKg: 1.8, pieceG: 100, pack: 500, basis: S },
  { key: 'topinambur', match: /topinambur/, perKg: 5, pack: 500, basis: S },
  { key: 'kimchi', match: /kimchi/, perKg: 22, pack: 300, basis: S },
  // --- legumi
  { key: 'legumi', match: /ceci|borlotti|cannellini|fagioli|lenticchie/, perKg: 3.31, pack: 390, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/king-s-crown-ceci-in-confezione-multipack-000000000739582001', date: DM, note: "King's Crown ceci multipack, 390 g sgocciolati a 1,29 €: prezzo sul peso sgocciolato" },
  { key: 'hummus', match: /hummus/, perKg: 13, pack: 200, basis: S },
  // --- frutta, agrumi, erbe
  { key: 'limone', match: /limon/, perPiece: 0.45, pieceG: 120, pack: 3, basis: S },
  { key: 'lime', match: /\blime\b/, perPiece: 0.5, pieceG: 60, pack: 3, basis: S },
  { key: 'arancia', match: /aranc|pompelm/, perPiece: 0.5, pieceG: 200, pack: 4, basis: S },
  { key: 'pera-mela', match: /pera|mela|banana|melograno/, perPiece: 0.5, pieceG: 180, pack: 4, basis: S },
  { key: 'zenzero', match: /zenzero/, perKg: 8, pack: 100, basis: S },
  { key: 'aglio', match: /aglio(?! in polvere)/, perKg: 9, pack: 3, basis: S },
  { key: 'peperoncino-fresco', match: /peperoncino (fresco|rosso)/, perKg: 15, pieceG: 10, pack: 3, basis: S },
  // --- frutta secca, pane
  { key: 'pinoli', match: /pinoli/, perKg: 65, pack: 50, basis: S },
  { key: 'pistacchi', match: /pistacch/, perKg: 38, pack: 100, basis: S },
  { key: 'frutta-secca', match: /noci|noce(?! moscata)|mandorl|anacard|arachid/, perKg: 13.25, pack: 200, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/happy-harvest-noci-sgusciate-000000000000153249', date: DM, note: "Happy Harvest noci sgusciate 200 g a 2,65 €; mandorle pelate 13,50 €/kg" },
  { key: 'panko', match: /panko/, perKg: 14, pack: 150, basis: S },
  { key: 'pane', match: /pangrattato|mollica|pane/, perKg: 3.5, pack: 400, basis: S },
  { key: 'uvetta', match: /uvetta/, perKg: 9, pack: 200, basis: S },
  // --- condimenti in vasetto, salse
  { key: 'olive', match: /^olive/, perKg: 7.44, pieceG: 4, pack: 160, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/king-s-crown-olive-spagnole-nere-denocciolate-000000000201264002', date: DM, note: "King's Crown olive nere denocciolate, 160 g sgocciolati a 1,19 € (prezzo pieno)" },
  { key: 'capperi', match: /capper/, perKg: 22, pack: 100, basis: S },
  { key: 'pesto-salse-etniche', pieceG: 15, match: /gochujang|miso|doenjang|harissa|tahina|pasta di sesamo|pasta di curry|chipotle|melassa/, perKg: 22, pack: 200, basis: S },
  { key: 'salse-asiatiche', match: /salsa d'ostrica|salsa di pesce|fish sauce|olio di peperoncino|crema di peperoncino/, perKg: 15, pack: 200, basis: S },
  { key: 'soia', match: /soia/, perKg: 9, pack: 150, basis: S },
  { key: 'mirin-sake-vini', match: /mirin|sake|shaoxing/, perKg: 15, pack: 300, basis: S },
  { key: 'vodka', match: /vodka/, perKg: 15, pack: 500, basis: S },
  { key: 'vino', match: /vino/, perKg: 2.52, pack: 750, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/no-brand-bianco-di-custoza-doc-000000000000574486', date: DM, note: "Bianco di Custoza DOC 750 ml a 1,89 €; bottiglia da cucina, il resto si beve" },
  { key: 'aceto', match: /aceto/, perKg: 4, pack: 500, basis: S },
  { key: 'ketchup', match: /ketchup|tabasco/, perKg: 5, pack: 300, basis: S },
  { key: 'miele-sciroppi', match: /miele|sciroppo|composta/, perKg: 10, pack: 250, basis: S },
  { key: 'olio-sesamo', match: /olio di sesamo/, perKg: 22, pack: 250, basis: S },
  { key: 'olio-evo', match: /extravergine|olio d'oliva|^olio$/, perKg: 6.65, pack: 750, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/desantis-olio-extravergine-di-oliva-000000000000600490', date: DM, note: "Desantis olio extravergine di oliva 750 ml a 4,99 €" },
  { key: 'olio-semi', match: /olio/, perKg: 1.75, pack: 2000, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/sagra-olio-di-semi-di-girasole-000000000000518806', date: DM, note: "Sagra olio di semi di girasole 2 l a 3,49 €" },
  { key: 'zafferano', match: /zafferano/, perPiece: 1.3, pack: 3, basis: S, note: 'bustina' },
  { key: 'spezie', pieceG: 1, match: /paprika|curry|cumino|garam|masala|xawaash|jerk|pepe|noce moscata|origano|erbe secche|alloro|cannella|sichuan|gochugaru|pul biber|peperoncino|fieno greco|timo|menta secca|aglio in polvere/, perKg: 45, pack: 40, basis: S },
  { key: 'farina-zucchero', match: /farina|zucchero/, perKg: 0.95, pack: 1000, basis: M, store: ALDI,
    url: 'https://www.aldi.it/prodotto/happy-harvest-zucchero-000000000000299330', date: DM, note: "Happy Harvest zucchero 1 kg a 0,95 €; farina 00 a 0,49 € (formato non indicato)" },
  { key: 'sale-acqua', match: /^sale|acqua/, perKg: 0, pack: 1, basis: S },
  { key: 'alga-nori', match: /nori/, perKg: 120, pack: 25, basis: S },
  { key: 'semi-sesamo', match: /sesamo/, perKg: 14, pack: 150, basis: S },
];

/** Grammi per unità di misura del catalogo (liquidi a densità ~1). */
export const UNIT_GRAMS: Record<string, number> = {
  g: 1,
  kg: 1000,
  ml: 1,
  l: 1000,
  cucchiaio: 13,
  cucchiaino: 4,
  spicchio: 5,
  pizzico: 0.4,
  foglia: 0.5,
  rametto: 2,
  fetta: 30,
  ciuffo: 10,
  manciata: 25,
  bicchiere: 150,
  scatola: 240,
  vasetto: 150,
  cm: 5,
  qb: 0,
};

/** Fasce del costo per due persone (euro), proposte nel brief M04 e confermate dalla calibrazione. */
export const COST_BANDS = [3, 5, 8, 12] as const;

export function costStars(eur: number): 1 | 2 | 3 | 4 | 5 {
  if (eur <= COST_BANDS[0]) return 1;
  if (eur <= COST_BANDS[1]) return 2;
  if (eur <= COST_BANDS[2]) return 3;
  if (eur <= COST_BANDS[3]) return 4;
  return 5;
}

export interface CostLine {
  name: string;
  key: string | null;
  grams: number;
  eur: number;
  basis: PriceBasis | null;
}

export function priceFor(name: string): PriceEntry | undefined {
  const n = name.toLowerCase().trim();
  return PRICES.find((p) => p.match.test(n));
}

/** Costo degli ingredienti effettivamente usati (non delle confezioni). "q.b." conta zero. */
export function ingredientCost(ing: { name: string; qty: number | null; unit: string }): CostLine {
  const p = priceFor(ing.name);
  if (!p || ing.qty == null || ing.unit === 'qb') return { name: ing.name, key: p?.key ?? null, grams: 0, eur: 0, basis: p?.basis ?? null };
  if (ing.unit === 'pz' && p.perPiece != null) {
    return { name: ing.name, key: p.key, grams: ing.qty * (p.pieceG ?? 0), eur: ing.qty * p.perPiece, basis: p.basis };
  }
  const grams =
    ing.unit === 'pz' ? ing.qty * (p.pieceG ?? 100) : ing.unit === 'scatola' && p.pack > 50 ? ing.qty * p.pack : ing.qty * (UNIT_GRAMS[ing.unit] ?? 0);
  const perKg = p.perKg ?? (p.perPiece != null && p.pieceG ? (p.perPiece / p.pieceG) * 1000 : 0);
  return { name: ing.name, key: p.key, grams, eur: (grams / 1000) * perKg, basis: p.basis };
}

/** Costo della prima spesa: confezioni intere degli ingredienti non di dispensa. */
export function firstShoppingCost(ings: Array<{ name: string; pantry: boolean; optional: boolean }>): number {
  let eur = 0;
  for (const i of ings) {
    if (i.pantry || i.optional) continue;
    const p = priceFor(i.name);
    if (!p) continue;
    eur += p.perPiece != null && !p.perKg ? p.perPiece * p.pack : ((p.perKg ?? 0) * p.pack) / 1000;
  }
  return eur;
}
