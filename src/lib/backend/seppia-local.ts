/**
 * «Le ricette di Seppia» senza server: la stessa vita di una ricetta (bozza → pubblicata → archiviata → eliminata)
 * tenuta nel browser. La usano la demo (IndexedDB) e i test dell'interfaccia (memoria); la versione vera parla con
 * l'API e questo file non entra nel suo pacchetto.
 *
 * Qui l'AI non c'è: «Riscrivi» usa solo il riordino automatico e lo dichiara (`paused: 'demo'`). Nessuna risposta
 * viene fatta passare per quella di un modello vero.
 */
import { EXAMPLE_DATE, EXAMPLE_ID, EXAMPLE_NUMBER, PERSONAL_NUMBER_BASE, exampleRecipe } from '@/domain/personal-example';
import { MAX_ORIGINAL_TEXT, PersonalDraftSchema, buildPersonal, draftFromRecipe, personalId, rewriteInputOf, type PersonalDraft } from '@/domain/personal';
import type { RecipeRow } from '@/domain/reconcile';
import { REWRITE_LIMITS, STYLE_VERSION, checkRewrite, fallbackRewrite } from '@/domain/rewrite';
import type { ModelOutput, RewriteInput, RewriteResult } from '@/domain/rewrite/types';
import { RecipeSchema, type Recipe } from '@/domain/schema';
import { BackendError, type AiStatus, type SeppiaApi, type SeppiaState, type SeppiaWork, type StoredRewrite } from './types';

export interface LocalWork {
  id: string;
  number: number;
  example: boolean;
  rev: number;
  draft: PersonalDraft | null;
  originalText: string;
  rewrite: StoredRewrite | null;
  createdAt: string;
  updatedAt: string;
  /** Eliminata: resta solo il numero, che non si riusa. */
  deletedAt: string | null;
}

export interface SeppiaStore {
  /** Assente finché la sezione non è stata preparata la prima volta. */
  seppia?: LocalWork[];
  recipes: RecipeRow[];
}

export interface SeppiaLocalIo {
  /** È la persona che ha ricevuto il regalo? */
  allowed(): boolean | Promise<boolean>;
  read(): Promise<SeppiaStore>;
  /** Applica la modifica per intero o per niente: se `mut` lancia un errore non si salva nulla. */
  write(mut: (s: SeppiaStore) => void): Promise<void>;
  /** Solo nei test dell'interfaccia: una risposta di modello preparata dal test, per provare anteprima e controlli. */
  testModel?(input: RewriteInput): ModelOutput | null;
}

/**
 * Prepara la sezione una sola volta, con la ricetta di esempio. Dopo non la ricrea più: se Seppia la elimina
 * resta la sua riga vuota e l'esempio non torna.
 */
export function seedSeppia(s: SeppiaStore): boolean {
  if (s.seppia) return false;
  const { id, ...data } = exampleRecipe();
  s.seppia = [{ id, number: EXAMPLE_NUMBER, example: true, rev: 1, draft: null, originalText: '', rewrite: null, createdAt: EXAMPLE_DATE, updatedAt: EXAMPLE_DATE, deletedAt: null }];
  if (!s.recipes.some((r) => r.id === id)) s.recipes.push({ id, status: 'active', origin: 'custom', author: 'seppia', data, updated_at: EXAMPLE_DATE });
  return true;
}

/** Quaderno letto da un file importato: si tiene solo ciò che ha la forma giusta, le bozze rotte si scartano. */
export function cleanWorks(raw: unknown): LocalWork[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: LocalWork[] = [];
  for (const x of raw as Array<Partial<LocalWork> | null>) {
    if (!x || typeof x.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(x.id) || !Number.isInteger(x.number) || out.some((w) => w.id === x.id || w.number === x.number)) continue;
    const draft = x.draft ? PersonalDraftSchema.safeParse(x.draft) : null;
    out.push({
      id: x.id,
      number: x.number!,
      example: x.example === true,
      rev: Number.isInteger(x.rev) && x.rev! > 0 ? x.rev! : 1,
      draft: draft?.success ? draft.data : null,
      originalText: typeof x.originalText === 'string' ? x.originalText.slice(0, MAX_ORIGINAL_TEXT) : '',
      rewrite: null,
      createdAt: typeof x.createdAt === 'string' ? x.createdAt : EXAMPLE_DATE,
      updatedAt: typeof x.updatedAt === 'string' ? x.updatedAt : EXAMPLE_DATE,
      deletedAt: typeof x.deletedAt === 'string' ? x.deletedAt : null,
    });
  }
  return out;
}

