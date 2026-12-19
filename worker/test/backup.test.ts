/**
 * Backup e ripristino del quaderno di Seppia, su due database veri (D1 locale): quello «di produzione» e uno nuovo.
 * Si usano le stesse funzioni dello script `npm run backup:*` (scripts/lib/backup.ts); qui il trasporto verso
 * Cloudflare è sostituito da letture e scritture dirette, il resto è identico.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { createHarness, splitSql, type Browser, type Harness } from './harness';
import { bootstrapOwner } from './harness';
import { MUST_BE_EMPTY, SEED_EXAMPLE, TABLES, countSql, hasNotebook, restoreSql, sha256, type Manifest, type Row, type Table } from '../../scripts/lib/backup';
import { EXAMPLE_DATE, EXAMPLE_DRAFT, EXAMPLE_ID } from '../../src/domain/personal-example';
import { PersonalDraftSchema, type PersonalDraft } from '../../src/domain/personal';
import { reconcile, type RecipeRow } from '../../src/domain/reconcile';

const all: Harness[] = [];
afterAll(async () => {
  for (const h of all) await h.dispose();
});
const fresh = async () => {
  const h = await createHarness();
  all.push(h);
  return h;
};

type View = { id: string; rev: number; state: string; draft: PersonalDraft; originalText: string };
const draft = (title: string): PersonalDraft => PersonalDraftSchema.parse({ ...EXAMPLE_DRAFT, title, description: 'Una ricetta di prova per il backup.' });
const create = async (b: Browser, title: string, text = '') => (await b.json<View>('/api/seppia/recipes', { method: 'POST', json: { draft: draft(title), originalText: text } })).body;
const publish = async (b: Browser, w: View) => (await b.json<View>(`/api/seppia/recipes/${w.id}/publish`, { method: 'POST', json: { baseRev: w.rev } })).body;
const setStatus = (b: Browser, w: View, status: string) => b.json<View>(`/api/seppia/recipes/${w.id}/status`, { method: 'POST', json: { baseRev: w.rev, status } });
const rows = async (h: Harness) => (await h.browser().json<RecipeRow[]>('/api/catalog/rows')).body;
/** Ciò che il sito mostra davvero a partire dalle righe pubbliche (le eliminate restano come segnaposto senza dati). */
const visible = async (h: Harness) => reconcile([], await rows(h)).recipes.map((r) => r.id);

async function gift(h: Harness) {
  const pietro = await bootstrapOwner(h);
  const code = (await pietro.json<{ code: string }>('/api/admin/gift', { method: 'POST', json: {} })).body.code;
  const seppia = h.browser();
  await seppia.login('prova-seppia');
  expect((await seppia.json('/api/gift/redeem', { method: 'POST', json: { code } })).status).toBe(200);
  return { pietro, seppia };
}

/** Quello che fa `backup:export`: tutte le tabelle previste, riga per riga, più il manifest. */
async function exportAll(h: Harness, tables: readonly Table[] = TABLES): Promise<{ data: Partial<Record<Table, Row[]>>; manifest: Manifest }> {
  const data: Partial<Record<Table, Row[]>> = {};
  const manifest: Manifest = { kind: 'pastata-backup', version: 2, exportedAt: new Date().toISOString(), environment: 'test', migrations: [], tables: {}, photos: [], missingPhotos: [] };
  for (const t of tables) {
    const res = await h.env.DB.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all<Row>();
    data[t] = res.results;
    manifest.tables[t] = { file: `data/${t}.json`, rows: res.results.length, sha256: sha256(JSON.stringify(res.results, null, 1)) };
  }
  return { data: JSON.parse(JSON.stringify(data)) as Partial<Record<Table, Row[]>>, manifest };
}
const counts = async (h: Harness, tables: readonly Table[], ignoreSeed: boolean) => (await h.env.DB.prepare(countSql(tables, ignoreSeed)).first<Record<string, number>>())!;
/** Quello che fa `backup:restore`: controllo «database vuoto», scrittura, riconteggio. */
async function restoreInto(h: Harness, backup: Awaited<ReturnType<typeof exportAll>>) {
  const busy = Object.entries(await counts(h, MUST_BE_EMPTY, true)).filter(([, n]) => n > 0);
  if (busy.length) throw new Error(`database non vuoto: ${busy.map(([t]) => t).join(', ')}`);
  const stmts = splitSql(restoreSql(backup.data, backup.manifest)).filter((s) => !s.startsWith('PRAGMA'));
  await h.env.DB.batch(stmts.map((s) => h.env.DB.prepare(s)));
  const after = await counts(h, TABLES, !hasNotebook(backup.manifest));
  for (const t of TABLES) expect(after[t], t).toBe((backup.data[t] ?? []).length);
}

