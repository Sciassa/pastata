-- compat: additive
-- PASTATA?! — schema D1 (SQLite), milestone 09.
-- Equivalente funzionale dello schema Supabase/Postgres (legacy/supabase/migrations), non una conversione sintattica:
-- * D1 non ha Row Level Security: ogni autorizzazione è nel Worker (worker/lib/authz.ts), mai nel browser.
--   Qui restano i vincoli che devono valere qualunque codice scriva: forma dei dati, unicità, integrità referenziale,
--   ultimo proprietario, un solo regalo riscattato.
-- * Date: testo ISO-8601 UTC (2026-12-22T10:00:00.000Z), scritto dal Worker. Giorni del diario: YYYY-MM-DD.
-- * Identificativi: UUID v4 in testo, generati dal Worker.
-- * JSON: testo validato con json_valid/json_type.

-- ---------------------------------------------------------------------------
-- Persone: identità Google, sessioni, ruoli, inviti
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id TEXT PRIMARY KEY CHECK (length(id) = 36),
  -- "sub" di Google: identificatore stabile dell'account (l'email può cambiare).
  google_sub TEXT NOT NULL UNIQUE CHECK (length(google_sub) BETWEEN 1 AND 255),
  email TEXT NOT NULL CHECK (email = lower(email) AND length(email) BETWEEN 3 AND 320),
  name TEXT CHECK (name IS NULL OR length(name) <= 120),
  avatar_url TEXT CHECK (avatar_url IS NULL OR (avatar_url LIKE 'https://%' AND length(avatar_url) <= 600)),
  created_at TEXT NOT NULL,
  last_login_at TEXT NOT NULL
);
CREATE INDEX users_email ON users (email);

-- Sessioni: nel database c'è solo l'impronta SHA-256 del token; il token sta nel cookie HttpOnly.
CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY CHECK (length(id_hash) = 64),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);
CREATE INDEX sessions_expires ON sessions (expires_at);

CREATE TABLE members (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  display_name TEXT CHECK (display_name IS NULL OR length(display_name) <= 60),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'collaborator', 'owner')),
  invited_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX members_role ON members (role);

-- L'ultimo proprietario non può essere rimosso o retrocesso (nemmeno cancellando il suo account).
CREATE TRIGGER members_last_owner_update BEFORE UPDATE OF role ON members
WHEN OLD.role = 'owner' AND NEW.role <> 'owner'
  AND (SELECT count(*) FROM members WHERE role = 'owner' AND user_id <> OLD.user_id) = 0
BEGIN SELECT RAISE(ABORT, 'last_owner'); END;

CREATE TRIGGER members_last_owner_delete BEFORE DELETE ON members
WHEN OLD.role = 'owner'
  AND (SELECT count(*) FROM members WHERE role = 'owner' AND user_id <> OLD.user_id) = 0
BEGIN SELECT RAISE(ABORT, 'last_owner'); END;

CREATE TABLE invites (
  email TEXT PRIMARY KEY CHECK (email = lower(email) AND email LIKE '_%@_%._%' AND email NOT LIKE '% %' AND length(email) <= 320),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'collaborator', 'owner')),
  invited_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  accepted_at TEXT,
  accepted_by TEXT REFERENCES users (id) ON DELETE SET NULL
);

-- ---------------------------------------------------------------------------
-- Ricette dinamiche: modifiche alle statiche, archiviazioni, eliminazioni, ricette nuove.
-- Il catalogo base è statico nel sito; l'elenco delle statiche attive è dentro il Worker (stesso deploy).
-- ---------------------------------------------------------------------------
CREATE TABLE recipes (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 80 AND id NOT GLOB '*[^a-z0-9-]*'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'deleted')),
  origin TEXT NOT NULL CHECK (origin IN ('catalog', 'custom')),
  -- Forma minima di una ricetta, qualunque codice la scriva (lo schema completo lo valida il Worker).
  data TEXT CHECK (
    data IS NULL OR (
      json_valid(data) AND json_type(data) = 'object' AND length(data) < 65536
      AND json_type(data, '$.title') = 'text' AND length(trim(json_extract(data, '$.title'))) >= 3
      AND json_type(data, '$.ingredients') = 'array' AND json_array_length(data, '$.ingredients') >= 1
      AND json_type(data, '$.steps') = 'array' AND json_array_length(data, '$.steps') >= 1
      AND json_type(data, '$.servings') IN ('integer', 'real') AND json_extract(data, '$.servings') BETWEEN 1 AND 24
    )
  ),
  updated_at TEXT NOT NULL,
  updated_by TEXT REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX recipes_status ON recipes (origin, status);

