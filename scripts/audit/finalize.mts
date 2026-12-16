/**
 * Audit M07 — dalle decisioni di revisione ai record versionati data/audit/m07/<chiave>.json.
 *
 *   npx tsx scripts/audit/finalize.mts <decisioni.json>
 *
 * Il file di decisioni è un oggetto { "<chiave>": Decision }. La bozza (.cache/audit-drafts/<chiave>.json,
 * da draft.mts) fornisce le dosi lette nella fonte; la decisione le conferma o le corregge riga per riga.
 * Un record "verified" richiede la fonte letta: mai verificato ciò che non si è letto.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const DRAFTS = join(ROOT, '.cache', 'audit-drafts');
const OUT = join(ROOT, 'data', 'audit', 'm07');
const TODAY = new Date().toISOString().slice(0, 10);
const readJson = <T,>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;

type Ing = Record<string, unknown> & { name: string };
interface Decision {
  status: 'verified' | 'corrected_pending_review' | 'needs_review' | 'blocked';
  decision: 'publish' | 'archive' | 'reserve' | 'reject';
  reason?: string;
  /** Lettura della fonte: default dalla bozza. "alt" con source_url per una fonte alternativa letta. */
  read?: 'jsonld' | 'page' | 'alt' | 'none';
  source_url?: string;
  servings?: number;
  /** Correzioni puntuali alla proposta: "drop" la toglie, un oggetto ne sovrascrive i campi. */
  ing?: Record<string, 'drop' | Partial<Ing>>;
  add?: Ing[];
  /** Lista completa al posto della proposta (fonti senza dati strutturati). */
  ingredients?: Ing[];
  /** Tieni le dosi dell'app (nessuna proposta dalla fonte). */
  keep_app_ingredients?: boolean;
  /** Riscrittura di singoli passaggi (indice da 1): testo, ed eventualmente minuti/timer. */
  step_text?: Record<string, string | { text?: string; minutes?: number | null; timer_min?: number | null }>;
  /** Passaggi da togliere (indice da 1, applicato dopo step_text) e passaggi interi al posto degli attuali. */
  step_drop?: number[];
  steps?: Array<{ text: string; minutes: number | null; timer_min: number | null; technique: string }>;
  times?: { prep: number; cook: number; total: number; active?: number; source_total?: number };
  checks?: Record<string, string>;
  findings: string[];
  patch?: Record<string, unknown>;
}

function main() {
  const file = process.argv[2];
  if (!file) throw new Error('uso: finalize.mts <decisioni.json>');
  mkdirSync(OUT, { recursive: true });
  const decisions = readJson<Record<string, Decision>>(file);
  for (const [key, d] of Object.entries(decisions)) {
    const draftPath = join(DRAFTS, `${key}.json`);
    if (!existsSync(draftPath)) throw new Error(`${key}: bozza mancante (esegui draft.mts ${key})`);
    const draft = readJson<{
      read: 'jsonld' | 'page' | 'none';
      source_url: string;
      source_servings: number | null;
      source_times: { total: number | null } | null;
      proposal: { servings: number; ingredients: Ing[] };
      app: { steps: Array<{ text: string; minutes: number | null; timerMin: number | null; technique: string }> };
    }>(draftPath);
    const read = d.read ?? draft.read;
    if (d.status === 'verified' && read === 'none') throw new Error(`${key}: "verified" senza fonte letta`);
    const patch: Record<string, unknown> = { ...(d.patch ?? {}) };
    if (!d.keep_app_ingredients && d.decision !== 'reject') {
      let ings: Ing[] = d.ingredients ? structuredClone(d.ingredients) : structuredClone(draft.proposal.ingredients);
      for (const [name, o] of Object.entries(d.ing ?? {})) {
        const k = ings.findIndex((i) => i.name === name);
        if (k < 0) throw new Error(`${key}: ingrediente "${name}" non nella proposta`);
        if (o === 'drop') ings.splice(k, 1);
        else {
          const merged = { ...ings[k]!, ...o };
          for (const [f, v] of Object.entries(o)) if (v === null && f !== 'qty') delete merged[f];
          ings[k] = merged as Ing;
        }
      }
      if (d.add) ings = [...ings, ...d.add];
      for (const i of ings) {
        if (i.unit === 'qb') i.qty = null;
        for (const f of ['essential', 'optional', 'pantry']) i[f] ??= false;
        if (i.qty_max === undefined) delete i.qty_max;
      }
      patch.ingredients = ings;
      patch.servings = d.servings ?? draft.proposal.servings;
    } else if (d.servings) patch.servings = d.servings;
    if (d.steps) patch.steps = d.steps;
    else if (d.step_text || d.step_drop) {
      let steps = draft.app.steps.map((x) => ({ text: x.text, minutes: x.minutes, timer_min: x.timerMin, technique: x.technique }));
      for (const [k, v] of Object.entries(d.step_text ?? {})) {
        const st = steps[Number(k) - 1];
        if (!st) throw new Error(`${key}: passaggio ${k} inesistente`);
        if (typeof v === 'string') st.text = v;
        else Object.assign(st, v);
      }
      if (d.step_drop) steps = steps.filter((_, n) => !d.step_drop!.includes(n + 1));
      patch.steps = steps;
    }
    if (d.times) {
      patch.prep_min = d.times.prep;
      patch.cook_min = d.times.cook;
      patch.total_min = d.times.total;
      if (d.times.active) patch.active_min = d.times.active;
      const st = d.times.source_total ?? draft.source_times?.total ?? undefined;
      if (st) patch.source_total_min = st;
    }
    const url = d.source_url ?? draft.source_url;
    if (read !== 'none') {
      patch.source_verification = 'fetched';
      patch.source_verified_at = TODAY;
      if (url) patch.source_url = url;
    }
    const servings = (patch.servings as number | undefined) ?? draft.source_servings ?? null;
    const rec = {
      candidate_id: key,
      status: d.status,
      reviewed_at: TODAY,
      source_read: read,
      ...(url ? { source_url: url } : {}),
      source_servings: read === 'none' ? null : servings,
      checks: d.checks ?? {},
      findings: d.findings,
      decision: d.decision,
      ...(d.reason ? { reason: d.reason } : {}),
      patch,
    };
    writeFileSync(join(OUT, `${key}.json`), JSON.stringify(rec, null, 1) + '\n');
  }
  console.log(`record scritti: ${Object.keys(decisions).length} → ${OUT}`);
}

main();
