-- compat: additive
-- PASTATA?! — account personali, amici, ricordi condivisi.
--
-- Prima: ricettario pubblico, area privata solo su invito, un diario comune a tutti i membri.
-- Ora: chiunque acceda con Google ha un account suo. Ogni ricordo ha un proprietario e lo vede solo lui, più le
-- persone che ha invitato a quel singolo ricordo e che hanno accettato. Un ruolo nel ricettario (members.role) non
-- dà alcun accesso ai dati personali di altri: lo impone il Worker in ogni rotta (worker/routes/diary.ts).
--
-- Solo aggiunte: colonne con valore nullo o predefinito e tabelle nuove. La versione precedente del Worker continua
-- a funzionare con questo schema (non conosce le colonne nuove e non le tocca).
--
-- 1. users: profilo pubblico minimo (username unico, nome, avatar scelto tra quelli pronti).
-- 2. diary_entries: proprietario, numero della pastata per proprietario, coperti, «fa parte del regalo».
--    `number` resta il numero tecnico globale (1–9999, unico): da ora lo assegna il server.
-- 3. memory_participants: gli amici collegati a un ricordo (invitato, ha accettato, ha rifiutato).
-- 4. friendships, user_blocks: amicizie (una riga per coppia) e blocchi.
-- 5. notifications: avvisi interni all'app.
-- 6. rate_counters: quante volte al giorno un account fa una cosa (limiti anti-abuso). Solo numeri.
-- 7. user_state: lista della spesa e «in casa», per account.

-- ---------------------------------------------------------------------------
-- 1. Profilo
-- ---------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN username TEXT CHECK (username IS NULL OR (length(username) BETWEEN 3 AND 20 AND username = lower(username) AND username NOT GLOB '*[^a-z0-9._]*'));
ALTER TABLE users ADD COLUMN display_name TEXT CHECK (display_name IS NULL OR length(display_name) BETWEEN 1 AND 40);
ALTER TABLE users ADD COLUMN avatar TEXT CHECK (avatar IS NULL OR length(avatar) BETWEEN 1 AND 20);
CREATE UNIQUE INDEX users_username ON users (username) WHERE username IS NOT NULL;

-- Chi aveva già un nome scelto (come membro) o il nome di Google lo ritrova; lo username si sceglie al prossimo accesso.
UPDATE users SET display_name = nullif(substr(trim(coalesce((SELECT m.display_name FROM members m WHERE m.user_id = users.id), users.name, '')), 1, 40), '')
 WHERE display_name IS NULL;

-- ---------------------------------------------------------------------------
-- 2. Diario personale
-- ---------------------------------------------------------------------------
ALTER TABLE diary_entries ADD COLUMN owner_id TEXT REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE diary_entries ADD COLUMN seq INTEGER CHECK (seq IS NULL OR seq BETWEEN 1 AND 9999);
ALTER TABLE diary_entries ADD COLUMN servings INTEGER CHECK (servings IS NULL OR servings BETWEEN 1 AND 24);
ALTER TABLE diary_entries ADD COLUMN gift_share INTEGER NOT NULL DEFAULT 0 CHECK (gift_share IN (0, 1));

-- Le voci esistenti diventano di chi le ha scritte, con il numero che avevano. Quelle senza autore (account
-- cancellato) restano nel database senza proprietario: nessuno le vede finché non vengono assegnate a mano
-- (docs/AGGIORNAMENTO_PASTATA_SOCIAL.md, «Voci senza proprietario»).
UPDATE diary_entries SET owner_id = created_by, seq = number WHERE created_by IS NOT NULL AND owner_id IS NULL;
CREATE UNIQUE INDEX diary_entries_owner_seq ON diary_entries (owner_id, seq) WHERE owner_id IS NOT NULL;
CREATE INDEX diary_photos_created_by ON diary_photos (created_by);
CREATE INDEX diary_ratings_created_by ON diary_ratings (created_by);

-- ---------------------------------------------------------------------------
-- 3. Ricordi condivisi: un solo ricordo, più persone collegate. Niente copie di testi o foto.
-- ---------------------------------------------------------------------------
CREATE TABLE memory_participants (
  entry_id TEXT NOT NULL REFERENCES diary_entries (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'accepted', 'declined')),
  invited_at TEXT NOT NULL,
  responded_at TEXT,
  PRIMARY KEY (entry_id, user_id)
);
CREATE INDEX memory_participants_user ON memory_participants (user_id, status);

-- ---------------------------------------------------------------------------
-- 4. Amicizie e blocchi
-- ---------------------------------------------------------------------------
-- Una riga per coppia (user_a < user_b): due richieste incrociate non possono creare doppioni.
CREATE TABLE friendships (
  user_a TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  user_b TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
  requested_by TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  responded_at TEXT,
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b),
  CHECK (requested_by = user_a OR requested_by = user_b)
);
CREATE INDEX friendships_b ON friendships (user_b, status);

CREATE TABLE user_blocks (
  blocker_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX user_blocks_blocked ON user_blocks (blocked_id);

-- Un blocco non si aggira cancellando l'account e rientrando con lo stesso account Google: quando una persona
-- bloccata elimina il proprio account, del blocco resta l'impronta (HMAC con un segreto del Worker, non reversibile)
-- della sua identità Google. Se rientra, il blocco torna in user_blocks e questa riga sparisce.
CREATE TABLE blocked_identities (
  blocker_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  sub_hash TEXT NOT NULL CHECK (length(sub_hash) = 64),
  created_at TEXT NOT NULL,
  PRIMARY KEY (blocker_id, sub_hash)
);
CREATE INDEX blocked_identities_hash ON blocked_identities (sub_hash);

-- ---------------------------------------------------------------------------
-- 5. Notifiche interne. Spariscono da sole con la persona o il ricordo a cui si riferiscono.
-- ---------------------------------------------------------------------------
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('friend_request', 'friend_accepted', 'memory_invite', 'memory_accepted', 'memory_photo')),
  actor_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  entry_id TEXT REFERENCES diary_entries (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX notifications_user ON notifications (user_id, read_at);
-- Un solo avviso vivo per (destinatario, tipo, da chi, ricordo): dieci foto aggiunte di fila non fanno dieci avvisi.
CREATE UNIQUE INDEX notifications_once ON notifications (user_id, kind, actor_id, coalesce(entry_id, ''));

-- ---------------------------------------------------------------------------
-- 6. Limiti giornalieri (anti-abuso). scope = identificativo dell'account, oppure '*' per i limiti di tutto il sito.
-- ---------------------------------------------------------------------------
CREATE TABLE rate_counters (
  -- Un account (il suo id), tutto il sito ('*'), oppure l'impronta dell'identità di un account eliminato ('sub:' + 64 caratteri).
  scope TEXT NOT NULL CHECK (length(scope) BETWEEN 1 AND 80),
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 24),
  day TEXT NOT NULL CHECK (length(day) = 10),
  n INTEGER NOT NULL DEFAULT 0 CHECK (n >= 0),
  PRIMARY KEY (scope, kind, day)
);
CREATE INDEX rate_counters_day ON rate_counters (day);

-- ---------------------------------------------------------------------------
-- 7. Stato personale sincronizzato (lista della spesa, «in casa»)
-- ---------------------------------------------------------------------------
CREATE TABLE user_state (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key TEXT NOT NULL CHECK (key IN ('shopping', 'pantry')),
  value TEXT NOT NULL CHECK (json_valid(value) AND length(value) < 32768),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);