CREATE TABLE site_settings (
  key TEXT PRIMARY KEY CHECK (key IN ('dedication', 'categories', 'featured', 'profile', 'story')),
  value TEXT NOT NULL CHECK (json_valid(value) AND length(value) < 32768),
  updated_at TEXT NOT NULL,
  updated_by TEXT REFERENCES users (id) ON DELETE SET NULL
);

-- Raccolte personali (preferiti, da provare, già cucinate).
CREATE TABLE collections (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  recipe_id TEXT NOT NULL CHECK (length(recipe_id) BETWEEN 1 AND 80 AND recipe_id NOT GLOB '*[^a-z0-9-]*'),
  kind TEXT NOT NULL CHECK (kind IN ('favorite', 'to_try', 'cooked')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, recipe_id, kind)
);

-- ---------------------------------------------------------------------------
-- Diario delle pastate
-- ---------------------------------------------------------------------------
CREATE TABLE diary_entries (
  id TEXT PRIMARY KEY CHECK (length(id) = 36),
  number INTEGER NOT NULL UNIQUE CHECK (number BETWEEN 1 AND 9999),
  -- La ricetta può non esistere più nel catalogo attivo (archiviata, eliminata) o essere ignota (Pastata #001).
  recipe_id TEXT CHECK (recipe_id IS NULL OR (length(recipe_id) BETWEEN 1 AND 80 AND recipe_id NOT GLOB '*[^a-z0-9-]*')),
  custom_title TEXT CHECK (custom_title IS NULL OR length(custom_title) <= 120),
  cooked_on TEXT CHECK (cooked_on IS NULL OR (length(cooked_on) = 10 AND date(cooked_on) IS NOT NULL AND date(cooked_on) = cooked_on)),
  date_precision TEXT NOT NULL DEFAULT 'unknown' CHECK (date_precision IN ('day', 'month', 'year', 'unknown')),
  participants TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(participants) AND json_type(participants) = 'array' AND json_array_length(participants) <= 12),
  notes TEXT CHECK (notes IS NULL OR length(notes) <= 4000),
  changes TEXT CHECK (changes IS NULL OR length(changes) <= 2000),
  would_redo TEXT CHECK (would_redo IS NULL OR would_redo IN ('si', 'no', 'forse')),
  created_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE diary_ratings (
  entry_id TEXT NOT NULL REFERENCES diary_entries (id) ON DELETE CASCADE,
  participant TEXT NOT NULL CHECK (length(participant) BETWEEN 1 AND 40),
  score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 10),
  created_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (entry_id, participant)
);

-- Metadati delle foto. I byte stanno in KV sotto storage_key (chiave unica, mai riscritta).
-- La riga nasce 'pending' (spazio prenotato), diventa 'ready' quando KV ha confermato la scrittura.
CREATE TABLE diary_photos (
  id TEXT PRIMARY KEY CHECK (length(id) = 36),
  entry_id TEXT NOT NULL REFERENCES diary_entries (id) ON DELETE CASCADE,
  storage_key TEXT NOT NULL UNIQUE CHECK (storage_key GLOB 'photo/*' AND length(storage_key) BETWEEN 42 AND 60),
  mime TEXT NOT NULL CHECK (mime IN ('image/webp', 'image/jpeg')),
  width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 4096),
  height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 4096),
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 512000),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  caption TEXT CHECK (caption IS NULL OR length(caption) <= 300),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready')),
  created_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX diary_photos_entry ON diary_photos (entry_id);
CREATE INDEX diary_photos_status ON diary_photos (status, created_at);

