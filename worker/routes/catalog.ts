import { RecipeSchema } from '../../src/domain/schema';
import { audit, isOwner, requireOwner } from '../lib/authz';
import { STATIC, countActive, writeRecipe } from '../lib/catalog';
import { API_HEADERS, HttpError, RECIPE_ID_RE, json, nowIso, readJson } from '../lib/http';
import { hitOrThrow } from '../lib/rate';
import type { Ctx, Route } from '../lib/router';
import { currentUser } from '../lib/session';
import { CollectionBody, DecisionBody, PRIVATE_SETTINGS, RecipeBody, SettingKey, parse } from '../lib/validate';
import { requireUser } from '../lib/authz';

/**
 * Pubblico: sono le stesse ricette che il sito mostra a chiunque, comprese quelle pubblicate da Seppia (`author`).
 * Bozze, racconti originali e riscritture stanno in un'altra tabella e da qui non passano mai.
 * Il sito ricorda l'ultima versione ricevuta: se non è cambiato nulla la risposta è vuota (304) e costa una riga letta.
 */
/**
 * Pubblico: lo stato di ogni ricetta che il database conosce (modifiche, archiviazioni, ricette di Seppia pubblicate).
 * Pensato per un catalogo che cresce senza un tetto:
 * - «è cambiato qualcosa?» (If-None-Match) costa la lettura di una sola riga, quante che siano le ricette;
 * - la risposta completa si compone accostando il JSON già salvato (il database accetta solo JSON valido in `data`),
 *   senza rileggerlo e riscriverlo ricetta per ricetta: il lavoro del Worker non cresce con la lunghezza dei testi.
 * L'etichetta si legge prima delle righe: se nel mezzo arriva una modifica, il client la riceve già e alla visita dopo
 * richiede l'elenco una volta di più. Mai il contrario (etichetta nuova su dati vecchi).
 */
const rows = async (c: Ctx) => {
  const rev = await c.env.DB.prepare('SELECT rev FROM catalog_rev WHERE id = 1').first<{ rev: number }>();
  const etag = `"${STATIC.version}-${Number(rev?.rev ?? 0)}"`;
  const headers = { ...API_HEADERS, ETag: etag };
  if (c.req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
  const res = await c.env.DB.prepare('SELECT id, status, origin, author, data, updated_at FROM recipes').all<{ id: string; status: string; origin: string; author: string; data: string | null; updated_at: string }>();
  const q = JSON.stringify;
  const body = `[${res.results.map((r) => `{"id":${q(r.id)},"status":${q(r.status)},"origin":${q(r.origin)},"author":${q(r.author)},"data":${r.data ?? 'null'},"updated_at":${q(r.updated_at)}}`).join(',')}]`;
  return new Response(body, { headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });
};

/** Pubblico: quante ricette sono attive e con quale versione del catalogo di base. Non esiste un numero massimo. */
const status = async (c: Ctx) => json({ active: await countActive(c.env), staticVersion: STATIC.version, staticActive: STATIC.activeIds.length });

const putRecipe = async (c: Ctx) => {
  const u = await requireOwner(c.env, c.req);
  const id = c.params.id!;
  if (!RECIPE_ID_RE.test(id)) throw new HttpError('invalid', 'Identificativo non valido.');
  const body = parse(RecipeBody, await readJson(c.req));
  let data: unknown | null = null;
  if (body.data) {
    // Stesso schema del sito: una ricetta che l'app non saprebbe mostrare non entra nel database.
    const parsed = RecipeSchema.safeParse({ ...body.data, id });
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      throw new HttpError('invalid', `Ricetta non valida${first?.path.length ? ` (${first.path.join('.')})` : ''}.`);
    }
    // Il badge di Seppia non si ottiene scrivendolo nei dati: le ricette personali nascono solo dalle sue rotte.
    if (parsed.data.personal) throw new HttpError('forbidden', 'Le ricette di Seppia si scrivono solo dalla sua sezione.');
    data = parsed.data;
  } else if (body.origin === 'custom' && body.status !== 'deleted') {
    throw new HttpError('invalid', 'Una ricetta nuova deve avere i suoi dati.');
  }
  await writeRecipe(c.env, { id, status: body.status, origin: body.origin, data }, u.id);
  await audit(c.env, u.id, `recipe.${body.status}`, id);
  return json({ ok: true });
};

const getSettings = async (c: Ctx) => {
  const u = await currentUser(c.env, c.req);
  const res = await c.env.DB.prepare('SELECT key, value FROM site_settings').all<{ key: string; value: string }>();
  const out: Record<string, unknown> = {};
  // Dedica e storia sono del regalo: le legge solo chi ha un ruolo nel ricettario (chi lo ha ricevuto e chi lo ha fatto).
  for (const r of res.results) if (u?.role || !PRIVATE_SETTINGS.has(r.key)) out[r.key] = JSON.parse(r.value) as unknown;
  return json(out);
};

