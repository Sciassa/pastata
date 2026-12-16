/**
 * Audit M07 — prepara una scheda di confronto per ogni ricetta (app ↔ fonte) in `.cache/audit-sheets/`.
 * Le schede contengono il testo della fonte e restano locali. Il confronto automatico è un aiuto:
 * l'esito lo decide la revisione, scritta in `data/audit/m07/<chiave>.json`.
 *
 *   npx tsx scripts/audit/sheets.mts            # tutte le ricette dell'insieme M07
 *   npx tsx scripts/audit/sheets.mts B1-01 ...  # solo alcune
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cachePath, type SourceFacts } from './fetch-sources.mts';
import { isoMinutes, nameScore, parseLine, parseYield, type ParsedLine } from './parse-ingredient.ts';

const ROOT = process.cwd();
const OUT = join(ROOT, '.cache', 'audit-sheets');
const readJson = <T,>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;

interface Ing { name: string; qty: number | null; unit: string; optional?: boolean; group?: string }
interface Sheetable {
  key: string;
  number?: number;
  title: string;
  url: string;
  servings: number;
  ingredients: Ing[];
  steps: Array<{ text: string; minutes: number | null }>;
  times: { prep: number; cook: number; total: number };
  complexity: number;
  shape: string;
  origin: 'baseline' | 'm06-iniziale' | 'm06-riserva' | 'm06-buffer';
}

export function m07Set(): Sheetable[] {
  const ids = readJson<Record<string, string>>(join(ROOT, 'data', 'ids.json'));
  const byId = new Map(Object.entries(ids).map(([k, v]) => [v, k]));
  const cat = readJson<{ recipes: Array<Record<string, any>> }>(join(ROOT, 'data', 'recipes.json')).recipes;
  const out: Sheetable[] = cat.map((r) => ({
    key: byId.get(r.id)!,
    number: r.number,
    title: r.title,
    url: r.source.url,
    servings: r.servings,
    ingredients: r.ingredients,
    steps: r.steps,
    times: r.times,
    complexity: r.ratings.complexity,
    shape: r.pasta.shape,
    origin: 'baseline' as const,
  }));
  const plan = readJson<Record<string, string[]>>(join(ROOT, 'data', 'staging', 'm06', 'piano-catalogo.json'));
  const role = (k: string) =>
    plan.initial_candidates!.includes(k) ? 'm06-iniziale' : plan.reserve_candidates!.includes(k) ? 'm06-riserva' : 'm06-buffer';
  for (const r of readJson<Array<Record<string, any>>>(join(ROOT, 'data', 'staging', 'm06', 'candidati-141.json'))) {
    out.push({
      key: r.candidate_id,
      title: r.title_it,
      url: r.source.url,
      servings: r.servings,
      ingredients: r.ingredients,
      steps: r.steps,
      times: { prep: r.prep_min, cook: r.cook_min, total: r.total_min },
      complexity: r.complexity_rating,
      shape: r.pasta_shape,
      origin: role(r.candidate_id) as Sheetable['origin'],
    });
  }
  return out;
}

/** Il catalogo salva l'URL canonico (senza www e senza barra finale): prova anche le varianti scaricate. */
function variants(url: string): string[] {
  const u = new URL(url);
  const hosts = u.hostname.startsWith('www.') ? [u.hostname, u.hostname.slice(4)] : [u.hostname, 'www.' + u.hostname];
  const paths = u.pathname.endsWith('/') ? [u.pathname, u.pathname.slice(0, -1)] : [u.pathname, u.pathname + '/'];
  const out = [url];
  for (const h of hosts) for (const p of paths) out.push(`${u.protocol}//${h}${p}${u.search}`);
  return out;
}
function facts(url: string): SourceFacts | null {
  let fallback: SourceFacts | null = null;
  for (const v of variants(url)) {
    const p = cachePath(v, 'json');
    if (!existsSync(p)) continue;
    const f = readJson<SourceFacts>(p);
    if (f.status === 200) return f;
    fallback ??= f;
  }
  return fallback;
}

function excerpt(f: SourceFacts): string {
  if (!f.textFile || !existsSync(f.textFile)) return '';
  const lines = readFileSync(f.textFile, 'utf8').split('\n');
  const i = lines.findIndex((l) => /^(ingredienti|ingredients)\b/i.test(l) || /\bingredienti\b.*(per|persone|porzioni)/i.test(l));
  const start = Math.max(0, i < 0 ? 0 : i - 3);
  return lines.slice(start, start + (i < 0 ? 120 : 90)).join('\n');
}

const fmt = (n: number | null) => (n === null ? '–' : Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));

