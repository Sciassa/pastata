/**
 * Le ricette di Seppia (M10): il quaderno privato e la pubblicazione.
 *
 * Ogni rotta passa da `requireSeppia` (worker/lib/authz.ts): vale solo per chi ha riscattato il regalo, non per il
 * ruolo di proprietario. Le bozze, il racconto originale e la riscrittura proposta stanno in `seppia_recipes` e non
 * escono da nessuna rotta pubblica; ciò che Seppia pubblica finisce in `recipes` con `author = 'seppia'`, e da lì il
 * sito lo mostra a tutti come ogni altra ricetta.
 *
 * Modifiche concorrenti (telefono e computer aperti insieme): ogni scrittura dichiara la revisione da cui parte
 * (`baseRev`). Se nel frattempo la ricetta è cambiata la risposta è un conflitto e non si sovrascrive nulla.
 */
import { EXAMPLE_ID, PERSONAL_NUMBER_BASE } from '../../src/domain/personal-example';
import { MAX_ORIGINAL_TEXT, PersonalDraftSchema, buildPersonal, draftFromRecipe, personalId, rewriteInputOf, type PersonalDraft } from '../../src/domain/personal';
import { REWRITE_LIMITS, STYLE_VERSION, checkRewrite, fallbackRewrite, type RewriteResult } from '../../src/domain/rewrite';
import { RecipeSchema, type Recipe } from '../../src/domain/schema';
import { z } from 'zod';
import { AI_DEFAULTS, aiConfig, callModel, estimateNeurons, type AiFailure } from '../lib/ai';
import { audit, requireSeppia } from '../lib/authz';
import { kindOf } from '../lib/catalog';
import { HttpError, RECIPE_ID_RE, json, nowIso, readJson } from '../lib/http';
import type { Ctx, Route } from '../lib/router';
import { parse } from '../lib/validate';
import type { Env } from '../env';

type State = 'draft' | 'published' | 'archived';

interface WorkRow {
  id: string;
  number: number;
  example: number;
  rev: number;
  draft: string | null;
  original_text: string;
  rewrite: string | null;
  created_at: string;
  updated_at: string;
  pub_status: 'active' | 'archived' | null;
  pub_data: string | null;
}

const SELECT = `SELECT s.id, s.number, s.example, s.rev, s.draft, s.original_text, s.rewrite, s.created_at, s.updated_at,
       r.status AS pub_status, r.data AS pub_data
  FROM seppia_recipes s
  LEFT JOIN recipes r ON r.id = s.id AND r.author = 'seppia' AND r.status <> 'deleted'
 WHERE s.deleted_at IS NULL`;

const stateOf = (row: Pick<WorkRow, 'pub_status'>): State => (row.pub_status === 'active' ? 'published' : row.pub_status === 'archived' ? 'archived' : 'draft');

const DraftBody = z.object({
  baseRev: z.number().int().min(1).optional(),
  draft: z.record(z.string(), z.unknown()),
  originalText: z.string().max(MAX_ORIGINAL_TEXT).default(''),
});
const RevBody = z.object({ baseRev: z.number().int().min(1) });
const StatusBody = z.object({ baseRev: z.number().int().min(1), status: z.enum(['active', 'archived', 'deleted']) });

function parseDraft(raw: unknown): PersonalDraft {
  const res = PersonalDraftSchema.safeParse(raw);
  if (!res.success) {
    const first = res.error.issues[0];
    throw new HttpError('invalid', `La bozza ha un dato che non va${first?.path.length ? ` (${first.path.join(' → ')})` : ''}.`);
  }
  return res.data;
}

const idOf = (c: Ctx): string => {
  const id = c.params.id!;
  if (!RECIPE_ID_RE.test(id)) throw new HttpError('invalid', 'Identificativo non valido.');
  return id;
};

async function load(env: Env, id: string): Promise<WorkRow> {
  const row = await env.DB.prepare(`${SELECT} AND s.id = ?1`).bind(id).first<WorkRow>();
  if (!row) throw new HttpError('not_found', 'Questa ricetta non c’è più.');
  return row;
}

function published(row: WorkRow): Recipe | null {
  if (!row.pub_data) return null;
  const res = RecipeSchema.safeParse({ ...(JSON.parse(row.pub_data) as object), id: row.id });
  return res.success ? res.data : null;
}

