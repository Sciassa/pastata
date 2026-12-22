import { neutralExample } from '../../src/domain/example-text';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { bootstrapOwner, createHarness, joinAs, type Browser, type Harness, newGift, redeemGift } from './harness';
import { EXAMPLE_DATE, EXAMPLE_DRAFT, EXAMPLE_ID, EXAMPLE_NUMBER, exampleRecipe } from '../../src/domain/personal-example';
import { PersonalDraftSchema, type PersonalDraft } from '../../src/domain/personal';
import { RecipeSchema } from '../../src/domain/schema';
import { reconcile, type RecipeRow } from '../../src/domain/reconcile';
import { candidatesSql, planRelink, relinkSql, type Candidate } from '../../scripts/lib/relink';
import { STATIC } from '../lib/catalog';

let h: Harness;
let pietro: Browser;
const all: Harness[] = [];
beforeEach(async () => {
  h = await createHarness();
  all.push(h);
  pietro = await bootstrapOwner(h);
});
afterAll(async () => {
  for (const x of all) await x.dispose();
});

type View = { id: string; number: number; example: boolean; state: 'draft' | 'published' | 'archived'; rev: number; pending: boolean; draft: PersonalDraft; originalText: string; published: { title: string; personal?: { example: boolean } } | null };
type Err = { error?: { code: string; message: string; issues?: Array<{ where: string; message: string }>; rev?: number } };

/** Seppia è chi riscatta il codice regalo: entra con Google e scarta il regalo. */
async function gift(account = 'prova-seppia'): Promise<Browser> {
  const code = await newGift(h, pietro);
  const b = h.browser();
  await b.login(account);
  expect((await redeemGift(b, code)).status).toBe(200);
  return b;
}
const me = async (b: Browser) => (await b.json<{ role: string | null; seppia: boolean; user: { id: string } | null }>('/api/me')).body;
const publicRows = async () => (await h.browser().json<RecipeRow[]>('/api/catalog/rows')).body;
const draft = (over: Partial<PersonalDraft> = {}): PersonalDraft => PersonalDraftSchema.parse({ ...EXAMPLE_DRAFT, title: 'Penne al sugo della domenica', description: 'Il sugo che faccio quando ho tempo.', ...over });
const create = (b: Browser, d: unknown = draft(), originalText = 'prima faccio il soffritto poi metto la passata') => b.json<View & Err>('/api/seppia/recipes', { method: 'POST', json: { draft: d, originalText } });
const get = (b: Browser, id: string) => b.json<View & Err>(`/api/seppia/recipes/${id}`);
const save = (b: Browser, id: string, baseRev: number, d: unknown, originalText = '') => b.json<View & Err>(`/api/seppia/recipes/${id}`, { method: 'PUT', json: { baseRev, draft: d, originalText } });
const publish = (b: Browser, id: string, baseRev: number) => b.json<View & Err>(`/api/seppia/recipes/${id}/publish`, { method: 'POST', json: { baseRev } });
const setStatus = (b: Browser, id: string, baseRev: number, status: string) => b.json<View & Err & { deleted?: boolean }>(`/api/seppia/recipes/${id}/status`, { method: 'POST', json: { baseRev, status } });

/** Tutte le rotte delle ricette personali, per provare ogni ruolo contro ognuna. */
const ROUTES: Array<[string, string, unknown?]> = [
  ['GET', '/api/seppia/recipes'],
  ['POST', '/api/seppia/recipes', { draft: {}, originalText: '' }],
  ['GET', `/api/seppia/recipes/${EXAMPLE_ID}`],
  ['PUT', `/api/seppia/recipes/${EXAMPLE_ID}`, { baseRev: 1, draft: {}, originalText: '' }],
  ['POST', `/api/seppia/recipes/${EXAMPLE_ID}/publish`, { baseRev: 1 }],
  ['POST', `/api/seppia/recipes/${EXAMPLE_ID}/discard`, { baseRev: 1 }],
  ['POST', `/api/seppia/recipes/${EXAMPLE_ID}/status`, { baseRev: 1, status: 'deleted' }],
  ['POST', '/api/seppia/recipes/rewrite', { id: EXAMPLE_ID, text: 'taglio l’aglio e lo metto in padella con l’olio poi butto la pasta' }],
  ['GET', '/api/seppia/ai'],
];
const tryAll = async (b: Browser) => {
  const out: number[] = [];
  for (const [method, path, body] of ROUTES) out.push((await b.json(path, { method, ...(body === undefined ? {} : { json: body }) })).status);
  return out;
};

