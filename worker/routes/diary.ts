/**
 * Il diario: i ricordi delle pastate. Ogni ricordo ha UN proprietario (`owner_id`) e nasce privato.
 *
 * Regola di accesso, applicata dentro ogni interrogazione (mai filtrando dopo, mai nel browser):
 *   legge un ricordo chi lo ha scritto, oppure chi è stato invitato a QUEL ricordo e ha accettato.
 * Nessun altro: né gli amici, né chi gestisce il ricettario. Chi non può leggere riceve «non trovato», così non si
 * può nemmeno scoprire che un ricordo esiste.
 *
 *   proprietario           modifica, elimina, invita e toglie persone, elimina qualsiasi foto o voto del ricordo
 *   partecipante accettato  legge, aggiunge foto e toglie le proprie, mette il proprio voto, esce
 *   invitato (in attesa)    vede solo chi invita, numero, titolo o ricetta, data: niente note, niente foto
 */
import { requireOnboarded, requireUser } from '../lib/authz';
import { sha256Hex } from '../lib/crypto';
import { API_HEADERS, HttpError, UUID_RE, json, nowIso, readBytes, readJson } from '../lib/http';
import { MAX_PHOTO_BYTES, inspectImage } from '../lib/image';
import { normalizeUsername } from '../../src/domain/social';
import { blockedSql, dropContributionsStmts, pair, personCols, personOut, userByUsername, type PersonRow } from '../lib/people';
import { MAX_PHOTOS_PER_ENTRY, USED_BYTES_SQL, USER_BYTES_SQL, dropStalePending, levelFor, limitBytes, purgeTombstones, userLimitBytes } from '../lib/photos';
import { GLOBAL, hit, hitOrThrow } from '../lib/rate';
import type { Ctx, Route } from '../lib/router';
import { DiaryEntryBody, PeopleBody, RatingsBody, parse } from '../lib/validate';
import type { Env } from '../env';

/** Ricordi per account: abbastanza per una vita di pastate, non abbastanza per riempire il database da soli. */
export const MAX_ENTRIES_PER_USER = 600;
export const MAX_PEOPLE_PER_ENTRY = 12;

/** «Posso leggere il ricordo `e`»: è mio, oppure partecipo e ho accettato. `u` è il segnaposto dell'utente (es. ?1). */
const canRead = (u: string) => `(e.owner_id = ${u} OR EXISTS (SELECT 1 FROM memory_participants mp WHERE mp.entry_id = e.id AND mp.user_id = ${u} AND mp.status = 'accepted'))`;

/**
 * Un numero tecnico libero (1–9999): di norma il successivo al più alto (una lettura sull'indice); solo quando si è
 * arrivati in fondo si cerca un buco lasciato da un ricordo eliminato. `diary_entries.number` è unico in tutta la tabella (schema 0001) e non è
 * più il numero che si vede: quello è `seq`, per proprietario. Se sono finiti l'inserimento fallisce e si risponde con garbo.
 */
export const FREE_NUMBER = `(SELECT CASE
  WHEN coalesce((SELECT max(number) FROM diary_entries), 0) < 9999 THEN coalesce((SELECT max(number) FROM diary_entries), 0) + 1
  WHEN NOT EXISTS (SELECT 1 FROM diary_entries WHERE number = 1) THEN 1
  ELSE (SELECT min(d.number) + 1 FROM diary_entries d WHERE d.number < 9999 AND NOT EXISTS (SELECT 1 FROM diary_entries x WHERE x.number = d.number + 1)) END)`;

interface EntryRow {
  id: string;
  number: number;
  seq: number | null;
  owner_id: string | null;
  recipe_id: string | null;
  custom_title: string | null;
  cooked_on: string | null;
  date_precision: string;
  participants: string;
  servings: number | null;
  notes: string | null;
  changes: string | null;
  would_redo: string | null;
  gift_share: number;
  created_at: string;
  updated_at: string;
  o_id: string | null;
  o_username: string | null;
  o_display_name: string | null;
  o_name: string | null;
  o_avatar: string | null;
}
interface PhotoRow {
  id: string;
  entry_id: string;
  storage_key: string;
  mime: string;
  width: number;
  height: number;
  bytes: number;
  sha256: string;
  caption: string | null;
  status: string;
  created_by: string | null;
  created_at: string;
  by_username?: string | null;
}
interface RatingRow {
  entry_id: string;
  participant: string;
  score: number;
  created_by: string | null;
}
interface PeopleRow extends PersonRow {
  entry_id: string;
  status: 'invited' | 'accepted' | 'declined';
}