/** Ciò che l'editor riceve: la bozza in corso oppure, se non ce n'è una, la versione pubblicata pronta da modificare. */
function view(row: WorkRow) {
  const pub = published(row);
  const stored = row.draft ? PersonalDraftSchema.safeParse(JSON.parse(row.draft)) : null;
  return {
    id: row.id,
    number: row.number,
    example: row.example === 1,
    state: stateOf(row),
    rev: row.rev,
    /** C'è una modifica non ancora pubblicata. */
    pending: row.draft !== null,
    draft: stored?.success ? stored.data : pub ? draftFromRecipe(pub) : PersonalDraftSchema.parse({}),
    originalText: row.original_text,
    rewrite: row.rewrite ? (JSON.parse(row.rewrite) as unknown) : null,
    published: pub,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Risposta di conflitto: dice a che punto è la ricetta, senza cambiare nulla. */
async function conflict(env: Env, id: string): Promise<never> {
  const now = await env.DB.prepare('SELECT rev, updated_at, deleted_at FROM seppia_recipes WHERE id = ?1').bind(id).first<{ rev: number; updated_at: string; deleted_at: string | null }>();
  if (!now || now.deleted_at) throw new HttpError('not_found', 'Questa ricetta non c’è più.');
  throw new HttpError('conflict', 'Questa ricetta è stata modificata da un altro dispositivo. Ricarica per vedere l’ultima versione: qui non è stato sovrascritto nulla.', { rev: now.rev, updatedAt: now.updated_at });
}

const list = async (c: Ctx) => {
  await requireSeppia(c.env, c.req);
  const res = await c.env.DB.prepare(`${SELECT} ORDER BY s.updated_at DESC`).all<WorkRow>();
  return json(
    res.results.map((row) => {
      const title = (row.draft ? (JSON.parse(row.draft) as { title?: unknown }).title : undefined) ?? (row.pub_data ? (JSON.parse(row.pub_data) as { title?: unknown }).title : undefined);
      return { id: row.id, number: row.number, example: row.example === 1, state: stateOf(row), pending: row.draft !== null, rev: row.rev, title: typeof title === 'string' ? title : '', updatedAt: row.updated_at };
    }),
  );
};

const get = async (c: Ctx) => {
  await requireSeppia(c.env, c.req);
  return json(view(await load(c.env, idOf(c))));
};

const suffix = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');

const create = async (c: Ctx) => {
  const u = await requireSeppia(c.env, c.req);
  const body = parse(DraftBody, await readJson(c.req));
  const draft = parseDraft(body.draft);
  const now = nowIso();
  // L'identificativo lo sceglie il server e non può coincidere con quello di una ricetta del ricettario.
  for (let attempt = 0; attempt < 6; attempt++) {
    const id = personalId(draft.title, suffix());
    if (kindOf(id) !== 'custom' || id === EXAMPLE_ID) continue;
    const res = await c.env.DB.prepare(
      `INSERT INTO seppia_recipes (id, number, example, rev, draft, original_text, created_at, updated_at)
       SELECT ?1, max(coalesce((SELECT max(number) FROM seppia_recipes), 0), ?5) + 1, 0, 1, ?2, ?3, ?4, ?4
        WHERE NOT EXISTS (SELECT 1 FROM seppia_recipes WHERE id = ?1) AND NOT EXISTS (SELECT 1 FROM recipes WHERE id = ?1)`,
    )
      .bind(id, JSON.stringify(draft), body.originalText, now, PERSONAL_NUMBER_BASE)
      .run();
    if (res.meta.changes) {
      await audit(c.env, u.id, 'seppia.draft.create', id);
      return json(view(await load(c.env, id)), { status: 201 });
    }
  }
  throw new HttpError('unavailable', 'Non sono riuscito a creare la bozza: riprova.');
};

const save = async (c: Ctx) => {
  await requireSeppia(c.env, c.req);
  const id = idOf(c);
  const body = parse(DraftBody, await readJson(c.req));
  if (!body.baseRev) throw new HttpError('invalid', 'Manca la revisione di partenza.');
  const draft = parseDraft(body.draft);
  const res = await c.env.DB.prepare(
    `UPDATE seppia_recipes SET draft = ?2, original_text = ?3, rev = rev + 1, updated_at = ?4
      WHERE id = ?1 AND rev = ?5 AND deleted_at IS NULL`,
  )
    .bind(id, JSON.stringify(draft), body.originalText, nowIso(), body.baseRev)
    .run();
  if (!res.meta.changes) await conflict(c.env, id);
  return json(view(await load(c.env, id)));
};

/** Butta via le modifiche non pubblicate di una ricetta già pubblicata: resta la versione che tutti vedono. */
const discard = async (c: Ctx) => {
  const u = await requireSeppia(c.env, c.req);
  const id = idOf(c);
  const { baseRev } = parse(RevBody, await readJson(c.req));
  const row = await load(c.env, id);
  if (stateOf(row) === 'draft') throw new HttpError('invalid', 'Questa ricetta non è ancora pubblicata: per toglierla, eliminala.');
  const res = await c.env.DB.prepare('UPDATE seppia_recipes SET draft = NULL, rewrite = NULL, rev = rev + 1, updated_at = ?2 WHERE id = ?1 AND rev = ?3 AND deleted_at IS NULL')
    .bind(id, nowIso(), baseRev)
    .run();
  if (!res.meta.changes) await conflict(c.env, id);
  await audit(c.env, u.id, 'seppia.draft.discard', id);
  return json(view(await load(c.env, id)));
};

/**
 * Pubblica la bozza. Il server ricostruisce la ricetta da capo con le stesse regole dell'editor: ciò che manca blocca,
 * e nulla viene inventato per far tornare lo schema. La versione pubblicata prima resta visibile finché questa
 * richiesta non riesce per intero: le due scritture stanno nella stessa transazione e partono dalla stessa revisione.
 */
const publish = async (c: Ctx) => {
  const u = await requireSeppia(c.env, c.req);
  const id = idOf(c);
  const { baseRev } = parse(RevBody, await readJson(c.req));
  const row = await load(c.env, id);
  if (row.rev !== baseRev) await conflict(c.env, id);
  if (!row.draft) throw new HttpError('invalid', 'Non ci sono modifiche da pubblicare.');
  // La ricetta di esempio, una volta modificata e pubblicata da Seppia, è sua: smette di essere «di esempio».
  const built = buildPersonal(parseDraft(JSON.parse(row.draft)), { id, number: row.number, example: false, slug: published(row)?.slug });
  if (!built.recipe) throw new HttpError('invalid', 'Manca ancora qualcosa prima di pubblicare.', { issues: built.issues });
  const { id: _id, ...data } = built.recipe;
  void _id;
  const now = nowIso();
  const guard = '(SELECT rev FROM seppia_recipes WHERE id = ?1 AND deleted_at IS NULL) = ?2';
  const [written] = await c.env.DB.batch([
    // Una ricetta archiviata resta archiviata anche dopo una modifica: la si rimette nel ricettario con «Ripristina».
    c.env.DB.prepare(
      `INSERT INTO recipes (id, status, origin, author, data, updated_at, updated_by)
       SELECT ?1, 'active', 'custom', 'seppia', ?3, ?4, ?5 WHERE ${guard}
       ON CONFLICT (id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by,
          status = CASE WHEN recipes.status = 'archived' THEN 'archived' ELSE 'active' END
        WHERE recipes.author = 'seppia'`,
    ).bind(id, baseRev, JSON.stringify(data), now, u.id),
    c.env.DB.prepare(`UPDATE seppia_recipes SET draft = NULL, rewrite = NULL, example = 0, rev = rev + 1, updated_at = ?3 WHERE id = ?1 AND rev = ?2 AND deleted_at IS NULL`).bind(id, baseRev, now),
  ]);
  if (!written!.meta.changes) await conflict(c.env, id);
  await audit(c.env, u.id, 'seppia.publish', id);
  return json({ ...view(await load(c.env, id)), warnings: built.warnings });
};

/** Archivia, ripristina o elimina. L'eliminazione è definitiva: restano solo il numero (mai riusato) e una riga vuota. */
const setStatus = async (c: Ctx) => {
  const u = await requireSeppia(c.env, c.req);
  const id = idOf(c);
  const { baseRev, status } = parse(StatusBody, await readJson(c.req));
  const row = await load(c.env, id);
  if (row.rev !== baseRev) await conflict(c.env, id);
  const now = nowIso();
  const guard = '(SELECT rev FROM seppia_recipes WHERE id = ?1 AND deleted_at IS NULL) = ?2';
  if (status === 'deleted') {
    const [, gone] = await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE recipes SET status = 'deleted', data = NULL, updated_at = ?3, updated_by = ?4 WHERE id = ?1 AND author = 'seppia' AND ${guard}`).bind(id, baseRev, now, u.id),
      c.env.DB.prepare(`UPDATE seppia_recipes SET deleted_at = ?3, draft = NULL, rewrite = NULL, original_text = '', rev = rev + 1, updated_at = ?3 WHERE id = ?1 AND rev = ?2 AND deleted_at IS NULL`).bind(id, baseRev, now),
    ]);
    if (!gone!.meta.changes) await conflict(c.env, id);
    await audit(c.env, u.id, 'seppia.delete', id);
    return json({ ok: true, deleted: true });
  }
  if (stateOf(row) === 'draft') throw new HttpError('invalid', 'Questa ricetta non è ancora pubblicata.');
  const [changed] = await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE recipes SET status = ?3, updated_at = ?4, updated_by = ?5 WHERE id = ?1 AND author = 'seppia' AND status IN ('active', 'archived') AND ${guard}`).bind(id, baseRev, status, now, u.id),
    c.env.DB.prepare('UPDATE seppia_recipes SET rev = rev + 1, updated_at = ?3 WHERE id = ?1 AND rev = ?2 AND deleted_at IS NULL').bind(id, baseRev, now),
  ]);
  if (!changed!.meta.changes) await conflict(c.env, id);
  await audit(c.env, u.id, status === 'archived' ? 'seppia.archive' : 'seppia.restore', id);
  return json(view(await load(c.env, id)));
};