const now = () => new Date().toISOString();
const gone = () => new BackendError('Questa ricetta non c’è più.', 'invalid');

function pubRow(s: SeppiaStore, id: string): RecipeRow | undefined {
  return s.recipes.find((r) => r.id === id && r.author === 'seppia' && r.status !== 'deleted');
}
function published(row: RecipeRow | undefined): Recipe | null {
  if (!row?.data) return null;
  const res = RecipeSchema.safeParse({ ...(row.data as object), id: row.id });
  return res.success ? res.data : null;
}
const stateOf = (row: RecipeRow | undefined): SeppiaState => (row?.status === 'active' ? 'published' : row?.status === 'archived' ? 'archived' : 'draft');

function view(s: SeppiaStore, w: LocalWork): SeppiaWork {
  const row = pubRow(s, w.id);
  const pub = published(row);
  return structuredClone({
    id: w.id,
    number: w.number,
    example: w.example,
    state: stateOf(row),
    rev: w.rev,
    pending: w.draft !== null,
    draft: w.draft ?? (pub ? draftFromRecipe(pub) : PersonalDraftSchema.parse({})),
    originalText: w.originalText,
    rewrite: w.rewrite,
    published: pub,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
  });
}

function parseDraft(raw: unknown): PersonalDraft {
  const res = PersonalDraftSchema.safeParse(raw);
  if (!res.success) throw new BackendError('La bozza ha un dato che non va.', 'invalid');
  return res.data;
}

/** Impronta della richiesta di riscrittura: serve solo a riconoscere «stesso racconto di prima». */
function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16);
}