// Per il browser il "percorso" di una foto è il suo identificativo: l'indirizzo è sempre /api/photos/<id>.
const photoOut = (p: PhotoRow, me: string) => ({
  id: p.id,
  entryId: p.entry_id,
  path: p.id,
  width: p.width,
  height: p.height,
  bytes: p.bytes,
  caption: p.caption,
  mine: p.created_by === me,
  by: p.by_username ?? null,
  createdAt: p.created_at,
});

function entryOut(e: EntryRow, me: string, ratings: RatingRow[], photos: PhotoRow[], people: PeopleRow[]) {
  const mine = e.owner_id === me;
  return {
    id: e.id,
    number: e.seq ?? e.number,
    recipeId: e.recipe_id,
    customTitle: e.custom_title,
    cookedOn: e.cooked_on,
    datePrecision: e.date_precision,
    participants: JSON.parse(e.participants) as string[],
    servings: e.servings,
    notes: e.notes,
    changes: e.changes,
    wouldRedo: e.would_redo,
    createdAt: e.created_at,
    updatedAt: e.updated_at,
    ratings: ratings.map((r) => ({ participant: r.participant, score: r.score, mine: r.created_by === me })),
    photos: photos.map((p) => photoOut(p, me)),
    owner: e.o_username ? personOut({ id: e.o_id!, username: e.o_username, display_name: e.o_display_name, name: e.o_name, avatar: e.o_avatar }) : null,
    mine,
    // Chi ha scritto il ricordo vede anche chi non ha ancora risposto o ha rifiutato; gli altri solo chi c'è davvero.
    people: people.filter((p) => mine || p.status === 'accepted').map((p) => ({ ...personOut(p), status: p.status })),
    ...(mine ? { gift: e.gift_share === 1 } : {}),
  };
}

/**
 * I ricordi che `me` può leggere (tutti, o uno solo) in quattro letture: ricordi, voti, foto, persone. Mai una per ricordo.
 * Ogni lettura parte dall'elenco dei MIEI ricordi (trovato con gli indici per proprietario e per partecipante): il costo
 * dipende da quanti ricordi ho io, non da quanti ne esistono in tutto il sito.
 * In un ricordo condiviso con più persone, due partecipanti tra cui c'è un blocco non vedono l'uno le cose dell'altro.
 */
async function loadEntries(env: Env, me: string, id?: string) {
  const ids = id
    ? `(SELECT e.id FROM diary_entries e WHERE e.id = ?2 AND ${canRead('?1')})`
    : `(SELECT id FROM diary_entries WHERE owner_id = ?1 UNION SELECT entry_id FROM memory_participants WHERE user_id = ?1 AND status = 'accepted')`;
  const bind = (sql: string) => (id ? env.DB.prepare(sql).bind(me, id) : env.DB.prepare(sql).bind(me));
  const [e, r, p, m] = await env.DB.batch([
    bind(`SELECT e.*, ${personCols('o', 'o_')} FROM diary_entries e LEFT JOIN users o ON o.id = e.owner_id
           WHERE e.id IN ${ids} ORDER BY coalesce(e.seq, e.number) DESC, e.created_at DESC`),
    bind(`SELECT r.entry_id, r.participant, r.score, r.created_by FROM diary_ratings r
           WHERE r.entry_id IN ${ids} AND NOT ${blockedSql('r.created_by', '?1')} ORDER BY r.participant`),
    // «+ph.status»: la ricerca parte dall'indice per ricordo, non da quello per stato (che leggerebbe tutte le foto del sito).
    bind(`SELECT ph.*, x.username AS by_username FROM diary_photos ph LEFT JOIN users x ON x.id = ph.created_by
           WHERE ph.entry_id IN ${ids} AND +ph.status = 'ready' AND NOT ${blockedSql('ph.created_by', '?1')} ORDER BY ph.created_at, ph.id`),
    bind(`SELECT p.entry_id, p.status, ${personCols('x')} FROM memory_participants p JOIN users x ON x.id = p.user_id
           WHERE p.entry_id IN ${ids} AND NOT ${blockedSql('p.user_id', '?1')} ORDER BY p.invited_at`),
  ]);
  const group = <T extends { entry_id: string }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const x of rows) {
      if (!map.has(x.entry_id)) map.set(x.entry_id, []);
      map.get(x.entry_id)!.push(x);
    }
    return map;
  };
  const ratings = group((r?.results ?? []) as RatingRow[]);
  const photos = group((p?.results ?? []) as PhotoRow[]);
  const people = group((m?.results ?? []) as PeopleRow[]);
  return ((e?.results ?? []) as EntryRow[]).map((row) => entryOut(row, me, ratings.get(row.id) ?? [], photos.get(row.id) ?? [], people.get(row.id) ?? []));
}