// ---------------------------------------------------------------------------------------------------------------
// Riscrittura del procedimento
// ---------------------------------------------------------------------------------------------------------------

const RewriteBody = z.object({
  id: z.string().regex(RECIPE_ID_RE),
  text: z.string().max(REWRITE_LIMITS.maxInputChars),
  /** «Riprova»: chiede una riscrittura nuova anche se il racconto non è cambiato. */
  retry: z.boolean().default(false),
});

/** Perché oggi si usa il ripiego: sempre detto a Seppia, mai fatto passare per una riscrittura dell'AI. */
type Paused = 'off' | 'limit' | AiFailure;

const sha256 = async (text: string): Promise<string> =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, '0')).join('');

const today = (now: string) => now.slice(0, 10);

async function usage(env: Env, day: string) {
  const row = await env.DB.prepare('SELECT requests, succeeded, failed, prompt_tokens, completion_tokens, neurons FROM ai_usage WHERE day = ?1')
    .bind(day)
    .first<{ requests: number; succeeded: number; failed: number; prompt_tokens: number; completion_tokens: number; neurons: number }>();
  return row ?? { requests: 0, succeeded: 0, failed: 0, prompt_tokens: 0, completion_tokens: 0, neurons: 0 };
}

/**
 * POST /api/seppia/recipes/rewrite — «Riscrivi in stile PASTATA?!».
 *
 * Editor → questa rotta → verifica che sia Seppia → validazione → limiti → Workers AI → controlli deterministici →
 * anteprima. Qui non si pubblica e non si tocca la bozza: la proposta viene solo conservata accanto alla ricetta,
 * e la decisione di usarla resta a Seppia. L'AI si chiama soltanto da qui, e soltanto su sua richiesta esplicita.
 */