-- Chiavi KV da cancellare: una foto eliminata (anche a cascata con la voce) lascia qui la sua chiave,
-- così i byte vengono rimossi anche se la cancellazione in KV fallisce al primo tentativo.
CREATE TABLE photo_tombstones (
  storage_key TEXT PRIMARY KEY,
  deleted_at TEXT NOT NULL
);
CREATE TRIGGER diary_photos_tombstone AFTER DELETE ON diary_photos
BEGIN
  INSERT OR IGNORE INTO photo_tombstones (storage_key, deleted_at)
  VALUES (OLD.storage_key, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
END;

-- ---------------------------------------------------------------------------
-- Proposte dei membri e decisioni della proprietaria sulle candidate del catalogo
-- ---------------------------------------------------------------------------
CREATE TABLE recipe_proposals (
  id TEXT PRIMARY KEY CHECK (length(id) = 36),
  created_at TEXT NOT NULL,
  created_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  source_url TEXT CHECK (source_url IS NULL OR (source_url LIKE 'https://_%' AND source_url NOT LIKE '% %' AND length(source_url) <= 500)),
  note TEXT CHECK (note IS NULL OR length(note) <= 1000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewing', 'accepted', 'rejected')),
  owner_note TEXT CHECK (owner_note IS NULL OR length(owner_note) <= 1000),
  reviewed_at TEXT,
  reviewed_by TEXT REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX recipe_proposals_created_by ON recipe_proposals (created_by);

-- Nemmeno la proprietaria riscrive ciò che ha scritto un altro: cambia solo esito e nota.
CREATE TRIGGER recipe_proposals_guard BEFORE UPDATE ON recipe_proposals
WHEN NEW.title <> OLD.title OR NEW.created_at <> OLD.created_at
  OR NEW.source_url IS NOT OLD.source_url OR NEW.note IS NOT OLD.note
  OR (NEW.created_by IS NOT OLD.created_by AND NEW.created_by IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'proposal_immutable'); END;

CREATE TABLE catalog_decisions (
  candidate_id TEXT NOT NULL CHECK (length(candidate_id) BETWEEN 1 AND 40 AND candidate_id NOT GLOB '*[^A-Za-z0-9-]*'),
  hash TEXT NOT NULL CHECK (length(hash) BETWEEN 4 AND 20 AND hash NOT GLOB '*[^a-z0-9]*'),
  decision TEXT NOT NULL CHECK (decision IN ('approve', 'reject')),
  decided_at TEXT NOT NULL,
  decided_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  note TEXT CHECK (note IS NULL OR length(note) <= 500),
  PRIMARY KEY (candidate_id, hash)
);

-- ---------------------------------------------------------------------------
-- Codice regalo: monouso, mai in chiaro. code_hmac = HMAC-SHA256 con un segreto del Worker.
-- ---------------------------------------------------------------------------
CREATE TABLE gift_codes (
  id TEXT PRIMARY KEY CHECK (length(id) = 36),
  code_hmac TEXT NOT NULL UNIQUE CHECK (length(code_hmac) = 64),
  created_at TEXT NOT NULL,
  created_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  expires_at TEXT,
  revoked_at TEXT,
  redeemed_at TEXT,
  redeemed_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  CHECK (redeemed_at IS NULL OR revoked_at IS NULL)
);
-- Al massimo un regalo riscattato in tutta la vita dell'app, e al massimo un codice valido alla volta.
CREATE UNIQUE INDEX gift_codes_one_redeemed ON gift_codes ((redeemed_at IS NOT NULL)) WHERE redeemed_at IS NOT NULL;
CREATE UNIQUE INDEX gift_codes_one_active ON gift_codes ((redeemed_at IS NULL)) WHERE redeemed_at IS NULL AND revoked_at IS NULL;

-- Tentativi di riscatto (limite anti forza bruta). Nessun codice, giusto o sbagliato, viene salvato.
CREATE TABLE gift_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  at TEXT NOT NULL,
  ok INTEGER NOT NULL CHECK (ok IN (0, 1))
);
CREATE INDEX gift_attempts_user ON gift_attempts (user_id, at);
CREATE INDEX gift_attempts_at ON gift_attempts (at);

-- Registro degli eventi sensibili (chi, quando, cosa): niente contenuti, niente codici, niente indirizzi IP.
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT REFERENCES users (id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (length(action) <= 40),
  detail TEXT CHECK (detail IS NULL OR length(detail) <= 300)
);
CREATE INDEX audit_log_at ON audit_log (at);