const entryId = (c: Ctx): string => {
  const id = c.params.id!;
  if (!UUID_RE.test(id)) throw new HttpError('not_found', 'Ricordo non trovato.');
  return id;
};

const NOT_FOUND = 'Ricordo non trovato.';
const NUMBER_TAKEN = 'Hai già una pastata con questo numero.';
const seqTaken = (e: unknown) => e instanceof Error && /UNIQUE constraint failed: diary_entries\.owner_id, diary_entries\.seq/.test(e.message);
const diaryFull = (e: unknown) => e instanceof Error && /NOT NULL constraint failed: diary_entries\.number/.test(e.message);

/** Che cosa sono io per questo ricordo. Chi non lo può leggere non sa nemmeno che esiste. */
async function accessTo(env: Env, me: string, id: string): Promise<'owner' | 'participant'> {
  const row = await env.DB.prepare(`SELECT e.owner_id FROM diary_entries e WHERE e.id = ?2 AND ${canRead('?1')}`).bind(me, id).first<{ owner_id: string | null }>();
  if (!row) throw new HttpError('not_found', NOT_FOUND);
  return row.owner_id === me ? 'owner' : 'participant';
}

const list = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  return json(await loadEntries(c.env, u.id));
};

const nextNumber = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const row = await c.env.DB.prepare('SELECT coalesce(max(seq), 0) + 1 AS n FROM diary_entries WHERE owner_id = ?1').bind(u.id).first<{ n: number }>();
  return json({ number: Math.min(row?.n ?? 1, 9999) });
};

const create = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const b = parse(DiaryEntryBody, await readJson(c.req));
  await hitOrThrow(c.env, u.id, 'memory_create', 'Hai scritto tantissimi ricordi oggi: riprendi domani.');
  const id = crypto.randomUUID();
  const now = nowIso();
  try {
    // Il proprietario è chi ha la sessione: dal browser non arriva mai un «di chi è».
    const res = await c.env.DB.prepare(
      `INSERT INTO diary_entries (id, number, seq, owner_id, recipe_id, custom_title, cooked_on, date_precision, participants, servings, notes, changes, would_redo, created_by, created_at, updated_at)
       SELECT ?1, ${FREE_NUMBER}, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?3, ?13, ?13
        WHERE (SELECT count(*) FROM diary_entries WHERE owner_id = ?3) < ?14`,
    )
      .bind(id, b.number, u.id, b.recipeId, b.customTitle, b.cookedOn, b.datePrecision, JSON.stringify(b.participants), b.servings, b.notes, b.changes, b.wouldRedo, now, MAX_ENTRIES_PER_USER)
      .run();
    if (!res.meta.changes) throw new HttpError('quota', `Il tuo diario è pieno: ${MAX_ENTRIES_PER_USER} ricordi. Per aggiungerne uno, eliminane un altro.`);
  } catch (e) {
    if (seqTaken(e)) throw new HttpError('conflict', NUMBER_TAKEN);
    if (diaryFull(e)) throw new HttpError('quota', 'Per ora PASTATA?! non può conservare altri ricordi. Riprova più avanti.');
    throw e;
  }
  return json((await loadEntries(c.env, u.id, id))[0], { status: 201 });
};

const update = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const id = entryId(c);
  const b = parse(DiaryEntryBody, await readJson(c.req));
  try {
    // Il permesso è nella stessa istruzione che scrive: solo chi ha scritto il ricordo.
    const res = await c.env.DB.prepare(
      `UPDATE diary_entries SET seq = ?2, recipe_id = ?3, custom_title = ?4, cooked_on = ?5, date_precision = ?6, participants = ?7,
         servings = ?8, notes = ?9, changes = ?10, would_redo = ?11, updated_at = ?12
       WHERE id = ?1 AND owner_id = ?13`,
    )
      .bind(id, b.number, b.recipeId, b.customTitle, b.cookedOn, b.datePrecision, JSON.stringify(b.participants), b.servings, b.notes, b.changes, b.wouldRedo, nowIso(), u.id)
      .run();
    if (!res.meta.changes) {
      await accessTo(c.env, u.id, id);
      throw new HttpError('forbidden', 'Solo chi ha scritto il ricordo può modificarlo.');
    }
  } catch (e) {
    if (seqTaken(e)) throw new HttpError('conflict', NUMBER_TAKEN);
    throw e;
  }
  return json((await loadEntries(c.env, u.id, id))[0]);
};