describe('la ricetta di esempio', () => {
  it('la migrazione inserisce esattamente la ricetta definita nel codice, valida per lo schema del sito', async () => {
    const row = await h.env.DB.prepare('SELECT status, origin, author, data, updated_at, updated_by FROM recipes WHERE id = ?1').bind(EXAMPLE_ID).first<{ status: string; origin: string; author: string; data: string; updated_at: string; updated_by: string | null }>();
    expect(row).toMatchObject({ status: 'active', origin: 'custom', author: 'seppia', updated_at: EXAMPLE_DATE, updated_by: null });
    const stored = RecipeSchema.parse({ ...(JSON.parse(row!.data) as object), id: EXAMPLE_ID });
    // Nel database restano le frasi della migrazione, che non si riscrive; chi legge vede il testo neutro.
    expect(row!.data).toContain('Pietro');
    const shown = neutralExample(stored);
    expect(shown).toEqual(exampleRecipe());
    expect(JSON.stringify(shown)).not.toMatch(/Pietro|il tuo ricettario/);
    expect(neutralExample({ ...stored, description: 'La mia', personal: { ...stored.personal!, notes: 'Le mie' } })).toMatchObject({ description: 'La mia', personal: { notes: 'Le mie' } });
    expect(stored.personal).toMatchObject({ by: 'seppia', example: true });
    expect(stored.source).toBeUndefined();
    expect(stored.audit).toBeUndefined();
    expect(shown.description).toBe('Il classico di mezzanotte, pronto nel tempo di cottura della pasta.');
    const work = await h.env.DB.prepare('SELECT number, example, rev, draft, original_text FROM seppia_recipes WHERE id = ?1').bind(EXAMPLE_ID).first();
    expect(work).toEqual({ number: EXAMPLE_NUMBER, example: 1, rev: 1, draft: null, original_text: '' });
  });

  it('non è nel catalogo di base: il suo identificativo non è tra le ricette statiche', () => {
    expect([...STATIC.activeIds, ...STATIC.archivedIds]).not.toContain(EXAMPLE_ID);
    const catalog = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'data', 'recipes.json'), 'utf8')) as { recipes: Array<{ id: string; personal?: unknown }> };
    expect(catalog.recipes.some((r) => r.id === EXAMPLE_ID || r.personal)).toBe(false);
  });

  it('è pubblica dal primo momento, con il badge deciso dal server, e nessuno può ancora modificarla', async () => {
    const rows = await publicRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: EXAMPLE_ID, status: 'active', origin: 'custom', author: 'seppia' });
    const shown = reconcile([], rows).recipes;
    expect(shown[0]!.personal?.example).toBe(true);
    // prima del riscatto nessun account ha i poteri di Seppia, nemmeno il proprietario iniziale
    expect(await me(pietro)).toMatchObject({ role: 'owner', seppia: false });
    expect(new Set(await tryAll(pietro))).toEqual(new Set([403]));
  });

  it('dopo il riscatto Seppia la modifica e la pubblica: resta sua, smette di essere «di esempio»', async () => {
    const seppia = await gift();
    const first = (await get(seppia, EXAMPLE_ID)).body;
    expect(first).toMatchObject({ state: 'published', example: true, pending: false, rev: 1 });
    expect(first.draft.title).toBe(EXAMPLE_DRAFT.title);
    const saved = await save(seppia, EXAMPLE_ID, 1, { ...first.draft, title: 'Aglio e olio come piace a me', description: 'Con più peperoncino.' });
    expect(saved.body).toMatchObject({ rev: 2, pending: true });
    // finché non pubblica, tutti vedono ancora la versione di prima
    expect(((await publicRows())[0]!.data as { title: string }).title).toBe(EXAMPLE_DRAFT.title);
    const done = await publish(seppia, EXAMPLE_ID, 2);
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ state: 'published', pending: false, example: false, rev: 3 });
    const row = (await publicRows())[0]!;
    expect(row.data).toMatchObject({ title: 'Aglio e olio come piace a me', number: EXAMPLE_NUMBER, personal: { by: 'seppia', example: false } });
  });

  it('eliminata da Seppia non torna più: né dal sito, né riapplicando la migrazione', async () => {
    const seppia = await gift();
    const res = await setStatus(seppia, EXAMPLE_ID, 1, 'deleted');
    expect(res.body).toEqual({ ok: true, deleted: true });
    const rows = await publicRows();
    expect(rows).toEqual([expect.objectContaining({ id: EXAMPLE_ID, status: 'deleted', data: null })]);
    expect(reconcile([], rows).recipes).toEqual([]);
    expect((await seppia.json<unknown[]>('/api/seppia/recipes')).body).toEqual([]);
    expect((await get(seppia, EXAMPLE_ID)).status).toBe(404);
    // le due istruzioni di inserimento della migrazione, rieseguite, non la ricreano
    const sql = readFileSync(join(import.meta.dirname, '..', 'migrations', '0004_seppia.sql'), 'utf8');
    const inserts = sql.split(/\n\n/).filter((b) => b.startsWith('INSERT OR IGNORE'));
    expect(inserts).toHaveLength(2);
    for (const q of inserts) await h.env.DB.prepare(q.replace(/;\s*$/, '')).run();
    expect((await publicRows())[0]).toMatchObject({ status: 'deleted', data: null });
    expect((await h.env.DB.prepare('SELECT deleted_at IS NOT NULL AS gone, draft, original_text FROM seppia_recipes WHERE id = ?1').bind(EXAMPLE_ID).first())).toEqual({ gone: 1, draft: null, original_text: '' });
  });
});