const rewrite = async (c: Ctx) => {
  await requireSeppia(c.env, c.req);
  const body = parse(RewriteBody, await readJson(c.req));
  const text = body.text.trim();
  if (text.length < REWRITE_LIMITS.minInputChars) throw new HttpError('invalid', 'Racconta almeno un paio di passaggi prima di riscrivere.');
  const row = await load(c.env, body.id);
  // Ciò che il modello riceve viene dalla bozza salvata sul server, non da ciò che il browser dichiara in quel momento.
  const input = rewriteInputOf(view(row).draft, text);
  const cfg = aiConfig(c.env);
  const now = nowIso();
  const day = today(now);
  const inputHash = await sha256(JSON.stringify([STYLE_VERSION, cfg.enabled ? cfg.model : 'fallback', input]));

  const respond = async (result: RewriteResult, extra: { cached: boolean; paused: Paused | null }) => {
    const u = await usage(c.env, day);
    return json({ result, inputHash, model: result.engine === 'ai' ? cfg.model : null, styleVersion: STYLE_VERSION, ...extra, today: { requests: u.requests, limit: cfg.dailyRequests } });
  };
  const store = (result: RewriteResult) =>
    c.env.DB.prepare('UPDATE seppia_recipes SET rewrite = ?2 WHERE id = ?1 AND deleted_at IS NULL')
      .bind(body.id, JSON.stringify({ inputHash, at: now, model: result.engine === 'ai' ? cfg.model : null, styleVersion: STYLE_VERSION, result }))
      .run();
  const fallback = async (paused: Paused) => {
    const result = fallbackRewrite(input);
    await store(result);
    return respond(result, { cached: false, paused });
  };

  if (!cfg.enabled) return fallback('off');
  // Stessa richiesta di prima: si restituisce la proposta dell'AI già pronta, senza consumare nulla.
  if (!body.retry && row.rewrite) {
    const prev = JSON.parse(row.rewrite) as { inputHash?: string; result?: RewriteResult };
    if (prev.inputHash === inputHash && prev.result?.engine === 'ai') return respond(prev.result, { cached: true, paused: null });
  }

  // Limiti, in una sola istruzione: richieste simultanee o un doppio tocco non li superano.
  const gate = await c.env.DB.prepare(
    `INSERT INTO ai_usage (day, requests, last_at, busy_until) VALUES (?1, 1, ?2, ?3)
     ON CONFLICT (day) DO UPDATE SET requests = requests + 1, last_at = excluded.last_at, busy_until = excluded.busy_until
      WHERE ai_usage.requests < ?4 AND ai_usage.neurons < ?5
        AND (ai_usage.busy_until IS NULL OR ai_usage.busy_until <= ?2)
        AND (ai_usage.last_at IS NULL OR ai_usage.last_at <= ?6)`,
  )
    .bind(day, now, new Date(Date.parse(now) + AI_DEFAULTS.busyMs).toISOString(), cfg.dailyRequests, cfg.dailyNeurons, new Date(Date.parse(now) - AI_DEFAULTS.minIntervalMs).toISOString())
    .run();
  if (!gate.meta.changes) {
    const u = await c.env.DB.prepare('SELECT requests, neurons, busy_until FROM ai_usage WHERE day = ?1').bind(day).first<{ requests: number; neurons: number; busy_until: string | null }>();
    if (u && (u.requests >= cfg.dailyRequests || u.neurons >= cfg.dailyNeurons)) return fallback('limit');
    if (u?.busy_until && u.busy_until > now) throw new HttpError('conflict', 'Sto già riscrivendo: aspetta che finisca.', { reason: 'busy' });
    throw new HttpError('rate_limited', 'Un attimo: aspetta qualche secondo prima di riprovare.', { retryAfterSec: Math.ceil(AI_DEFAULTS.minIntervalMs / 1000) });
  }

  const call = await callModel(c.env, cfg, input);
  const neurons = estimateNeurons(cfg.info, call.promptTokens, call.completionTokens) ?? 0;
  await c.env.DB.prepare(
    `UPDATE ai_usage SET busy_until = NULL, succeeded = succeeded + ?2, failed = failed + ?3,
            prompt_tokens = prompt_tokens + ?4, completion_tokens = completion_tokens + ?5, neurons = neurons + ?6 WHERE day = ?1`,
  )
    .bind(day, call.output ? 1 : 0, call.output ? 0 : 1, call.promptTokens, call.completionTokens, neurons)
    .run();
  if (!call.output) return fallback(call.failure ?? 'error');
  const result = checkRewrite(input, call.output);
  await store(result);
  return respond(result, { cached: false, paused: null });
};

