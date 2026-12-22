-- compat: additive
-- PASTATA?! — testi della ricetta di esempio (0004) senza riferimenti personali.
--
-- Cambia la descrizione e toglie la nota, e solo se sono ancora quelle di partenza: se Seppia ha già modificato o
-- eliminato la ricetta non succede nulla. Ingredienti, dosi e procedimento restano identici. Nessuna modifica allo
-- schema: la versione precedente del Worker legge la riga come prima.
UPDATE recipes
SET data = json_remove(json_set(data, '$.description', 'Il classico di mezzanotte, pronto nel tempo di cottura della pasta.'), '$.personal.notes')
WHERE id = 'spaghetti-aglio-olio-e-peperoncino-esempio'
  AND json_extract(data, '$.description') LIKE 'Una ricetta di esempio per iniziare il tuo ricettario%'
  AND json_extract(data, '$.personal.notes') LIKE 'Questa ricetta l%ha preparata Pietro come esempio%';
