import { isEditor, requireMember } from '../lib/authz';
import { sha256Hex } from '../lib/crypto';
import { API_HEADERS, HttpError, UUID_RE, json, nowIso, readBytes, readJson } from '../lib/http';
import { MAX_PHOTO_BYTES, inspectImage } from '../lib/image';
import { MAX_PHOTOS_PER_ENTRY, USED_BYTES_SQL, dropStalePending, levelFor, limitBytes, purgeTombstones } from '../lib/photos';
import type { Ctx, Route } from '../lib/router';
import { DiaryEntryBody, RatingsBody, parse } from '../lib/validate';
import type { Env } from '../env';

interface EntryRow {
  id: string;
  number: number;
  recipe_id: string | null;
  custom_title: string | null;
  cooked_on: string | null;
  date_precision: string;
  participants: string;
  notes: string | null;
  changes: string | null;
  would_redo: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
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
}

// Per il browser il "percorso" di una foto è il suo identificativo: l'indirizzo è sempre /api/photos/<id>.
const photoOut = (p: PhotoRow) => ({ id: p.id, entryId: p.entry_id, path: p.id, width: p.width, height: p.height, bytes: p.bytes, caption: p.caption, createdBy: p.created_by, createdAt: p.created_at });

function entryOut(e: EntryRow, ratings: Array<{ participant: string; score: number }>, photos: PhotoRow[]) {
  return {
    id: e.id,
    number: e.number,
    recipeId: e.recipe_id,
    customTitle: e.custom_title,
    cookedOn: e.cooked_on,
    datePrecision: e.date_precision,
    participants: JSON.parse(e.participants) as string[],
    notes: e.notes,
    changes: e.changes,
    wouldRedo: e.would_redo,
    createdBy: e.created_by,
    createdAt: e.created_at,
    updatedAt: e.updated_at,
    ratings,
    photos: photos.map(photoOut),
  };
}

/** Tutto il diario in tre letture (voci, voti, foto), mai una per voce. */
async function loadEntries(env: Env, id?: string) {
  const where = id ? 'WHERE id = ?1' : '';
  const whereChild = id ? 'WHERE entry_id = ?1' : 'WHERE 1 = 1';
  const bind = (sql: string) => (id ? env.DB.prepare(sql).bind(id) : env.DB.prepare(sql));
  const [e, r, p] = await env.DB.batch([
    bind(`SELECT * FROM diary_entries ${where} ORDER BY number DESC`),
    bind(`SELECT entry_id, participant, score FROM diary_ratings ${whereChild} ORDER BY participant`),
    bind(`SELECT * FROM diary_photos ${whereChild} AND status = 'ready' ORDER BY created_at, id`),
  ]);
  const ratings = new Map<string, Array<{ participant: string; score: number }>>();
  for (const x of (r?.results ?? []) as Array<{ entry_id: string; participant: string; score: number }>) {
    if (!ratings.has(x.entry_id)) ratings.set(x.entry_id, []);
    ratings.get(x.entry_id)!.push({ participant: x.participant, score: x.score });
  }
  const photos = new Map<string, PhotoRow[]>();
  for (const x of (p?.results ?? []) as PhotoRow[]) {
    if (!photos.has(x.entry_id)) photos.set(x.entry_id, []);
    photos.get(x.entry_id)!.push(x);
  }
  return ((e?.results ?? []) as EntryRow[]).map((row) => entryOut(row, ratings.get(row.id) ?? [], photos.get(row.id) ?? []));
}

const entryId = (c: Ctx): string => {
  const id = c.params.id!;
  if (!UUID_RE.test(id)) throw new HttpError('invalid', 'Voce non valida.');
  return id;
};

const NUMBER_TAKEN = 'Questo numero di pastata è già usato.';
const numberTaken = (e: unknown) => e instanceof Error && /UNIQUE constraint failed: diary_entries\.number/.test(e.message);

const list = async (c: Ctx) => {
  await requireMember(c.env, c.req);
  return json(await loadEntries(c.env));
};