export function sheet(s: Sheetable, altUrls: string[]) {
  const main = facts(s.url);
  const alts = altUrls.map((u) => [u, facts(u)] as const);
  const L: string[] = [];
  L.push(`# ${s.key}${s.number ? ` · #${s.number}` : ''} · ${s.title}`, '', `Origine: ${s.origin} · formato ${s.shape} · complessità ${s.complexity}`, '');
  L.push('## Scheda app (attuale)', '', `Porzioni: ${s.servings} · tempi prep ${s.times.prep} / cottura ${s.times.cook} / totale ${s.times.total}`, '');
  for (const i of s.ingredients) L.push(`- ${i.name}: ${fmt(i.qty)} ${i.unit}${i.optional ? ' (facoltativo)' : ''}`);
  L.push('');
  s.steps.forEach((st, n) => L.push(`${n + 1}. [${st.minutes ?? '–'} min] ${st.text}`));
  const summary: Record<string, unknown> = { key: s.key, number: s.number ?? null, origin: s.origin, url: s.url };
  for (const [label, f, url] of [['Fonte principale', main, s.url] as const, ...alts.map(([u, f]) => ['Fonte alternativa', f, u] as const)]) {
    L.push('', `## ${label}: ${url}`, '');
    if (!f) {
      L.push('Non scaricata.');
      continue;
    }
    if (f.status !== 200) {
      L.push(`NON LETTA: ${f.error ?? f.status}`);
      if (label === 'Fonte principale') summary.read = false;
      continue;
    }
    if (label === 'Fonte principale') summary.read = true;
    const r = f.recipe;
    if (r && r.ingredients.length) {
      const y = parseYield(r.yield ?? []);
      L.push(`Dati strutturati: "${r.name ?? ''}" · autore ${r.author ?? '–'} · resa ${y.raw || '–'}${y.ambiguous ? ' (ambigua)' : ''} · prep ${isoMinutes(r.prepTime) ?? '–'} · cottura ${isoMinutes(r.cookTime) ?? '–'} · totale ${isoMinutes(r.totalTime) ?? '–'} min`, '');
      const parsed: ParsedLine[] = r.ingredients.map(parseLine);
      parsed.forEach((p) => L.push(`- ${p.raw}  ⇒  ${p.toTaste ? 'q.b.' : `${fmt(p.qty)}${p.qtyMax ? '–' + fmt(p.qtyMax) : ''} ${p.unit ?? ''}`} ${p.converted ? `[${p.converted}]` : ''}`));
      L.push('', 'Procedimento della fonte:');
      r.instructions.forEach((t, n) => L.push(`${n + 1}. ${t}`));
      if (label === 'Fonte principale') {
        summary.ld = true;
        summary.sourceServings = y.servings;
        summary.yieldAmbiguous = y.ambiguous;
        // confronto automatico (solo suggerimenti)
        L.push('', `## Confronto automatico (a ${s.servings} persone, fonte ${y.servings ?? '?'}): suggerimenti, non esiti`, '');
        let mism = 0;
        let unmatched = 0;
        for (const i of s.ingredients) {
          const best = parsed.map((p) => ({ p, sc: nameScore(i.name, p.name || p.raw) })).sort((a, b) => b.sc - a.sc)[0];
          if (!best || best.sc < 0.5) {
            unmatched++;
            L.push(`- ${i.name}: NESSUNA CORRISPONDENZA nella fonte`);
            continue;
          }
          const p = best.p;
          const exp = p.qty !== null && y.servings ? (p.qty * s.servings) / y.servings : null;
          const sameUnit = p.unit === i.unit;
          const off = exp !== null && i.qty !== null && sameUnit ? Math.abs(i.qty - exp) / exp : null;
          if (off !== null && off > 0.12) mism++;
          L.push(`- ${i.name} ${fmt(i.qty)} ${i.unit} ← "${p.raw}"${exp !== null ? ` ⇒ atteso ${fmt(exp)} ${p.unit}` : p.toTaste ? ' ⇒ q.b.' : ''}${off !== null && off > 0.12 ? '  ⚠ SCOSTAMENTO' : ''}${!sameUnit && exp !== null ? '  ⚠ unità diversa' : ''}`);
        }
        summary.mismatches = mism;
        summary.unmatched = unmatched;
      }
    } else {
      L.push('Nessun dato strutturato: estratto del testo visibile (solo locale).', '', '```', excerpt(f), '```');
      if (label === 'Fonte principale') summary.ld = false;
    }
  }
  writeFileSync(join(OUT, `${s.key}.md`), L.join('\n') + '\n');
  return summary;
}

function main() {
  mkdirSync(OUT, { recursive: true });
  const only = new Set(process.argv.slice(2));
  const extra = readJson<Array<{ key: string; url: string }>>(join(ROOT, 'data', 'staging', 'audit-sources-extra.json'));
  const rows = m07Set()
    .filter((s) => !only.size || only.has(s.key))
    .map((s) => sheet(s, extra.filter((e) => e.key === `${s.key}:alt`).map((e) => e.url)));
  writeFileSync(join(OUT, 'index.json'), JSON.stringify(rows, null, 1));
  const c = (f: (r: Record<string, unknown>) => boolean) => rows.filter(f).length;
  console.log(
    `schede ${rows.length} · fonte letta ${c((r) => r.read === true)} · dati strutturati ${c((r) => r.ld === true)} · con scostamenti ${c((r) => Number(r.mismatches) > 0)} · → ${OUT}`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main();