const remove = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const id = entryId(c);
  // Con il ricordo spariscono voti, foto, inviti e avvisi (ON DELETE CASCADE); le chiavi delle foto finiscono in
  // photo_tombstones e i byte vengono tolti dall'archivio.
  const res = await c.env.DB.prepare('DELETE FROM diary_entries WHERE id = ?1 AND owner_id = ?2').bind(id, u.id).run();
  if (!res.meta.changes) {
    await accessTo(c.env, u.id, id);
    throw new HttpError('forbidden', 'Solo chi ha scritto il ricordo può eliminarlo. Tu puoi uscirne.');
  }
  c.waitUntil(purgeTombstones(c.env));
  return json({ ok: true });
};

/**
 * Sostituisce i voti di un ricordo. Chi lo ha scritto li gestisce tutti; un partecipante aggiunge il suo e cambia
 * o toglie solo quelli che ha messo lui.
 */
const setRatings = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const id = entryId(c);
  const { ratings } = parse(RatingsBody, await readJson(c.req));
  const editor = (await accessTo(c.env, u.id, id)) === 'owner';
  const cur = await c.env.DB.prepare('SELECT participant, score, created_by FROM diary_ratings WHERE entry_id = ?1').bind(id).all<{ participant: string; score: number; created_by: string | null }>();
  const existing = new Map(cur.results.map((r) => [r.participant, r]));
  const wanted = new Map(ratings.map((r) => [r.participant, r.score]));
  const stmts: D1PreparedStatement[] = [];
  const now = nowIso();
  // Il permesso è ricontrollato dentro ogni istruzione: se nel frattempo qualcun altro ha messo lo stesso voto,
  // un partecipante non lo sovrascrive e non lo cancella. E vale solo finché si può ancora leggere il ricordo.
  const still = `EXISTS (SELECT 1 FROM diary_entries e WHERE e.id = ?1 AND ${canRead('?4')})`;
  for (const [participant, old] of existing) {
    if (wanted.get(participant) === old.score) continue;
    if (!editor && old.created_by !== u.id) throw new HttpError('forbidden', 'Puoi cambiare solo i voti che hai messo tu.');
    if (!wanted.has(participant))
      stmts.push(c.env.DB.prepare(`DELETE FROM diary_ratings WHERE entry_id = ?1 AND participant = ?2 AND (?3 = 1 OR created_by = ?4) AND ${still}`).bind(id, participant, editor ? 1 : 0, u.id));
  }
  for (const [participant, score] of wanted) {
    const old = existing.get(participant);
    if (old?.score === score) continue;
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO diary_ratings (entry_id, participant, score, created_by, updated_at) SELECT ?1, ?2, ?3, ?4, ?5 WHERE ${still}
         ON CONFLICT (entry_id, participant) DO UPDATE SET score = excluded.score, updated_at = excluded.updated_at
           WHERE ?6 = 1 OR diary_ratings.created_by = ?4`,
      ).bind(id, participant, score, u.id, now, editor ? 1 : 0),
    );
  }
  if (stmts.length) await c.env.DB.batch(stmts);
  return json({ ok: true });
};

/* ---------- Persone collegate a un ricordo ---------- */

/**
 * L'elenco completo degli amici collegati al ricordo: chi è nuovo riceve un invito, chi manca viene tolto (con ciò
 * che aveva aggiunto). Solo chi ha scritto il ricordo, e solo verso i propri amici.
 */
/** Una risposta sola per «non esiste», «non è tuo amico» e «ti ha bloccato»: da qui non si scopre chi è iscritto. */
const notFriend = (raw: string) => `Puoi invitare solo i tuoi amici: «${normalizeUsername(raw) || raw}» non è tra loro.`;

const setPeople = async (c: Ctx) => {
  const u = await requireOnboarded(c.env, c.req);
  const id = entryId(c);
  const { usernames } = parse(PeopleBody, await readJson(c.req));
  if ((await accessTo(c.env, u.id, id)) !== 'owner') throw new HttpError('forbidden', 'Solo chi ha scritto il ricordo decide con chi condividerlo.');

  const wanted = new Map<string, PersonRow>();
  for (const raw of usernames) {
    const p = await userByUsername(c.env, raw);
    if (!p || p.id === u.id) throw new HttpError('invalid', notFriend(raw));
    wanted.set(p.id, p);
  }
  const cur = await c.env.DB.prepare('SELECT user_id, status FROM memory_participants WHERE entry_id = ?1').bind(id).all<{ user_id: string; status: string }>();
  const current = new Map(cur.results.map((r) => [r.user_id, r.status]));
  const add = [...wanted.values()].filter((p) => !current.has(p.id));
  const drop = [...current.keys()].filter((x) => !wanted.has(x));

  // Si invita solo chi è amico (amicizia accettata) e non c'è di mezzo un blocco.
  for (const p of add) {
    const [a, b] = pair(u.id, p.id);
    const ok = await c.env.DB.prepare(`SELECT 1 FROM friendships WHERE user_a = ?1 AND user_b = ?2 AND status = 'accepted' AND NOT ${blockedSql('?1', '?2')}`).bind(a, b).first();
    if (!ok) throw new HttpError('invalid', notFriend(p.username ?? ''));
  }
  // Un conteggio per richiesta (non per persona): il piano gratuito di D1 concede 50 interrogazioni a richiesta.
  if (add.length) await hitOrThrow(c.env, u.id, 'memory_invite', 'Hai mandato tantissimi inviti oggi: riprendi domani.');
  const now = nowIso();
  const stmts: D1PreparedStatement[] = [];
  for (const p of add) {
    const [a, b] = pair(u.id, p.id);
    // L'amicizia è ricontrollata nell'istruzione che invita: se è finita un attimo prima, l'invito non parte.
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO memory_participants (entry_id, user_id, status, invited_at)
         SELECT ?1, ?2, 'invited', ?3 WHERE EXISTS (SELECT 1 FROM diary_entries WHERE id = ?1 AND owner_id = ?4)
            AND EXISTS (SELECT 1 FROM friendships WHERE user_a = ?5 AND user_b = ?6 AND status = 'accepted') AND NOT ${blockedSql('?5', '?6')}
         ON CONFLICT (entry_id, user_id) DO NOTHING`,
      ).bind(id, p.id, now, u.id, a, b),
      c.env.DB.prepare(
        `INSERT OR REPLACE INTO notifications (user_id, kind, actor_id, entry_id, created_at)
         SELECT ?2, 'memory_invite', ?4, ?1, ?3 WHERE EXISTS (SELECT 1 FROM memory_participants WHERE entry_id = ?1 AND user_id = ?2 AND status = 'invited')`,
      ).bind(id, p.id, now, u.id),
    );
  }
  for (const userId of drop) {
    stmts.push(
      c.env.DB.prepare('DELETE FROM memory_participants WHERE entry_id = ?1 AND user_id = ?2 AND EXISTS (SELECT 1 FROM diary_entries WHERE id = ?1 AND owner_id = ?3)').bind(id, userId, u.id),
      ...dropContributionsStmts(c.env, userId, { entryId: id }),
      c.env.DB.prepare('DELETE FROM notifications WHERE entry_id = ?1 AND (user_id = ?2 OR actor_id = ?2)').bind(id, userId),
    );
  }
  if (stmts.length) await c.env.DB.batch(stmts);
  if (drop.length) c.waitUntil(purgeTombstones(c.env));
  return json((await loadEntries(c.env, u.id, id))[0]);
};