/** Stato dell'aiutante e consumo degli ultimi giorni: solo numeri. */
const aiStatus = async (c: Ctx) => {
  await requireSeppia(c.env, c.req);
  const cfg = aiConfig(c.env);
  const days = await c.env.DB.prepare('SELECT day, requests, succeeded, failed, prompt_tokens, completion_tokens, neurons FROM ai_usage ORDER BY day DESC LIMIT 30').all();
  const u = await usage(c.env, today(nowIso()));
  return json({
    enabled: cfg.enabled,
    reason: cfg.reason,
    model: cfg.enabled ? cfg.model : null,
    styleVersion: STYLE_VERSION,
    limits: { ...REWRITE_LIMITS, dailyRequests: cfg.dailyRequests, dailyNeurons: cfg.dailyNeurons },
    today: { requests: u.requests, neurons: Math.round(u.neurons * 10) / 10 },
    days: days.results,
  });
};

export const seppiaRoutes: Route[] = [
  ['GET', '/api/seppia/ai', aiStatus],
  ['POST', '/api/seppia/recipes/rewrite', rewrite],
  ['GET', '/api/seppia/recipes', list],
  ['POST', '/api/seppia/recipes', create],
  ['GET', '/api/seppia/recipes/:id', get],
  ['PUT', '/api/seppia/recipes/:id', save],
  ['POST', '/api/seppia/recipes/:id/publish', publish],
  ['POST', '/api/seppia/recipes/:id/discard', discard],
  ['POST', '/api/seppia/recipes/:id/status', setStatus],
];