const nextNumber = async (c: Ctx) => {
  await requireMember(c.env, c.req);
  const row = await c.env.DB.prepare('SELECT coalesce(max(number), 0) + 1 AS n FROM diary_entries').first<{ n: number }>();
  return json({ number: row?.n ?? 1 });
};

const create = async (c: Ctx) => {
  const u = await requireMember(c.env, c.req);
  const b = parse(DiaryEntryBody, await readJson(c.req));
  const id = crypto.randomUUID();
  const now = nowIso();
  try {
    await c.env.DB.prepare(
      `INSERT INTO diary_entries (id, number, recipe_id, custom_title, cooked_on, date_precision, participants, notes, changes, would_redo, created_by, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)`,
    )
      .bind(id, b.number, b.recipeId, b.customTitle, b.cookedOn, b.datePrecision, JSON.stringify(b.participants), b.notes, b.changes, b.wouldRedo, u.id, now)
      .run();
  } catch (e) {
    if (numberTaken(e)) throw new HttpError('conflict', NUMBER_TAKEN);
    throw e;
  }
  return json((await loadEntries(c.env, id))[0], { status: 201 });
};

const update = async (c: Ctx) => {
  const u = await requireMember(c.env, c.req);
  const id = entryId(c);
  const b = parse(DiaryEntryBody, await readJson(c.req));
  try {
    // Il permesso è nella stessa istruzione che scrive: chi ha creato la voce, oppure collaboratori e proprietario.
    const res = await c.env.DB.prepare(
      `UPDATE diary_entries SET number = ?2, recipe_id = ?3, custom_title = ?4, cooked_on = ?5, date_precision = ?6, participants = ?7,
         notes = ?8, changes = ?9, would_redo = ?10, updated_at = ?11
       WHERE id = ?1 AND (?12 = 1 OR created_by = ?13)`,
    )
      .bind(id, b.number, b.recipeId, b.customTitle, b.cookedOn, b.datePrecision, JSON.stringify(b.participants), b.notes, b.changes, b.wouldRedo, nowIso(), isEditor(u) ? 1 : 0, u.id)
      .run();
    if (!res.meta.changes) {
      const exists = await c.env.DB.prepare('SELECT 1 FROM diary_entries WHERE id = ?1').bind(id).first();
      throw exists ? new HttpError('forbidden', 'Puoi modificare solo le voci che hai scritto tu.') : new HttpError('not_found', 'Voce non trovata.');
    }
  } catch (e) {
    if (numberTaken(e)) throw new HttpError('conflict', NUMBER_TAKEN);
    throw e;
  }
  return json((await loadEntries(c.env, id))[0]);
};

const remove = async (c: Ctx) => {
  const u = await requireMember(c.env, c.req);
  const id = entryId(c);
  // Le foto della voce spariscono con lei; le loro chiavi finiscono in photo_tombstones e vengono tolte da KV.
  const res = await c.env.DB.prepare('DELETE FROM diary_entries WHERE id = ?1 AND (?2 = 1 OR created_by = ?3)').bind(id, isEditor(u) ? 1 : 0, u.id).run();
  if (!res.meta.changes) {
    const exists = await c.env.DB.prepare('SELECT 1 FROM diary_entries WHERE id = ?1').bind(id).first();
    throw exists ? new HttpError('forbidden', 'Puoi eliminare solo le voci che hai scritto tu.') : new HttpError('not_found', 'Voce non trovata.');
  }
  c.waitUntil(purgeTombstones(c.env));
  return json({ ok: true });
};