/** Gli inviti che aspettano una mia risposta: solo il minimo per capire di che cosa si tratta. */
const invites = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const res = await c.env.DB.prepare(
    `SELECT e.id, e.seq, e.number, e.recipe_id, e.custom_title, e.cooked_on, e.date_precision, p.invited_at, ${personCols('o', 'o_')}
       FROM memory_participants p JOIN diary_entries e ON e.id = p.entry_id JOIN users o ON o.id = e.owner_id
      WHERE p.user_id = ?1 AND p.status = 'invited' ORDER BY p.invited_at DESC LIMIT 100`,
  )
    .bind(u.id)
    .all<{ id: string; seq: number | null; number: number; recipe_id: string | null; custom_title: string | null; cooked_on: string | null; date_precision: string; invited_at: string; o_id: string; o_username: string | null; o_display_name: string | null; o_name: string | null; o_avatar: string | null }>();
  return json(
    res.results.map((r) => ({
      entryId: r.id,
      from: personOut({ id: r.o_id, username: r.o_username, display_name: r.o_display_name, name: r.o_name, avatar: r.o_avatar }),
      number: r.seq ?? r.number,
      recipeId: r.recipe_id,
      customTitle: r.custom_title,
      cookedOn: r.cooked_on,
      datePrecision: r.date_precision,
      invitedAt: r.invited_at,
    })),
  );
};

