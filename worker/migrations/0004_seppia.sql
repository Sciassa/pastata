-- compat: additive
-- PASTATA?! — M10: le ricette di Seppia.
--
-- 1. recipes.author: chi ha scritto la ricetta. 'editorial' è il ricettario (catalogo di base e ricette aggiunte dal
--    pannello), 'seppia' è una ricetta personale del destinatario del regalo. Lo decide solo il server: il sito mostra
--    il badge in base a questa colonna, non a ciò che c'è scritto dentro la ricetta.
-- 2. seppia_recipes: il quaderno privato di Seppia. Bozze, racconto originale («Racconta come la prepari»), ultima
--    riscrittura proposta. Non è mai servito da una rotta pubblica. La riga resta anche dopo l'eliminazione (senza
--    testi), così il numero non viene riusato e la ricetta di esempio eliminata non torna.
-- 3. ai_usage: quante riscritture sono state chieste ogni giorno e quanto hanno consumato. Solo numeri, nessun testo.
-- 4. catalog_rev: un contatore che cresce a ogni modifica delle ricette, da chiunque arrivi. Permette al sito di
--    chiedere «è cambiato qualcosa?» leggendo una riga sola invece di tutto il catalogo.
-- 5. La ricetta di esempio, inserita una volta sola (le migrazioni non si rieseguono).
--
-- Compatibile con la versione precedente del Worker: una colonna con valore predefinito e tabelle nuove.
-- Il limite di 215 ricette non esiste più: la tabella catalog_lists (0002) resta ma nessuno la usa.
ALTER TABLE recipes ADD COLUMN author TEXT NOT NULL DEFAULT 'editorial' CHECK (author IN ('editorial', 'seppia'));

CREATE TABLE seppia_recipes (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 80 AND id NOT GLOB '*[^a-z0-9-]*'),
  number INTEGER NOT NULL UNIQUE CHECK (number > 10000),
  example INTEGER NOT NULL DEFAULT 0 CHECK (example IN (0, 1)),
  rev INTEGER NOT NULL DEFAULT 1 CHECK (rev >= 1),
  draft TEXT CHECK (draft IS NULL OR (json_valid(draft) AND json_type(draft) = 'object' AND length(draft) < 65536)),
  original_text TEXT NOT NULL DEFAULT '' CHECK (length(original_text) <= 4000),
  rewrite TEXT CHECK (rewrite IS NULL OR (json_valid(rewrite) AND json_type(rewrite) = 'object' AND length(rewrite) < 32768)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK (deleted_at IS NULL OR (draft IS NULL AND rewrite IS NULL AND original_text = ''))
);

CREATE TABLE ai_usage (
  day TEXT PRIMARY KEY CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  requests INTEGER NOT NULL DEFAULT 0,
  succeeded INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  neurons REAL NOT NULL DEFAULT 0,
  last_at TEXT,
  busy_until TEXT
);

CREATE TABLE catalog_rev (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  rev INTEGER NOT NULL DEFAULT 0
);
INSERT INTO catalog_rev (id, rev) VALUES (1, 0);

CREATE TRIGGER recipes_rev_insert AFTER INSERT ON recipes
BEGIN UPDATE catalog_rev SET rev = rev + 1 WHERE id = 1; END;

CREATE TRIGGER recipes_rev_update AFTER UPDATE ON recipes
BEGIN UPDATE catalog_rev SET rev = rev + 1 WHERE id = 1; END;

CREATE TRIGGER recipes_rev_delete AFTER DELETE ON recipes
BEGIN UPDATE catalog_rev SET rev = rev + 1 WHERE id = 1; END;

INSERT OR IGNORE INTO recipes (id, status, origin, author, data, updated_at)
VALUES ('spaghetti-aglio-olio-e-peperoncino-esempio', 'active', 'custom', 'seppia',
'{"slug":"spaghetti-aglio-olio-e-peperoncino-esempio","number":10001,"title":"Spaghetti aglio, olio e peperoncino","description":"Una ricetta di esempio per iniziare il tuo ricettario: il classico di mezzanotte, pronto nel tempo di cottura della pasta.","category":"salvacena","tags":["classica","veloce","pochi ingredienti"],"diets":["vegetariana","vegana","senza-carne","senza-lattosio","piccante"],"cuisine":"italiana","pasta":{"shape":"spaghetti","alternatives":[]},"servings":2,"ingredients":[{"name":"spaghetti","qty":200,"unit":"g","group":"pasta","essential":true,"optional":false,"pantry":false},{"name":"aglio","qty":2,"unit":"spicchio","group":"condimento","essential":true,"optional":false,"pantry":false},{"name":"peperoncino fresco","qty":1,"unit":"pz","group":"condimento","essential":true,"optional":false,"pantry":false,"note":"oppure un pizzico di quello secco"},{"name":"olio extravergine d''oliva","qty":4,"unit":"cucchiaio","group":"dispensa","essential":true,"optional":false,"pantry":true},{"name":"prezzemolo","qty":1,"unit":"ciuffo","group":"guarnizione","essential":false,"optional":true,"pantry":false},{"name":"sale","qty":null,"unit":"qb","group":"dispensa","essential":true,"optional":false,"pantry":true}],"times":{"prep":5,"cook":12,"total":17},"ratings":{"cost":1,"speed":5,"complexity":1},"steps":[{"text":"Porta a bollore abbondante acqua e salala.","minutes":null,"timerMin":null,"technique":"salt-water"},{"text":"Cuoci gli spaghetti al dente, per il tempo indicato sulla confezione; prima di scolarli tieni da parte un mestolo d''acqua di cottura.","minutes":null,"timerMin":null,"technique":"boil"},{"text":"Intanto sbuccia l''aglio e taglialo a fettine sottili; affetta il peperoncino, togliendo i semi se lo vuoi meno piccante.","minutes":null,"timerMin":null,"technique":"chop"},{"text":"In una padella larga scalda l''olio a fuoco dolce con l''aglio e il peperoncino per 2-3 minuti, finché l''aglio è appena dorato: non deve scurirsi, altrimenti diventa amaro.","minutes":null,"timerMin":3,"technique":"saute"},{"text":"Scola gli spaghetti e saltali nella padella a fuoco medio per un minuto con un po'' d''acqua di cottura, finché il condimento li avvolge.","minutes":null,"timerMin":1,"technique":"toss"},{"text":"Servi subito, con il prezzemolo tritato se ti piace.","minutes":null,"timerMin":null,"technique":"plate"}],"substitutions":["Con una manciata di pangrattato tostato sopra, per il croccante.","Con un paio di acciughe sciolte nell’olio, se le hai."],"mistakes":[],"foodSafety":[],"allergens":["glutine"],"equipment":[],"pairing":{"wine":{"style":"Bianco secco e fresco","why":"Pulisce la bocca dall’olio e regge il piccante senza coprire l’aglio."},"beer":{"style":"Lager chiara","why":"Leggera e dissetante: spegne il peperoncino."}},"personal":{"by":"seppia","example":true,"notes":"Questa ricetta l’ha preparata Pietro come esempio. Puoi modificarla, farla tua oppure eliminarla: la sezione è tua.","manual":[]},"visual":{"kind":"illustration","sauce":"olio","hero":["garlic","chili","parsley"]},"editorial":{"adapted":"","estimated":false},"availability":{"level":"A","adaptedLevel":"A","special":[]},"status":"active"}',
'2026-12-19T00:00:00.000Z');

INSERT OR IGNORE INTO seppia_recipes (id, number, example, created_at, updated_at)
VALUES ('spaghetti-aglio-olio-e-peperoncino-esempio', 10001, 1, '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z');