/** Sostituisce i voti di una voce. Chi non è collaboratore o proprietario aggiunge voti e cambia solo quelli che ha messo lui. */
const setRatings = async (c: Ctx) => {
  const u = await requireMember(c.env, c.req);
  const id = entryId(c);
  const { ratings } = parse(RatingsBody, await readJson(c.req));
  const entry = await c.env.DB.prepare('SELECT 1 FROM diary_entries WHERE id = ?1').bind(id).first();
  if (!entry) throw new HttpError('not_found', 'Voce non trovata.');
  const cur = await c.env.DB.prepare('SELECT participant, score, created_by FROM diary_ratings WHERE entry_id = ?1').bind(id).all<{ participant: string; score: number; created_by: string | null }>();
  const existing = new Map(cur.results.map((r) => [r.participant, r]));
  const wanted = new Map(ratings.map((r) => [r.participant, r.score]));
  const editor = isEditor(u);
  const stmts: D1PreparedStatement[] = [];
  const now = nowIso();
  // Il permesso è ricontrollato dentro ogni istruzione: se nel frattempo un altro membro ha messo lo stesso voto,
  // chi non è collaboratore non lo sovrascrive e non lo cancella.
  for (const [participant, old] of existing) {
    if (wanted.get(participant) === old.score) continue;
    if (!editor && old.created_by !== u.id) throw new HttpError('forbidden', 'Puoi cambiare solo i voti che hai inserito tu.');
    if (!wanted.has(participant))
      stmts.push(c.env.DB.prepare('DELETE FROM diary_ratings WHERE entry_id = ?1 AND participant = ?2 AND (?3 = 1 OR created_by = ?4)').bind(id, participant, editor ? 1 : 0, u.id));
  }
  for (const [participant, score] of wanted) {
    const old = existing.get(participant);
    if (old?.score === score) continue;
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO diary_ratings (entry_id, participant, score, created_by, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT (entry_id, participant) DO UPDATE SET score = excluded.score, updated_at = excluded.updated_at
           WHERE ?6 = 1 OR diary_ratings.created_by = ?4`,
      ).bind(id, participant, score, u.id, now, editor ? 1 : 0),
    );
  }
  if (stmts.length) await c.env.DB.batch(stmts);
  return json({ ok: true });
};

/**
 * Caricamento di una foto (corpo = i byte già compressi dall'app).
 * 1. controllo dei byte veri (formato, dimensioni, niente metadati);
 * 2. prenotazione in D1: la stessa istruzione verifica spazio e numero di foto e inserisce la riga "pending",
 *    quindi due caricamenti simultanei non superano la soglia;
 * 3. scrittura in KV sotto una chiave nuova;
 * 4. la riga diventa "ready". Se KV fallisce la prenotazione viene tolta e l'app può riprovare.
 * L'identificativo lo sceglie l'app: riprovare lo stesso caricamento non crea doppioni.
 */
const upload = async (c: Ctx) => {
  const u = await requireMember(c.env, c.req);
  const entry = entryId(c);
  const id = c.url.searchParams.get('id') ?? crypto.randomUUID();
  if (!UUID_RE.test(id)) throw new HttpError('invalid', 'Identificativo della foto non valido.');
  const bytes = await readBytes(c.req, MAX_PHOTO_BYTES, 'Foto troppo grande: il limite è 500 KB dopo la compressione.');
  const info = inspectImage(bytes);
  const sha = await sha256Hex(bytes);
  const limit = limitBytes(c.env);

  const prev = await c.env.DB.prepare('SELECT * FROM diary_photos WHERE id = ?1').bind(id).first<PhotoRow>();
  let row: PhotoRow;
  if (prev) {
    // Nuovo tentativo dello stesso caricamento: stessi byte, stessa persona, stessa voce. Qualsiasi altra cosa è un conflitto.
    if (prev.sha256 !== sha || prev.created_by !== u.id || prev.entry_id !== entry) throw new HttpError('conflict', 'Questa foto esiste già.');
    row = prev;
  } else {
    const now = nowIso();
    const key = `photo/${crypto.randomUUID()}`;
    const res = await c.env.DB.prepare(
      `INSERT INTO diary_photos (id, entry_id, storage_key, mime, width, height, bytes, sha256, status, created_by, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'pending', ?9, ?10
        WHERE EXISTS (SELECT 1 FROM diary_entries WHERE id = ?2)
          AND ${USED_BYTES_SQL} + ?7 <= ?11
          AND (SELECT count(*) FROM diary_photos WHERE entry_id = ?2) < ?12`,
    )
      .bind(id, entry, key, info.mime, info.width, info.height, bytes.length, sha, u.id, now, limit, MAX_PHOTOS_PER_ENTRY)
      .run();
    if (!res.meta.changes) {
      const s = await c.env.DB.prepare(
        `SELECT (SELECT count(*) FROM diary_entries WHERE id = ?1) AS e, (SELECT count(*) FROM diary_photos WHERE entry_id = ?1) AS n,
                ${USED_BYTES_SQL} AS used`,
      )
        .bind(entry)
        .first<{ e: number; n: number; used: number }>();
      if (!s?.e) throw new HttpError('not_found', 'Voce non trovata.');
      c.waitUntil(dropStalePending(c.env));
      if (s.n >= MAX_PHOTOS_PER_ENTRY) throw new HttpError('quota', `Una pastata può avere al massimo ${MAX_PHOTOS_PER_ENTRY} foto.`);
      throw new HttpError('quota', 'Lo spazio per le foto è quasi finito: nuovi caricamenti sono sospesi. Fai un backup e libera spazio dal pannello.', { storage: 'blocked' });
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
    const done = await c.env.DB.prepare(`UPDATE diary_photos SET status = 'ready' WHERE id = ?1`).bind(id).run();
    if (!done.meta.changes) {
      // La voce (o la prenotazione) è stata eliminata mentre i byte salivano: non devono restare in KV senza riga.
      await c.env.DB.prepare('INSERT OR IGNORE INTO photo_tombstones (storage_key, deleted_at, bytes) VALUES (?1, ?2, ?3)').bind(row.storage_key, nowIso(), row.bytes).run();
      c.waitUntil(purgeTombstones(c.env));
      throw new HttpError('not_found', 'Voce non trovata.');
    }
  }
  const used = await c.env.DB.prepare(`SELECT ${USED_BYTES_SQL} AS used`).first<{ used: number }>();
  return json({ photo: photoOut(row), storage: levelFor(used?.used ?? 0, limit) }, { status: prev ? 200 : 201 });
};

const photoRow = async (c: Ctx): Promise<PhotoRow> => {
  const id = c.params.id!;
  if (!UUID_RE.test(id)) throw new HttpError('not_found', 'Foto non trovata.');
  const row = await c.env.DB.prepare(`SELECT * FROM diary_photos WHERE id = ?1 AND status = 'ready'`).bind(id).first<PhotoRow>();
  if (!row) throw new HttpError('not_found', 'Foto non trovata.');
  return row;
};

/**
 * Le foto escono solo da qui, dopo il controllo della sessione: non esistono indirizzi pubblici o permanenti.
 * "private, no-cache": il browser può tenerne una copia ma deve richiedere conferma a ogni uso, con il cookie;
 * dopo l'uscita la conferma fallisce e la copia non viene mostrata.
 */
const getPhoto = async (c: Ctx) => {
  await requireMember(c.env, c.req);
  const row = await photoRow(c);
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
  const u = await requireMember(c.env, c.req);
  const row = await photoRow(c);
  if (!isEditor(u) && row.created_by !== u.id) throw new HttpError('forbidden', 'Puoi eliminare solo le foto che hai caricato tu.');
  await c.env.DB.prepare('DELETE FROM diary_photos WHERE id = ?1').bind(row.id).run();
  await purgeTombstones(c.env);
  return json({ ok: true });
};

export const diaryRoutes: Route[] = [
  ['GET', '/api/diary', list],
  ['GET', '/api/diary/next-number', nextNumber],
  ['POST', '/api/diary', create],
  ['PUT', '/api/diary/:id', update],
  ['DELETE', '/api/diary/:id', remove],
  ['PUT', '/api/diary/:id/ratings', setRatings],
  ['POST', '/api/diary/:id/photos', upload],
  ['GET', '/api/photos/:id', getPhoto],
  ['DELETE', '/api/photos/:id', deletePhoto],
];