const answerInvite = (accept: boolean) => async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const id = entryId(c);
  const now = nowIso();
  const owner = await c.env.DB.prepare(`SELECT e.owner_id FROM memory_participants p JOIN diary_entries e ON e.id = p.entry_id WHERE p.entry_id = ?1 AND p.user_id = ?2 AND p.status = 'invited'`)
    .bind(id, u.id)
    .first<{ owner_id: string | null }>();
  if (!owner) throw new HttpError('not_found', 'Questo invito non c’è più.');
  const mine = `EXISTS (SELECT 1 FROM memory_participants WHERE entry_id = ?1 AND user_id = ?2 AND status = ?3 AND responded_at = ?4)`;
  const status = accept ? 'accepted' : 'declined';
  const stmts = [
    c.env.DB.prepare(`UPDATE memory_participants SET status = ?3, responded_at = ?4 WHERE entry_id = ?1 AND user_id = ?2 AND status = 'invited'`).bind(id, u.id, status, now),
    c.env.DB.prepare(`DELETE FROM notifications WHERE user_id = ?2 AND kind = 'memory_invite' AND entry_id = ?1`).bind(id, u.id),
  ];
  if (accept && owner.owner_id)
    stmts.push(
      c.env.DB.prepare(`INSERT OR REPLACE INTO notifications (user_id, kind, actor_id, entry_id, created_at) SELECT ?5, 'memory_accepted', ?2, ?1, ?4 WHERE ${mine}`).bind(id, u.id, status, now, owner.owner_id),
    );
  await c.env.DB.batch(stmts);
  return json({ ok: true });
};

/** Esco da un ricordo condiviso con me: sparisce dal mio diario, e con me ciò che ci avevo aggiunto. */
const leave = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const id = entryId(c);
  const row = await c.env.DB.prepare('SELECT 1 FROM memory_participants WHERE entry_id = ?1 AND user_id = ?2').bind(id, u.id).first();
  if (!row) throw new HttpError('not_found', NOT_FOUND);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM memory_participants WHERE entry_id = ?1 AND user_id = ?2').bind(id, u.id),
    ...dropContributionsStmts(c.env, u.id, { entryId: id }),
    c.env.DB.prepare('DELETE FROM notifications WHERE entry_id = ?1 AND (user_id = ?2 OR actor_id = ?2)').bind(id, u.id),
  ]);
  c.waitUntil(purgeTombstones(c.env));
  return json({ ok: true });
};

/* ---------- Foto ---------- */

/**
 * Caricamento di una foto (corpo = i byte già compressi dall'app). La carica chi ha scritto il ricordo o un partecipante.
 * 1. controllo dei byte veri (formato, dimensioni, niente metadati: una foto con EXIF/GPS viene rifiutata);
 * 2. prenotazione in D1: la stessa istruzione verifica accesso, spazio dell'account, spazio generale e numero di foto,
 *    e inserisce la riga "pending": due caricamenti simultanei non superano le soglie;
 * 3. scrittura in KV sotto una chiave nuova;
 * 4. la riga diventa "ready". Se KV fallisce la prenotazione viene tolta e l'app può riprovare.
 * L'identificativo lo sceglie l'app: riprovare lo stesso caricamento non crea doppioni.
 */
