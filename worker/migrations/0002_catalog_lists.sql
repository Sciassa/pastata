-- compat: additive
-- PASTATA?! — M09.1: il tetto di 215 ricette attive vale anche MENTRE si pubblica una versione nuova.
--
-- Ogni versione del sito porta con sé l'elenco delle ricette statiche attive (worker/static-catalog.json).
-- Il Worker conosce solo il proprio elenco: da solo non può sapere che sta per arrivare una versione con più
-- ricette statiche. Questa tabella è il punto d'incontro, dentro lo stesso database che conta le ricette:
--
--   enforced = 1  elenco «in vigore»: è online, oppure è prenotato da una pubblicazione in corso.
--                 Ogni salvataggio dal pannello deve restare entro il tetto rispetto a TUTTI gli elenchi in vigore.
--   enforced = 0  storia: elenchi di versioni precedenti, servono per tornare indietro in sicurezza.
--
-- La pubblicazione (scripts/ops/deploy.ts) prenota il nuovo elenco con una sola istruzione condizionale: se con quel
-- catalogo le ricette attive supererebbero il tetto, la riga non viene scritta e la pubblicazione si ferma.
-- Nessuna ricetta viene archiviata o eliminata in automatico.
CREATE TABLE catalog_lists (
  version TEXT PRIMARY KEY CHECK (length(version) BETWEEN 1 AND 64 AND version NOT GLOB '*[^A-Za-z0-9._-]*'),
  active_ids TEXT NOT NULL CHECK (json_valid(active_ids) AND json_type(active_ids) = 'array'),
  archived_ids TEXT NOT NULL CHECK (json_valid(archived_ids) AND json_type(archived_ids) = 'array'),
  enforced INTEGER NOT NULL DEFAULT 1 CHECK (enforced IN (0, 1)),
  reserved_at TEXT NOT NULL,
  online_at TEXT
);