describe('solo Seppia: ogni rotta contro ogni tipo di account', () => {
  it('senza accesso: 401 su tutto', async () => {
    expect(new Set(await tryAll(h.browser()))).toEqual(new Set([401]));
  });

  it('account Google non invitato, membro, collaboratore, proprietario iniziale: 403 su tutto, prima e dopo il riscatto', async () => {
    const estraneo = h.browser();
    await estraneo.login('prova-estraneo');
    const amica = await joinAs(h, pietro, 'prova-amica', 'collaborator');
    for (const b of [estraneo, amica, pietro]) expect(new Set(await tryAll(b)), 'prima del riscatto').toEqual(new Set([403]));
    await gift();
    // dopo il riscatto Pietro è un collaboratore qualunque
    expect(await me(pietro)).toMatchObject({ role: 'collaborator', seppia: false });
    for (const b of [estraneo, amica, pietro]) expect(new Set(await tryAll(b)), 'dopo il riscatto').toEqual(new Set([403]));
    // e nulla è stato toccato
    expect(await h.env.DB.prepare('SELECT rev, deleted_at FROM seppia_recipes WHERE id = ?1').bind(EXAMPLE_ID).first()).toEqual({ rev: 1, deleted_at: null });
  });

  it('un altro proprietario nominato da Seppia non diventa Seppia', async () => {
    const seppia = await gift();
    expect(await me(seppia)).toMatchObject({ role: 'owner', seppia: true });
    const amica = await joinAs(h, seppia, 'prova-amica', 'owner');
    expect(await me(amica)).toMatchObject({ role: 'owner', seppia: false });
    expect(new Set(await tryAll(amica))).toEqual(new Set([403]));
    // nemmeno se Seppia perde il ruolo di proprietario: l'identità viene dal regalo, non dal ruolo
    const sid = (await me(seppia)).user!.id;
    await h.env.DB.prepare(`UPDATE members SET role = 'member' WHERE user_id = ?1`).bind(sid).run();
    expect(await me(seppia)).toMatchObject({ role: 'member', seppia: true });
    expect((await seppia.json('/api/seppia/recipes')).status).toBe(200);
    expect(new Set(await tryAll(amica))).toEqual(new Set([403]));
  });

  it('nessun dato del browser fa credere di essere Seppia', async () => {
    await gift();
    const sid = (await h.env.DB.prepare('SELECT redeemed_by FROM gift_codes WHERE redeemed_at IS NOT NULL').first<{ redeemed_by: string }>())!.redeemed_by;
    const res = await pietro.fetch('/api/seppia/recipes', { headers: { 'x-user-id': sid, 'x-seppia': '1', 'x-role': 'owner' } });
    expect(res.status).toBe(403);
    const forged = await pietro.json('/api/seppia/recipes', { method: 'POST', json: { draft: {}, originalText: '', seppia: true, userId: sid, redeemedBy: sid } });
    expect(forged.status).toBe(403);
  });

  it('le rotte generiche del catalogo non modificano una ricetta di Seppia e non regalano il badge', async () => {
    const seppia = await gift();
    const amica = await joinAs(h, seppia, 'prova-amica', 'owner');
    const put = (b: Browser, id: string, body: unknown) => b.json<Err>(`/api/catalog/recipes/${id}`, { method: 'PUT', json: body });
    const before = await publicRows();
    const mine = exampleRecipe();
    // un altro proprietario prova a riscriverla, archiviarla, eliminarla
    for (const body of [
      { status: 'active', origin: 'custom', data: { ...mine, title: 'Riscritta da un altro' } },
      { status: 'archived', origin: 'custom', data: mine },
      { status: 'deleted', origin: 'custom', data: null },
    ])
      expect((await put(amica, EXAMPLE_ID, body)).status).toBe(403);
    // …anche fingendo che sia una ricetta del ricettario, con una fonte inventata
    const fake = { ...mine, personal: undefined, source: { url: 'https://example.test/r', platform: 'website', domain: 'example.test', publication: 'X', author: 'X', authorKey: 'x', verification: 'owner', contentBasis: 'owner', verifiedAt: '2026-12-19', evidence: '' }, pairing: { wine: { style: 'a', why: 'b' }, beer: { style: 'a', why: 'b' }, soft: { style: 'a', why: 'b' } } };
    expect((await put(amica, EXAMPLE_ID, { status: 'active', origin: 'custom', data: fake })).status).toBe(403);
    expect(await publicRows()).toEqual(before);
    // un proprietario prova a darsi il badge su una ricetta nuova: rifiutato; e Seppia stessa da qui non passa
    expect((await put(amica, 'finta-di-seppia', { status: 'active', origin: 'custom', data: { ...mine, id: 'finta-di-seppia', slug: 'finta-di-seppia' } })).status).toBe(403);
    expect((await put(seppia, 'finta-di-seppia', { status: 'active', origin: 'custom', data: { ...mine, id: 'finta-di-seppia', slug: 'finta-di-seppia' } })).status).toBe(403);
    expect(await publicRows()).toEqual(before);
    // una riga scritta a mano nel database con il campo «personal» ma senza la colonna del server non ottiene il badge
    await h.env.DB.prepare(`INSERT INTO recipes (id, status, origin, data, updated_at) VALUES ('scritta-a-mano', 'active', 'custom', ?1, 'now')`).bind(JSON.stringify({ ...mine, slug: 'scritta-a-mano' })).run();
    const shown = reconcile([], await publicRows());
    expect(shown.recipes.map((r) => r.id)).toEqual([EXAMPLE_ID]);
    expect(shown.invalid).toEqual(['scritta-a-mano']);
  });

  it('se Seppia cancella il proprio account nessuno eredita i suoi poteri; le ricette pubblicate restano', async () => {
    const seppia = await gift();
    const amica = await joinAs(h, seppia, 'prova-amica', 'owner');
    expect((await seppia.json('/api/me', { method: 'DELETE' })).status).toBeLessThan(300);
    expect(await me(amica)).toMatchObject({ seppia: false });
    expect(new Set(await tryAll(amica))).toEqual(new Set([403]));
    expect((await publicRows())[0]).toMatchObject({ id: EXAMPLE_ID, status: 'active', author: 'seppia' });
  });
});