const upload = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const entry = entryId(c);
  const id = c.url.searchParams.get('id') ?? crypto.randomUUID();
  if (!UUID_RE.test(id)) throw new HttpError('invalid', 'Identificativo della foto non valido.');
  const bytes = await readBytes(c.req, MAX_PHOTO_BYTES, 'Foto troppo grande: il limite è 500 KB dopo la compressione.');
  const info = inspectImage(bytes);
  const sha = await sha256Hex(bytes);
  const limit = limitBytes(c.env);
  const mine = userLimitBytes(c.env);
  await accessTo(c.env, u.id, entry);

  const prev = await c.env.DB.prepare('SELECT * FROM diary_photos WHERE id = ?1').bind(id).first<PhotoRow>();
  let row: PhotoRow;
  if (prev) {
    // Nuovo tentativo dello stesso caricamento: stessi byte, stessa persona, stesso ricordo. Qualsiasi altra cosa è un conflitto.
    if (prev.sha256 !== sha || prev.created_by !== u.id || prev.entry_id !== entry) throw new HttpError('conflict', 'Questa foto esiste già.');
    row = prev;
  } else {
    // Limiti del giorno: per account, e per tutto il sito (l'archivio gratuito accetta 1.000 scritture al giorno).
    await hitOrThrow(c.env, u.id, 'photo_upload', 'Hai caricato tantissime foto oggi: riprendi domani.');
    if (!(await hit(c.env, GLOBAL, 'photo_upload_all'))) throw new HttpError('unavailable', 'Oggi sono state caricate moltissime foto: i caricamenti riprendono domani. Il resto funziona.', { retryAfterSec: 3600 });
    const now = nowIso();
    const key = `photo/${crypto.randomUUID()}`;
    const res = await c.env.DB.prepare(
      `INSERT INTO diary_photos (id, entry_id, storage_key, mime, width, height, bytes, sha256, status, created_by, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'pending', ?9, ?10
        WHERE EXISTS (SELECT 1 FROM diary_entries e WHERE e.id = ?2 AND ${canRead('?9')})
          AND ${USED_BYTES_SQL} + ?7 <= ?11
          AND ${USER_BYTES_SQL('?9')} + ?7 <= ?13
          AND (SELECT count(*) FROM diary_photos WHERE entry_id = ?2) < ?12`,
    )
      .bind(id, entry, key, info.mime, info.width, info.height, bytes.length, sha, u.id, now, limit, MAX_PHOTOS_PER_ENTRY, mine)
      .run();
    if (!res.meta.changes) {
      const s = await c.env.DB.prepare(
        `SELECT (SELECT count(*) FROM diary_entries e WHERE e.id = ?1 AND ${canRead('?2')}) AS e, (SELECT count(*) FROM diary_photos WHERE entry_id = ?1) AS n,
                ${USED_BYTES_SQL} AS used, ${USER_BYTES_SQL('?2')} AS mine`,
      )
        .bind(entry, u.id)
        .first<{ e: number; n: number; used: number; mine: number }>();
      if (!s?.e) throw new HttpError('not_found', NOT_FOUND);
      c.waitUntil(dropStalePending(c.env));
      if (s.n >= MAX_PHOTOS_PER_ENTRY) throw new HttpError('quota', `Una pastata può avere al massimo ${MAX_PHOTOS_PER_ENTRY} foto.`);
      // Lo spazio di tutti è finito: si fermano solo i nuovi caricamenti. Ricettario, diario e foto già salvate restano.
      if (s.used + bytes.length > limit)
        throw new HttpError('quota', 'Lo spazio per le foto di PASTATA?! è quasi finito: i nuovi caricamenti sono sospesi. Tutto il resto funziona.', { storage: 'blocked' });
      throw new HttpError('quota', `Hai riempito il tuo spazio per le foto (${Math.round(mine / 1_000_000)} MB). Per caricarne altre, elimina qualche foto.`, { storage: 'mine' });
    }
    row = { id, entry_id: entry, storage_key: key, mime: info.mime, width: info.width, height: info.height, bytes: bytes.length, sha256: sha, caption: null, status: 'pending', created_by: u.id, created_at: now };
  }
  if (row.status !== 'ready') {
    try {
      // `bytes` nei metadati: l'elenco delle chiavi di KV non riporta le dimensioni, così il controllo dello spazio le legge da qui.
      await c.env.PHOTOS.put(row.storage_key, bytes, { metadata: { mime: row.mime, sha256: sha, bytes: String(bytes.length) } });
    } catch {
      await c.env.DB.prepare(`DELETE FROM diary_photos WHERE id = ?1 AND status = 'pending'`).bind(id).run();
      c.waitUntil(purgeTombstones(c.env));
      throw new HttpError('unavailable', 'Il caricamento non è riuscito. Riprova tra poco.');
    }
    const now = nowIso();
    const done = await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE diary_photos SET status = 'ready' WHERE id = ?1`).bind(id),
      // Chi condivide questo ricordo (proprietario e partecipanti, tranne chi ha caricato) riceve un solo avviso.
      c.env.DB.prepare(
        `INSERT OR REPLACE INTO notifications (user_id, kind, actor_id, entry_id, created_at)
         SELECT x.uid, 'memory_photo', ?2, ?1, ?3 FROM (
           SELECT owner_id AS uid FROM diary_entries WHERE id = ?1
           UNION SELECT user_id FROM memory_participants WHERE entry_id = ?1 AND status = 'accepted') x
          WHERE x.uid IS NOT NULL AND x.uid <> ?2 AND NOT ${blockedSql('x.uid', '?2')} AND EXISTS (SELECT 1 FROM diary_photos WHERE id = ?4 AND status = 'ready')`,
      ).bind(entry, u.id, now, id),
    ]);
    if (!done[0]?.meta.changes) {
      // Il ricordo (o la prenotazione) è stato eliminato mentre i byte salivano: non devono restare in KV senza riga.
      await c.env.DB.prepare('INSERT OR IGNORE INTO photo_tombstones (storage_key, deleted_at, bytes) VALUES (?1, ?2, ?3)').bind(row.storage_key, nowIso(), row.bytes).run();
      c.waitUntil(purgeTombstones(c.env));
      throw new HttpError('not_found', NOT_FOUND);
    }
  }
  const used = await c.env.DB.prepare(`SELECT ${USED_BYTES_SQL} AS used`).first<{ used: number }>();
  return json({ photo: photoOut({ ...row, by_username: u.username }, u.id), storage: levelFor(used?.used ?? 0, limit) }, { status: prev ? 200 : 201 });
};

/** La foto, solo se posso leggere il ricordo a cui appartiene. Altrimenti «non trovata», come se non esistesse. */
const photoRow = async (c: Ctx, me: string): Promise<PhotoRow & { owner_id: string | null }> => {
  const id = c.params.id!;
  if (!UUID_RE.test(id)) throw new HttpError('not_found', 'Foto non trovata.');
  const row = await c.env.DB.prepare(`SELECT ph.*, e.owner_id FROM diary_photos ph JOIN diary_entries e ON e.id = ph.entry_id WHERE ph.id = ?2 AND ph.status = 'ready' AND ${canRead('?1')} AND NOT ${blockedSql('ph.created_by', '?1')}`)
    .bind(me, id)
    .first<PhotoRow & { owner_id: string | null }>();
  if (!row) throw new HttpError('not_found', 'Foto non trovata.');
  return row;
};

/**
 * Le foto escono solo da qui, dopo il controllo della sessione e dell'accesso al ricordo, a ogni richiesta:
 * non esistono indirizzi pubblici o permanenti. "private, no-cache": il browser può tenerne una copia ma deve chiedere
 * conferma a ogni uso, con il cookie; dopo un'uscita, una revoca o un abbandono la conferma fallisce e la copia non
 * viene mostrata.
 */
const getPhoto = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const row = await photoRow(c, u.id);
  const etag = `"${row.sha256}"`;
  const headers = new Headers({ ...API_HEADERS, 'Cache-Control': 'private, no-cache', Vary: 'Cookie', ETag: etag, 'Content-Type': row.mime, 'Content-Disposition': 'inline' });
  if (c.req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
  const body = await c.env.PHOTOS.get(row.storage_key, 'arrayBuffer');
  if (!body) {
    // KV propaga le scritture in qualche secondo (al massimo un minuto): la foto esiste, basta riprovare.
    throw new HttpError('unavailable', 'La foto sta arrivando: riprova tra qualche secondo.', { retryAfterSec: 3 });
  }
  headers.set('Content-Length', String(body.byteLength));
  return new Response(body, { status: 200, headers });
};

const deletePhoto = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const row = await photoRow(c, u.id);
  if (row.created_by !== u.id && row.owner_id !== u.id) throw new HttpError('forbidden', 'Puoi eliminare solo le foto che hai caricato tu.');
  await c.env.DB.prepare('DELETE FROM diary_photos WHERE id = ?1').bind(row.id).run();
  await purgeTombstones(c.env);
  return json({ ok: true });
};

// Le rotte con un nome fisso vanno prima di quelle con `:id`.
export const diaryRoutes: Route[] = [
  ['GET', '/api/diary', list],
  ['GET', '/api/diary/next-number', nextNumber],
  ['GET', '/api/diary/invites', invites],
  ['POST', '/api/diary', create],
  ['PUT', '/api/diary/:id', update],
  ['DELETE', '/api/diary/:id', remove],
  ['PUT', '/api/diary/:id/ratings', setRatings],
  ['PUT', '/api/diary/:id/people', setPeople],
  ['DELETE', '/api/diary/:id/people/me', leave],
  ['POST', '/api/diary/:id/invite', answerInvite(true)],
  ['DELETE', '/api/diary/:id/invite', answerInvite(false)],
  ['POST', '/api/diary/:id/photos', upload],
  ['GET', '/api/photos/:id', getPhoto],
  ['DELETE', '/api/photos/:id', deletePhoto],
];