export function createLocalSeppia(io: SeppiaLocalIo): SeppiaApi {
  const guard = async () => {
    if (!(await io.allowed())) throw new BackendError('Questa parte è solo di Seppia.', 'forbidden');
  };
  const works = (s: SeppiaStore) => (s.seppia ?? []).filter((w) => !w.deletedAt);
  const find = (s: SeppiaStore, id: string): LocalWork => {
    const w = works(s).find((x) => x.id === id);
    if (!w) throw gone();
    return w;
  };
  /** Stessa regola del server: si scrive solo partendo dall'ultima revisione. */
  const at = (s: SeppiaStore, id: string, baseRev: number): LocalWork => {
    const w = find(s, id);
    if (w.rev !== baseRev) {
      throw new BackendError('Questa ricetta è stata modificata da un’altra scheda. Ricarica per vedere l’ultima versione: qui non è stato sovrascritto nulla.', 'conflict', { rev: w.rev, updatedAt: w.updatedAt });
    }
    return w;
  };
  const after = async (id: string) => view(await io.read(), find(await io.read(), id));

  return {
    async list() {
      await guard();
      const s = await io.read();
      return works(s)
        .map((w) => {
          const row = pubRow(s, w.id);
          return { id: w.id, number: w.number, example: w.example, state: stateOf(row), pending: w.draft !== null, rev: w.rev, title: w.draft?.title ?? published(row)?.title ?? '', updatedAt: w.updatedAt };
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async get(id) {
      await guard();
      const s = await io.read();
      return view(s, find(s, id));
    },
    async create(draft, originalText) {
      await guard();
      const d = parseDraft(draft);
      if (originalText.length > MAX_ORIGINAL_TEXT) throw new BackendError('Il racconto è troppo lungo.', 'invalid');
      let id = '';
      await io.write((s) => {
        s.seppia ??= [];
        do id = personalId(d.title, Math.random().toString(36).slice(2, 6).padEnd(4, '0'));
        while (id === EXAMPLE_ID || s.seppia.some((w) => w.id === id) || s.recipes.some((r) => r.id === id));
        const number = Math.max(PERSONAL_NUMBER_BASE, ...s.seppia.map((w) => w.number)) + 1;
        s.seppia.push({ id, number, example: false, rev: 1, draft: d, originalText, rewrite: null, createdAt: now(), updatedAt: now(), deletedAt: null });
      });
      return after(id);
    },
    async save(id, baseRev, draft, originalText) {
      await guard();
      const d = parseDraft(draft);
      if (originalText.length > MAX_ORIGINAL_TEXT) throw new BackendError('Il racconto è troppo lungo.', 'invalid');
      await io.write((s) => {
        const w = at(s, id, baseRev);
        Object.assign(w, { draft: d, originalText, rev: w.rev + 1, updatedAt: now() });
      });
      return after(id);
    },
    async publish(id, baseRev) {
      await guard();
      let warnings: string[] = [];
      await io.write((s) => {
        const w = at(s, id, baseRev);
        if (!w.draft) throw new BackendError('Non ci sono modifiche da pubblicare.', 'invalid');
        const prev = pubRow(s, id);
        const built = buildPersonal(w.draft, { id, number: w.number, example: false, slug: (prev?.data as { slug?: string } | null | undefined)?.slug });
        if (!built.recipe) throw new BackendError('Manca ancora qualcosa prima di pubblicare.', 'invalid', { issues: built.issues });
        warnings = built.warnings;
        const { id: _id, ...data } = built.recipe;
        void _id;
        // Una ricetta archiviata resta archiviata anche dopo una modifica: la si rimette nel ricettario con «Ripristina».
        const row: RecipeRow = { id, status: prev?.status === 'archived' ? 'archived' : 'active', origin: 'custom', author: 'seppia', data, updated_at: now() };
        s.recipes = s.recipes.filter((r) => r.id !== id).concat(row);
        Object.assign(w, { draft: null, rewrite: null, example: false, rev: w.rev + 1, updatedAt: now() });
      });
      return { ...(await after(id)), warnings };
    },
    async discard(id, baseRev) {
      await guard();
      await io.write((s) => {
        const w = at(s, id, baseRev);
        if (!pubRow(s, id)) throw new BackendError('Questa ricetta non è ancora pubblicata: per toglierla, eliminala.', 'invalid');
        Object.assign(w, { draft: null, rewrite: null, rev: w.rev + 1, updatedAt: now() });
      });
      return after(id);
    },
    async setStatus(id, baseRev, status) {
      await guard();
      await io.write((s) => {
        const w = at(s, id, baseRev);
        const row = pubRow(s, id);
        if (!row) throw new BackendError('Questa ricetta non è ancora pubblicata.', 'invalid');
        Object.assign(row, { status, updated_at: now() });
        Object.assign(w, { rev: w.rev + 1, updatedAt: now() });
      });
      return after(id);
    },
    async remove(id, baseRev) {
      await guard();
      await io.write((s) => {
        const w = at(s, id, baseRev);
        const row = pubRow(s, id);
        // Resta una riga vuota: la ricetta non ricompare e chi l'aveva nel diario vede «ricetta eliminata».
        if (row) Object.assign(row, { status: 'deleted', data: null, updated_at: now() });
        Object.assign(w, { deletedAt: now(), draft: null, rewrite: null, originalText: '', rev: w.rev + 1, updatedAt: now() });
      });
    },
    async rewrite(id, text, retry) {
      await guard();
      void retry;
      const trimmed = text.trim();
      if (trimmed.length < REWRITE_LIMITS.minInputChars) throw new BackendError('Racconta almeno un paio di passaggi prima di riscrivere.', 'invalid');
      if (trimmed.length > REWRITE_LIMITS.maxInputChars) throw new BackendError('Il racconto è troppo lungo.', 'invalid');
      const s = await io.read();
      const input = rewriteInputOf(view(s, find(s, id)).draft, trimmed);
      const model = io.testModel?.(input) ?? null;
      const result: RewriteResult = model ? checkRewrite(input, model) : fallbackRewrite(input);
      const inputHash = hash(JSON.stringify([STYLE_VERSION, input]));
      const stored: StoredRewrite = { inputHash, at: now(), model: model ? 'modello-di-prova' : null, styleVersion: STYLE_VERSION, result };
      await io.write((st) => {
        find(st, id).rewrite = stored;
      });
      return { result, inputHash, model: stored.model, styleVersion: STYLE_VERSION, cached: false, paused: model ? null : 'demo', today: { requests: 0, limit: 0 } };
    },
    async ai(): Promise<AiStatus> {
      await guard();
      return {
        enabled: false,
        reason: 'demo',
        model: null,
        styleVersion: STYLE_VERSION,
        limits: { dailyRequests: 0, dailyNeurons: 0, maxInputChars: REWRITE_LIMITS.maxInputChars, minInputChars: REWRITE_LIMITS.minInputChars },
        today: { requests: 0, neurons: 0 },
        days: [],
      };
    },
  };
}