describe('recupero dell’account Google', () => {
  it('profilo ricollegato dopo la sostituzione delle credenziali: Seppia resta Seppia e ritrova bozze e ricette', async () => {
    const seppia = await gift();
    const made = (await create(seppia)).body;
    await publish(seppia, made.id, 1);
    const pending = (await create(seppia, draft({ title: 'Bozza segreta' }), 'racconto privato')).body;
    // Google restituisce un identificativo diverso: nasce un profilo vuoto, che NON è Seppia
    const lost = h.browser();
    await lost.login({ sub: 'sub-nuovo-di-seppia', email: 'seppia@example.test', name: 'Seppia (prova)' });
    expect(await me(lost)).toMatchObject({ role: null, seppia: false });
    expect(new Set(await tryAll(lost))).toEqual(new Set([403]));
    // account:relink rimette l'identificativo nuovo sul profilo di prima
    const cand = (await h.env.DB.prepare(candidatesSql('seppia@example.test')).all<Candidate>()).results;
    const plan = planRelink(cand);
    if (!plan.ok) throw new Error(plan.reason);
    for (const q of relinkSql(plan.old, plan.fresh, new Date().toISOString())) await h.env.DB.prepare(q).run();
    const back = h.browser();
    await back.login({ sub: 'sub-nuovo-di-seppia', email: 'seppia@example.test', name: 'Seppia (prova)' });
    expect(await me(back)).toMatchObject({ role: 'owner', seppia: true });
    const list = (await back.json<Array<{ id: string; state: string }>>('/api/seppia/recipes')).body;
    expect(list.map((r) => [r.id, r.state]).sort()).toEqual([[EXAMPLE_ID, 'published'], [made.id, 'published'], [pending.id, 'draft']].sort());
    expect((await get(back, pending.id)).body.originalText).toBe('racconto privato');
    expect((await save(back, pending.id, 1, draft({ title: 'Bozza ritrovata' }))).status).toBe(200);
    // il vecchio accesso è stato chiuso
    expect((await seppia.json('/api/seppia/recipes')).status).toBe(401);
  });

  it('account Google del tutto diverso: dal sito non si diventa Seppia; il riscatto lo sposta solo chi gestisce il database, con il comando documentato', async () => {
    const seppia = await gift();
    const made = (await create(seppia)).body;
    await publish(seppia, made.id, 1);
    const pending = (await create(seppia, draft({ title: 'Bozza da non perdere' }), 'racconto privato')).body;
    const other = h.browser();
    await other.login({ sub: 'sub-di-un-altro-account', email: 'seppia.nuova@example.test', name: 'Seppia (account nuovo)' });
    expect(await me(other)).toMatchObject({ seppia: false });
    expect(new Set(await tryAll(other))).toEqual(new Set([403]));
    // docs/GOOGLE_OAUTH_RECOVERY.md §6: un solo comando, che non fa nulla se l'email non corrisponde a un solo profilo
    const sql = (email: string) =>
      `UPDATE gift_codes SET redeemed_by = (SELECT id FROM users WHERE email = '${email}') WHERE redeemed_at IS NOT NULL AND (SELECT count(*) FROM users WHERE email = '${email}') = 1`;
    expect((await h.env.DB.prepare(sql('nessuno@example.test')).run()).meta.changes).toBe(0);
    expect(await me(seppia)).toMatchObject({ seppia: true });
    expect((await h.env.DB.prepare(sql('seppia.nuova@example.test')).run()).meta.changes).toBe(1);
    expect(await me(other)).toMatchObject({ seppia: true });
    expect(await me(seppia)).toMatchObject({ seppia: false });
    expect(new Set(await tryAll(seppia))).toEqual(new Set([403]));
    // il quaderno è lo stesso: bozze, racconti e ricette pubblicate
    const list = (await other.json<Array<{ id: string; state: string }>>('/api/seppia/recipes')).body;
    expect(list.map((r) => [r.id, r.state]).sort()).toEqual([[EXAMPLE_ID, 'published'], [made.id, 'published'], [pending.id, 'draft']].sort());
    expect((await get(other, pending.id)).body.originalText).toBe('racconto privato');
  });
});