describe('backup e ripristino del quaderno di Seppia', () => {
  it('le costanti dell’esempio nello script sono quelle della migrazione', () => {
    expect(SEED_EXAMPLE).toEqual({ id: EXAMPLE_ID, at: EXAMPLE_DATE });
    expect(TABLES).toContain('seppia_recipes');
    expect(TABLES).not.toContain('ai_usage' as Table);
    expect(TABLES).not.toContain('sessions' as Table);
  });

  it('un database appena creato è «vuoto» anche se contiene la ricetta di esempio; appena la si tocca non lo è più', async () => {
    const h = await fresh();
    expect(await counts(h, ['recipes', 'seppia_recipes'], false)).toEqual({ recipes: 1, seppia_recipes: 1 });
    expect(Object.values(await counts(h, MUST_BE_EMPTY, true)).every((n) => n === 0)).toBe(true);
    await h.env.DB.prepare('UPDATE seppia_recipes SET rev = 2 WHERE id = ?1').bind(EXAMPLE_ID).run();
    expect((await counts(h, MUST_BE_EMPTY, true)).seppia_recipes).toBe(1);
  });

  it('pubblicata, bozza, archiviata ed esempio eliminato: tutto torna com’era, niente doppioni, niente resurrezioni', async () => {
    const a = await fresh();
    const { pietro, seppia } = await gift(a);
    const pub = await publish(seppia, await create(seppia, 'Penne pubblicate', 'le faccio così, con il sugo di ieri'));
    const bozza = await create(seppia, 'Fusilli in bozza', 'racconto privato della bozza');
    const arch = await publish(seppia, await create(seppia, 'Rigatoni archiviati'));
    expect((await setStatus(seppia, arch, 'archived')).status).toBe(200);
    const ex = (await seppia.json<View>(`/api/seppia/recipes/${EXAMPLE_ID}`)).body;
    expect((await setStatus(seppia, ex, 'deleted')).status).toBe(200);
    // una pastata del diario cita la ricetta pubblicata: il riferimento deve restare valido dopo il ripristino
    const entry = await seppia.json<{ id: string }>('/api/diary', { method: 'POST', json: { number: 2, cookedOn: '2026-12-22', datePrecision: 'day', recipeId: pub.id, notes: 'Prima pastata con una ricetta mia.' } });
    expect(entry.status).toBeLessThan(300);

    const before = { rows: await rows(a), list: (await seppia.json<unknown[]>('/api/seppia/recipes')).body, me: (await seppia.json<{ user: { id: string }; seppia: boolean }>('/api/me')).body };
    const backup = await exportAll(a);
    // niente segreti né accessi nel backup; le bozze ci sono (il backup è privato) ma solo nella tabella del quaderno
    const dump = JSON.stringify(backup.data);
    expect(dump).not.toMatch(/SESSION_SECRET|client_secret|"token"/i);
    expect(Object.keys(backup.data)).not.toContain('sessions');
    expect(JSON.stringify(backup.data.recipes)).not.toContain('racconto privato della bozza');
    expect(JSON.stringify(backup.data.seppia_recipes)).toContain('racconto privato della bozza');

    const b = await fresh();
    expect(await visible(b)).toEqual([EXAMPLE_ID]); // il database nuovo nasce con l'esempio
    await restoreInto(b, backup);

    // catalogo pubblico identico: la pubblicata c'è, l'archiviata è archiviata, l'esempio eliminato NON è tornato
    expect(await rows(b)).toEqual(before.rows);
    expect((await rows(b)).find((r) => r.id === EXAMPLE_ID)).toMatchObject({ status: 'deleted', data: null });
    expect(await visible(b)).toEqual([pub.id]);
    const tomb = await b.env.DB.prepare('SELECT deleted_at, example FROM seppia_recipes WHERE id = ?1').bind(EXAMPLE_ID).first<{ deleted_at: string | null }>();
    expect(tomb?.deleted_at).toBeTruthy();
    // nessun doppione: stessi identificativi e stessi numeri, una volta sola
    const ids = (await b.env.DB.prepare('SELECT id, number FROM seppia_recipes ORDER BY number').all<{ id: string; number: number }>()).results;
    expect(new Set(ids.map((x) => x.id)).size).toBe(ids.length);
    expect(ids.map((x) => x.number)).toEqual([10001, 10002, 10003, 10004]);

    // Seppia rientra con lo stesso account Google ed è ancora Seppia; Pietro no
    const seppia2 = b.browser();
    await seppia2.login('prova-seppia');
    expect((await seppia2.json<{ user: { id: string }; seppia: boolean }>('/api/me')).body).toMatchObject({ seppia: true, user: { id: before.me.user.id } });
    expect((await seppia2.json<unknown[]>('/api/seppia/recipes')).body).toEqual(before.list);
    const again = (await seppia2.json<View>(`/api/seppia/recipes/${bozza.id}`)).body;
    expect(again).toMatchObject({ state: 'draft', originalText: 'racconto privato della bozza', draft: { title: 'Fusilli in bozza' } });
    const pietro2 = b.browser();
    await pietro2.login('prova-pietro');
    expect((await pietro2.json<{ seppia: boolean; role: string }>('/api/me')).body).toMatchObject({ seppia: false, role: 'collaborator' });
    expect((await pietro2.json(`/api/seppia/recipes/${bozza.id}`)).status).toBe(403);
    void pietro;
    // le bozze restano private anche dopo il ripristino
    expect(JSON.stringify(await rows(b))).not.toContain('Fusilli in bozza');
    expect((await b.browser().json('/api/seppia/recipes')).status).toBe(401);
    // il diario punta ancora alla ricetta giusta
    const diary = (await seppia2.json<Array<{ recipeId: string | null }>>('/api/diary')).body;
    expect(diary.map((d) => d.recipeId)).toContain(pub.id);
    // la prossima ricetta prende un numero nuovo: quelli delle eliminate non si riusano
    const next = await create(seppia2, 'Dopo il ripristino');
    expect((await b.env.DB.prepare('SELECT number FROM seppia_recipes WHERE id = ?1').bind(next.id).first<{ number: number }>())!.number).toBe(10005);
    // e continua a poter archiviare, ripristinare, pubblicare
    expect((await setStatus(seppia2, (await seppia2.json<View>(`/api/seppia/recipes/${arch.id}`)).body, 'active')).status).toBe(200);

    // un secondo ripristino sullo stesso database viene rifiutato: non si sovrascrive nulla
    await expect(restoreInto(b, backup)).rejects.toThrow(/database non vuoto/);
  });

  it('esempio mai toccato: dopo il ripristino ce n’è uno solo, ed è ancora modificabile ed eliminabile da Seppia', async () => {
    const a = await fresh();
    await gift(a);
    const backup = await exportAll(a);
    const b = await fresh();
    await restoreInto(b, backup);
    expect((await rows(b)).map((r) => r.id)).toEqual([EXAMPLE_ID]);
    expect((await counts(b, ['recipes', 'seppia_recipes'], false))).toEqual({ recipes: 1, seppia_recipes: 1 });
    const seppia = b.browser();
    await seppia.login('prova-seppia');
    const ex = (await seppia.json<View>(`/api/seppia/recipes/${EXAMPLE_ID}`)).body;
    expect((await setStatus(seppia, ex, 'deleted')).status).toBe(200);
    expect(await visible(b)).toEqual([]);
  });

  it('esempio modificato e ripubblicato da Seppia: torna la sua versione, non quella di fabbrica', async () => {
    const a = await fresh();
    const { seppia } = await gift(a);
    const ex = (await seppia.json<View>(`/api/seppia/recipes/${EXAMPLE_ID}`)).body;
    const saved = (await seppia.json<View>(`/api/seppia/recipes/${EXAMPLE_ID}`, { method: 'PUT', json: { baseRev: ex.rev, draft: { ...ex.draft, title: 'Aglio e olio a modo mio' }, originalText: '' } })).body;
    await publish(seppia, saved);
    const backup = await exportAll(a);
    const b = await fresh();
    await restoreInto(b, backup);
    const got = await rows(b);
    expect(got).toHaveLength(1);
    expect(got[0]!.data).toMatchObject({ title: 'Aglio e olio a modo mio', personal: { by: 'seppia', example: false } });
  });

  it('backup fatto prima che esistesse il quaderno: si ripristina lo stesso, e l’esempio del database nuovo resta', async () => {
    const a = await fresh();
    await gift(a);
    const old = await exportAll(a, TABLES.filter((t) => t !== 'seppia_recipes'));
    // un backup di allora non conosceva né la colonna «author» né la ricetta di esempio
    old.data.recipes = [];
    old.manifest.tables.recipes = { file: 'data/recipes.json', rows: 0, sha256: sha256('[]') };
    expect(hasNotebook(old.manifest)).toBe(false);
    const b = await fresh();
    await restoreInto(b, old);
    expect((await rows(b)).map((r) => r.id)).toEqual([EXAMPLE_ID]);
    const seppia = b.browser();
    await seppia.login('prova-seppia');
    expect((await seppia.json<{ seppia: boolean }>('/api/me')).body.seppia).toBe(true);
    expect((await seppia.json<View>(`/api/seppia/recipes/${EXAMPLE_ID}`)).status).toBe(200);
  });
});
