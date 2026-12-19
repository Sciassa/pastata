import { RecipeSchema } from '../../src/domain/schema';
import { audit, isOwner, requireOwner } from '../lib/authz';
import { STATIC, countActive, writeRecipe } from '../lib/catalog';
import { API_HEADERS, HttpError, RECIPE_ID_RE, json, nowIso, readJson } from '../lib/http';
import type { Ctx, Route } from '../lib/router';
import { currentUser } from '../lib/session';
import { CollectionBody, DecisionBody, PRIVATE_SETTINGS, RecipeBody, SettingKey, parse } from '../lib/validate';
import { requireMember } from '../lib/authz';

/**
 * Pubblico: sono le stesse ricette che il sito mostra a chiunque, comprese quelle pubblicate da Seppia (`author`).
 * Bozze, racconti originali e riscritture stanno in un'altra tabella e da qui non passano mai.
 * Il sito ricorda l'ultima versione ricevuta: se non è cambiato nulla la risposta è vuota (304) e costa una riga letta.
 */
const rows = async (c: Ctx) => {
  const [rev, res] = await c.env.DB.batch<Record<string, unknown>>([
    c.env.DB.prepare('SELECT rev FROM catalog_rev WHERE id = 1'),
    c.env.DB.prepare('SELECT id, status, origin, author, data, updated_at FROM recipes'),
  ]);
  const etag = `"${STATIC.version}-${Number((rev!.results[0] as { rev: number } | undefined)?.rev ?? 0)}"`;
  const headers = { ETag: etag };
  if (c.req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: { ...API_HEADERS, ...headers } });
  const list = res!.results as unknown as Array<{ id: string; status: string; origin: string; author: string; data: string | null; updated_at: string }>;
  return json(list.map((r) => ({ ...r, data: r.data ? (JSON.parse(r.data) as unknown) : null })), { headers });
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
  // Dedica e storia sono private: le leggono solo i membri.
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

const listCollections = async (c: Ctx) => {
  const u = await requireMember(c.env, c.req);
  const res = await c.env.DB.prepare('SELECT recipe_id, kind FROM collections WHERE user_id = ?1').bind(u.id).all<{ recipe_id: string; kind: string }>();
  return json(res.results.map((r) => ({ recipeId: r.recipe_id, kind: r.kind })));
};

const putCollection = async (c: Ctx) => {
  const u = await requireMember(c.env, c.req);
  const b = parse(CollectionBody, await readJson(c.req));
  if (b.on) {
    await c.env.DB.prepare('INSERT INTO collections (user_id, recipe_id, kind, created_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT DO NOTHING').bind(u.id, b.recipeId, b.kind, nowIso()).run();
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
