-- compat: additive
-- PASTATA?! — M09.1: lo spazio delle foto eliminate ma non ancora tolte dall'archivio (KV) resta nei conti.
--
-- Quando una foto viene eliminata, la riga sparisce subito dal database ma i byte restano in KV finché la pulizia
-- non li cancella (di norma pochi secondi; di più se KV non risponde). Finora quel peso «spariva» dal conteggio.
-- Ora la chiave da cancellare ricorda quanti byte occupa: il pannello li mostra a parte e la soglia di blocco
-- li conta, così lo spazio dichiarato non è mai inferiore a quello davvero occupato.
ALTER TABLE photo_tombstones ADD COLUMN bytes INTEGER NOT NULL DEFAULT 0;

DROP TRIGGER diary_photos_tombstone;
CREATE TRIGGER diary_photos_tombstone AFTER DELETE ON diary_photos
BEGIN
  INSERT OR IGNORE INTO photo_tombstones (storage_key, deleted_at, bytes)
  VALUES (OLD.storage_key, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), OLD.bytes);
END;