const putSetting = async (c: Ctx) => {
  const u = await requireOwner(c.env, c.req);
  const key = parse(SettingKey, c.params.key);
  const body = (await readJson(c.req)) as { value?: unknown };
  if (body === null || typeof body !== 'object' || !('value' in body)) throw new HttpError('invalid', 'Manca il valore.');
  const value = JSON.stringify(body.value ?? null);
  if (value.length >= 32768) throw new HttpError('quota', 'Impostazione troppo grande.');
  await c.env.DB.prepare(
    `INSERT INTO site_settings (key, value, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
  )
    .bind(key, value, nowIso(), u.id)
    .run();
  return json({ ok: true });
};

/** Raccolte personali: ogni account ha le sue, e vede solo le sue. */
const listCollections = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const res = await c.env.DB.prepare('SELECT recipe_id, kind FROM collections WHERE user_id = ?1').bind(u.id).all<{ recipe_id: string; kind: string }>();
  return json(res.results.map((r) => ({ recipeId: r.recipe_id, kind: r.kind })));
};

/** Righe di raccolte (preferiti, da provare, cucinate) per account. */
export const MAX_COLLECTION_ROWS = 3000;

const putCollection = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const b = parse(CollectionBody, await readJson(c.req));
  await hitOrThrow(c.env, u.id, 'collection_put', 'Hai spostato tantissime ricette oggi. Riprendi domani.');
  if (b.on) {
    // Un tetto per account: nessuno riempie il database di preferiti (il catalogo intero ci sta molte volte).
    const res = await c.env.DB.prepare(
      `INSERT INTO collections (user_id, recipe_id, kind, created_at)
       SELECT ?1, ?2, ?3, ?4 WHERE (SELECT count(*) FROM collections WHERE user_id = ?1) < ?5 OR EXISTS (SELECT 1 FROM collections WHERE user_id = ?1 AND recipe_id = ?2 AND kind = ?3)
       ON CONFLICT DO NOTHING`,
    )
      .bind(u.id, b.recipeId, b.kind, nowIso(), MAX_COLLECTION_ROWS)
      .run();
    if (!res.meta.changes) {
      const there = await c.env.DB.prepare('SELECT 1 FROM collections WHERE user_id = ?1 AND recipe_id = ?2 AND kind = ?3').bind(u.id, b.recipeId, b.kind).first();
      if (!there) throw new HttpError('quota', 'Le tue raccolte sono piene: togli qualche ricetta prima di aggiungerne altre.');
    }
  } else {
    await c.env.DB.prepare('DELETE FROM collections WHERE user_id = ?1 AND recipe_id = ?2 AND kind = ?3').bind(u.id, b.recipeId, b.kind).run();
  }
  return json({ ok: true });
};

/** Pubblico senza le note: la pubblicazione mensile legge solo quali candidate sono approvate, e con quale impronta. */
const listDecisions = async (c: Ctx) => {
  const u = await currentUser(c.env, c.req);
  const owner = Boolean(u && isOwner(u));
  const res = await c.env.DB.prepare('SELECT candidate_id, hash, decision, decided_at, note FROM catalog_decisions ORDER BY decided_at').all<{ candidate_id: string; hash: string; decision: string; decided_at: string; note: string | null }>();
  return json(res.results.map((d) => ({ candidateId: d.candidate_id, hash: d.hash, decision: d.decision, decidedAt: d.decided_at, note: owner ? d.note : null })));
};

const putDecision = async (c: Ctx) => {
  const u = await requireOwner(c.env, c.req);
  const b = parse(DecisionBody, await readJson(c.req));
  await c.env.DB.prepare(
    `INSERT INTO catalog_decisions (candidate_id, hash, decision, decided_at, decided_by, note) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT (candidate_id, hash) DO UPDATE SET decision = excluded.decision, decided_at = excluded.decided_at,
       decided_by = excluded.decided_by, note = excluded.note`,
  )
    .bind(b.candidateId, b.hash, b.decision, nowIso(), u.id, b.note)
    .run();
  await audit(c.env, u.id, `candidate.${b.decision}`, b.candidateId);
  return json({ ok: true });
};

export const catalogRoutes: Route[] = [
  ['GET', '/api/catalog/rows', rows],
  ['GET', '/api/catalog/status', status],
  ['PUT', '/api/catalog/recipes/:id', putRecipe],
  ['GET', '/api/catalog/decisions', listDecisions],
  ['PUT', '/api/catalog/decisions', putDecision],
  ['GET', '/api/settings', getSettings],
  ['PUT', '/api/settings/:key', putSetting],
  ['GET', '/api/collections', listCollections],
  ['PUT', '/api/collections', putCollection],
];