describe('bozze, pubblicazione, modifica', () => {
  let seppia: Browser;
  beforeEach(async () => {
    seppia = await gift();
  });

  it('l’indirizzo pubblico nasce dal titolo alla prima pubblicazione e poi non cambia più', async () => {
    // L'editor apre una pagina bianca: la bozza nasce senza titolo, quindi l'identificativo non lo contiene.
    const blank = (await create(seppia, PersonalDraftSchema.parse({}), '')).body;
    expect(blank.id).toMatch(/^ricetta-[a-z0-9]{4}$/);
    const saved = (await save(seppia, blank.id, blank.rev, draft({ title: 'Rigatoni di mezzanotte' }))).body;
    expect((await publish(seppia, blank.id, saved.rev)).status).toBe(200);
    const suffix = blank.id.split('-').pop();
    const row = (await publicRows()).find((r) => r.id === blank.id)!;
    expect((row.data as { slug: string }).slug).toBe(`rigatoni-di-mezzanotte-${suffix}`);
    // Correggere il titolo non cambia l'indirizzo: i link già condivisi continuano a funzionare.
    const again = (await get(seppia, blank.id)).body;
    const edited = (await save(seppia, blank.id, again.rev, draft({ title: 'Rigatoni delle due di notte' }))).body;
    expect((await publish(seppia, blank.id, edited.rev)).status).toBe(200);
    const after = (await publicRows()).find((r) => r.id === blank.id)!;
    expect(after.data).toMatchObject({ slug: `rigatoni-di-mezzanotte-${suffix}`, title: 'Rigatoni delle due di notte' });
    // La ricetta di esempio tiene il suo.
    const ex = (await get(seppia, EXAMPLE_ID)).body;
    const exSaved = (await save(seppia, EXAMPLE_ID, ex.rev, { ...ex.draft, title: 'Aglio e olio a modo mio' })).body;
    await publish(seppia, EXAMPLE_ID, exSaved.rev);
    expect(((await publicRows()).find((r) => r.id === EXAMPLE_ID)!.data as { slug: string }).slug).toBe(EXAMPLE_ID);
  });

  it('una bozza si salva a metà e si riprende; resta privata', async () => {
    const res = await create(seppia, { title: 'Pasta con le cose del frigo' }, 'apro il frigo e vedo cosa c’è');
    expect(res.status).toBe(201);
    const v = res.body;
    expect(v).toMatchObject({ state: 'draft', rev: 1, pending: true, example: false, published: null, originalText: 'apro il frigo e vedo cosa c’è' });
    expect(v.id).toMatch(/^pasta-con-le-cose-del-frigo-[a-z0-9]{4}$/);
    expect(v.number).toBe(EXAMPLE_NUMBER + 1);
    expect(v.draft.ingredients).toEqual([]);
    const again = (await get(seppia, v.id)).body;
    expect(again.draft.title).toBe('Pasta con le cose del frigo');
    // niente nelle rotte pubbliche: né la riga, né il titolo, né il racconto
    const pub = JSON.stringify(await publicRows());
    expect(pub).not.toContain(v.id);
    expect(pub).not.toContain('frigo');
    for (const path of ['/api/catalog/status', '/api/health', '/api/settings', '/api/gift/status']) expect(JSON.stringify((await h.browser().json(path)).body)).not.toContain('frigo');
  });

  it('una bozza incompleta non si pubblica, e dice cosa manca senza inventare nulla', async () => {
    const v = (await create(seppia, { title: 'Solo il titolo' })).body;
    const res = await publish(seppia, v.id, 1);
    expect(res.status).toBe(400);
    const where = res.body.error!.issues!.map((i) => i.where);
    expect(where).toEqual(expect.arrayContaining(['base', 'ingredienti', 'procedimento', 'valutazioni', 'illustrazione']));
    expect(JSON.stringify(await publicRows())).not.toContain(v.id);
    expect((await get(seppia, v.id)).body).toMatchObject({ state: 'draft', rev: 1 });
  });

  it('pubblicata: compare a tutti con il badge, senza fonte né audit, con valori calcolati e scelti a mano distinti', async () => {
    const v = (await create(seppia, draft({ times: { prep: 10, cook: 40, total: 45 }, manual: ['total', 'speed'], ratings: { cost: 2, speed: 5, complexity: 3 } }))).body;
    const done = await publish(seppia, v.id, 1);
    expect(done.status).toBe(200);
    const row = (await publicRows()).find((r) => r.id === v.id)!;
    expect(row).toMatchObject({ status: 'active', origin: 'custom', author: 'seppia' });
    const shown = reconcile([], [row]).recipes[0]!;
    expect(shown.personal).toMatchObject({ by: 'seppia', example: false, manual: ['total', 'speed'] });
    expect(shown.source).toBeUndefined();
    expect(shown.audit).toBeUndefined();
    // tempo totale e velocità scelti a mano restano quelli (il calcolo darebbe 50 minuti e velocità 1)
    expect(shown.times.total).toBe(45);
    expect(shown.ratings.speed).toBe(5);
    expect(shown.number).toBe(v.number);
    // il racconto originale e la bozza non sono nella riga pubblica
    expect(JSON.stringify(row)).not.toContain('soffritto');
    expect(Object.keys(row).sort()).toEqual(['author', 'data', 'id', 'origin', 'status', 'updated_at']);
  });

  it('modifica di una ricetta pubblicata: la versione pubblica non cambia finché non si conferma; si può anche annullare', async () => {
    const v = (await create(seppia)).body;
    await publish(seppia, v.id, 1);
    const title = async () => ((await publicRows()).find((r) => r.id === v.id)!.data as { title: string }).title;
    const edit = await save(seppia, v.id, 2, draft({ title: 'Titolo ancora in prova' }));
    expect(edit.body).toMatchObject({ state: 'published', pending: true, rev: 3 });
    expect(await title()).toBe('Penne al sugo della domenica');
    const undone = await seppia.json<View>(`/api/seppia/recipes/${v.id}/discard`, { method: 'POST', json: { baseRev: 3 } });
    expect(undone.body).toMatchObject({ pending: false, rev: 4 });
    expect(undone.body.draft.title).toBe('Penne al sugo della domenica');
    await save(seppia, v.id, 4, draft({ title: 'Penne al sugo, versione due' }));
    expect((await publish(seppia, v.id, 5)).status).toBe(200);
    expect(await title()).toBe('Penne al sugo, versione due');
    expect((await publish(seppia, v.id, 6)).status).toBe(400); // niente da pubblicare
  });

  it('due dispositivi: chi parte da una versione vecchia non sovrascrive, e gli viene detto', async () => {
    const v = (await create(seppia)).body;
    const telefono = await save(seppia, v.id, 1, draft({ title: 'Dal telefono' }));
    expect(telefono.status).toBe(200);
    const computer = await save(seppia, v.id, 1, draft({ title: 'Dal computer' }));
    expect(computer.status).toBe(409);
    expect(computer.body.error).toMatchObject({ code: 'conflict', rev: 2 });
    expect((await get(seppia, v.id)).body.draft.title).toBe('Dal telefono');
    // lo stesso per pubblicare, archiviare ed eliminare da una revisione superata
    expect((await publish(seppia, v.id, 1)).status).toBe(409);
    expect((await setStatus(seppia, v.id, 1, 'deleted')).status).toBe(409);
    expect((await get(seppia, v.id)).body).toMatchObject({ state: 'draft', rev: 2 });
  });

  it('salvataggio e pubblicazione nello stesso istante dalla stessa revisione: ne passa uno, e ciò che è pubblico è coerente', async () => {
    const v = (await create(seppia)).body;
    const [a, b] = await Promise.all([save(seppia, v.id, 1, draft({ title: 'Versione salvata tardi' })), publish(seppia, v.id, 1)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const row = (await publicRows()).find((r) => r.id === v.id);
    if (b.status === 200) expect((row!.data as { title: string }).title).toBe('Penne al sugo della domenica');
    else expect(row).toBeUndefined();
  });

  it('archivia, ripristina, elimina; una modifica pubblicata mentre è archiviata non la rimette nel catalogo', async () => {
    const v = (await create(seppia)).body;
    await publish(seppia, v.id, 1);
    const status = async () => (await publicRows()).find((r) => r.id === v.id)!.status;
    expect((await setStatus(seppia, v.id, 2, 'archived')).body).toMatchObject({ state: 'archived', rev: 3 });
    expect(await status()).toBe('archived');
    await save(seppia, v.id, 3, draft({ title: 'Corretta mentre è archiviata' }));
    expect((await publish(seppia, v.id, 4)).body).toMatchObject({ state: 'archived' });
    expect(await status()).toBe('archived');
    expect((await setStatus(seppia, v.id, 5, 'active')).body).toMatchObject({ state: 'published' });
    expect(await status()).toBe('active');
    expect((await setStatus(seppia, v.id, 6, 'deleted')).body).toEqual({ ok: true, deleted: true });
    expect((await publicRows()).find((r) => r.id === v.id)).toMatchObject({ status: 'deleted', data: null });
    // eliminata: non si riapre, non si ripubblica, il suo numero non viene riusato
    expect((await get(seppia, v.id)).status).toBe(404);
    expect((await publish(seppia, v.id, 7)).status).toBe(404);
    expect((await create(seppia)).body.number).toBe(v.number + 1);
  });

  it('una bozza mai pubblicata si elimina senza lasciare nulla di pubblico; non si può archiviare', async () => {
    const v = (await create(seppia)).body;
    expect((await setStatus(seppia, v.id, 1, 'archived')).status).toBe(400);
    expect((await setStatus(seppia, v.id, 1, 'deleted')).status).toBe(200);
    expect(JSON.stringify(await publicRows())).not.toContain(v.id);
    expect(await h.env.DB.prepare('SELECT draft, original_text FROM seppia_recipes WHERE id = ?1').bind(v.id).first()).toEqual({ draft: null, original_text: '' });
  });

  it('i riferimenti del diario e dei preferiti a una ricetta eliminata restano, senza errori', async () => {
    const v = (await create(seppia)).body;
    await publish(seppia, v.id, 1);
    expect((await seppia.json('/api/collections', { method: 'PUT', json: { recipeId: v.id, kind: 'favorite', on: true } })).status).toBeLessThan(300);
    expect((await seppia.json('/api/diary', { method: 'POST', json: { participants: [], datePrecision: 'unknown', number: 2, recipeId: v.id } })).status).toBeLessThan(300);
    await setStatus(seppia, v.id, 2, 'deleted');
    expect((await seppia.json<Array<{ recipeId: string }>>('/api/collections')).body).toEqual([{ recipeId: v.id, kind: 'favorite' }]);
    expect((await seppia.json<Array<{ recipeId: string | null }>>('/api/diary')).body.map((e) => e.recipeId)).toContain(v.id);
  });

  it('nessun numero massimo: venti ricette personali in fila, tutte pubblicate, numeri e identificativi tutti diversi', async () => {
    const made: View[] = [];
    for (let i = 0; i < 20; i++) {
      const v = (await create(seppia, draft({ title: `Ricetta numero ${i}` }))).body;
      expect((await publish(seppia, v.id, 1)).status).toBe(200);
      made.push(v);
    }
    expect(new Set(made.map((v) => v.id)).size).toBe(20);
    expect(new Set(made.map((v) => v.number)).size).toBe(20);
    expect((await publicRows()).filter((r) => r.author === 'seppia' && r.status === 'active')).toHaveLength(21);
  });

  it('creazioni simultanee: nessun numero doppio', async () => {
    const res = await Promise.all(Array.from({ length: 5 }, (_, i) => create(seppia, draft({ title: `Insieme ${i}` }))));
    expect(res.every((r) => r.status === 201)).toBe(true);
    expect(new Set(res.map((r) => r.body.number)).size).toBe(5);
  });

  it('input non validi o troppo grandi non entrano', async () => {
    expect((await create(seppia, { title: 'x'.repeat(121) })).status).toBe(400);
    expect((await create(seppia, { shape: 'formato-inventato' })).status).toBe(400);
    expect((await create(seppia, draft(), 'x'.repeat(4001))).status).toBe(400);
    expect((await create(seppia, { steps: Array.from({ length: 25 }, () => ({ text: 'a' })) })).status).toBe(400);
    expect((await get(seppia, 'ID NON VALIDO')).status).toBe(400);
    expect((await get(seppia, 'non-esiste')).status).toBe(404);
    expect((await seppia.json<unknown[]>('/api/seppia/recipes')).body).toHaveLength(1);
  });
});

describe('catalogo pubblico: «è cambiato qualcosa?»', () => {
  it('la risposta porta un’impronta; se non è cambiato nulla torna vuota (304); una pubblicazione la cambia', async () => {
    const first = await h.browser().fetch('/api/catalog/rows');
    const etag = first.headers.get('etag')!;
    expect(etag).toMatch(/^"[a-z0-9]+-\d+"$/);
    const same = await h.browser().fetch('/api/catalog/rows', { headers: { 'if-none-match': etag } });
    expect(same.status).toBe(304);
    expect(await same.text()).toBe('');
    const seppia = await gift();
    const v = (await create(seppia)).body;
    // una bozza privata non cambia il catalogo pubblico
    expect((await h.browser().fetch('/api/catalog/rows', { headers: { 'if-none-match': etag } })).status).toBe(304);
    await publish(seppia, v.id, 1);
    const after = await h.browser().fetch('/api/catalog/rows', { headers: { 'if-none-match': etag } });
    expect(after.status).toBe(200);
    expect(after.headers.get('etag')).not.toBe(etag);
    expect(((await after.json()) as RecipeRow[]).map((r) => r.id)).toContain(v.id);
    // anche una scrittura diretta nel database (ripristino, versione precedente del Worker) cambia l'impronta
    const mid = (await h.browser().fetch('/api/catalog/rows')).headers.get('etag')!;
    await h.env.DB.prepare(`UPDATE recipes SET status = 'archived' WHERE id = ?1`).bind(v.id).run();
    expect((await h.browser().fetch('/api/catalog/rows', { headers: { 'if-none-match': mid } })).status).toBe(200);
  });
});
