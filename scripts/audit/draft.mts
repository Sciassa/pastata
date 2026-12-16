/**
 * Audit M07 — bozza di revisione per ricetta, dalla fonte letta (cache locale).
 * Propone le dosi della fonte per le porzioni della fonte; segnala ciò che non torna. Non decide l'esito:
 * la revisione scrive le decisioni (scripts/audit/finalize.mts) e solo allora nasce data/audit/m07/<chiave>.json.
 *
 *   npx tsx scripts/audit/draft.mts B1-01 B1-02 ...   # bozze + riassunto compatto in .cache/audit-drafts/
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isoMinutes, nameScore, parseLine, parseYield, type ParsedLine } from './parse-ingredient.ts';
import { m07Set } from './sheets.mts';
import { facts } from './draft-facts.mts';

const ROOT = process.cwd();
const OUT = join(ROOT, '.cache', 'audit-drafts');
const readJson = <T,>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
const APP_UNITS = new Set(['g', 'kg', 'ml', 'l', 'pz', 'cucchiaio', 'cucchiaino', 'spicchio', 'pizzico', 'qb', 'foglia', 'rametto', 'fetta', 'ciuffo', 'manciata', 'bicchiere', 'scatola', 'vasetto', 'cm']);

/** Unità della fonte → unità dell'app (solo conversioni esatte). */
function toApp(p: ParsedLine): { qty: number | null; unit: string; qty_max?: number; conv?: string } | null {
  if (p.toTaste) return { qty: null, unit: 'qb' };
  if (p.qty === null) return { qty: null, unit: 'qb', conv: 'senza dose nella fonte → q.b.' };
  const k: Record<string, [string, number]> = { kg: ['g', 1000], l: ['ml', 1000], cl: ['ml', 10], dl: ['ml', 100] };
  if (p.unit && k[p.unit]) {
    const [u, f] = k[p.unit]!;
    return { qty: +(p.qty * f).toFixed(1), unit: u, ...(p.qtyMax ? { qty_max: +(p.qtyMax * f).toFixed(1) } : {}), conv: `${p.unit}→${u}` };
  }
  if (p.unit && APP_UNITS.has(p.unit)) return { qty: p.qty, unit: p.unit, ...(p.qtyMax ? { qty_max: p.qtyMax } : {}), ...(p.converted ? { conv: p.converted } : {}) };
  if (!p.unit) return { qty: p.qty, unit: 'pz', ...(p.qtyMax ? { qty_max: p.qtyMax } : {}) };
  if (p.unit === 'oz') return { qty: +(p.qty * 28.35).toFixed(0), unit: 'g', conv: 'oz→g (28,35)' };
  if (p.unit === 'lb') return { qty: +(p.qty * 453.6).toFixed(0), unit: 'g', conv: 'lb→g (453,6)' };
  return null; // cup e altre unità non convertibili in modo esatto
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const fmt = (n: number | null | undefined) => (n === null || n === undefined ? '–' : String(r1(n)).replace('.', ','));
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

function main() {
  mkdirSync(OUT, { recursive: true });
  const keys = process.argv.slice(2);
  const all = m07Set();
  const extra = readJson<Array<{ key: string; url: string }>>(join(ROOT, 'data', 'staging', 'audit-sources-extra.json'));
  const digest: string[] = [];
  for (const s of all.filter((x) => !keys.length || keys.includes(x.key))) {
    const alts = extra.filter((e) => e.key === `${s.key}:alt`).map((e) => e.url);
    let f = facts(s.url);
    let used = s.url;
    if (!f?.recipe?.ingredients.length)
      for (const u of alts) {
        const g = facts(u);
        if (g?.recipe?.ingredients.length) {
          f = g;
          used = u;
          break;
        }
      }
    const rec = f?.recipe;
    const y = rec ? parseYield(rec.yield ?? []) : { servings: null, ambiguous: false, raw: '' };
    const src = rec?.ingredients.map(parseLine) ?? [];
    const srcServ = y.servings;
    const ratio = srcServ ? srcServ / s.servings : 1;
    const usedLines = new Set<number>();
    const ings: Array<Record<string, unknown>> = [];
    const lines: string[] = [];
    for (const i of s.ingredients as Array<Record<string, any>>) {
      const PASTA = /pasta|spaghett|penn[ea]|maccheron|linguin|bucatin|fusill|rigaton|orecchiet|tagliatell|noodle|orzo|risoni|ditalin|paccher|mezz[ei] manich|trofie|casarecc|gnocch|lasagn|fettuccin|tubett|conchigl|farfall|calamarat|pici|vermicell|udon|ramen|cavatapp|maltagliat|strozzapret|reginett|pappardell|lumach|sedanin|tortiglion|scialatiell|fregola|anelletti|ziti|candele|busiate|mafald|capellini|bigoli|tonnarell|chitarra|cannellon|raviol|tortell|agnolott|culurgion|lorighitt|biang|lo mein|macaroni|elbow|shells|bowtie|soba|rice stick|mie/i;
      const cands = src
        .map((p, k) => ({ p, k, sc: Math.max(nameScore(i.name, p.name || p.raw), i.group === 'pasta' && PASTA.test(p.raw) && !/acqua|cottura|water/i.test(p.raw) ? 0.6 : 0) - (usedLines.has(k) ? 0.3 : 0) }))
        .sort((a, b) => b.sc - a.sc);
      const best = cands[0] && cands[0].sc >= 0.5 ? cands[0] : null;
      const base = { name: i.name, group: i.group, essential: i.essential, optional: i.optional, pantry: i.pantry, ...(i.note ? { note: i.note } : {}) };
      let out: Record<string, unknown>;
      let tag: string;
      const m = best ? toApp(best.p) : null;
      if (best && m) {
        usedLines.add(best.k);
        out = { ...base, qty: m.qty, unit: m.unit, ...(m.qty_max ? { qty_max: m.qty_max } : {}) };
        const same = m.unit === i.unit && m.qty !== null && i.qty !== null && Math.abs(m.qty / ratio - i.qty) / i.qty <= 0.12;
        tag = `${same ? '=' : '≠'} ${fmt(i.qty)} ${i.unit} → ${fmt(m.qty)}${m.qty_max ? '–' + fmt(m.qty_max) : ''} ${m.unit}${m.conv ? ` [${m.conv}]` : ''}  «${cut(best.p.raw, 50)}»`;
      } else {
        out = { ...base, qty: i.qty === null ? null : r1(i.qty * ratio), unit: i.unit };
        tag = best
          ? `? ${fmt(i.qty)} ${i.unit} → (app ×${r1(ratio)}) ${fmt(out.qty as number)} ${i.unit}  unità fonte non convertibile «${cut(best.p.raw, 50)}»`
          : `+ ${fmt(i.qty)} ${i.unit} → (app ×${r1(ratio)}) ${fmt(out.qty as number)} ${i.unit}  NON NELLA FONTE`;
        if (best) usedLines.add(best.k);
      }
      ings.push(out);
      lines.push(`  ${cut(i.name, 34).padEnd(34)} ${tag}`);
    }
    const missing = src.filter((_, k) => !usedLines.has(k)).map((p) => p.raw);
    const draft = {
      key: s.key,
      origin: s.origin,
      number: s.number ?? null,
      title: s.title,
      read: rec?.ingredients.length ? 'jsonld' : f ? 'page' : 'none',
      source_url: used,
      source_servings: srcServ,
      yield_raw: y.raw,
      source_times: rec ? { prep: isoMinutes(rec.prepTime), cook: isoMinutes(rec.cookTime), total: isoMinutes(rec.totalTime) } : null,
      app: { servings: s.servings, times: s.times, complexity: s.complexity, steps: s.steps },
      proposal: { servings: srcServ ?? s.servings, ingredients: ings },
      source_only: missing,
    };
    writeFileSync(join(OUT, `${s.key}.json`), JSON.stringify(draft, null, 1));
    const st = draft.source_times;
    digest.push(
      `== ${s.key}${s.number ? ' #' + s.number : ''} [${s.origin}] ${s.title} · ${s.shape} · cx${s.complexity}`,
      `  fonte ${draft.read}${used !== s.url ? ' (ALT ' + used + ')' : ''} · resa "${cut(y.raw, 30)}"→${srcServ ?? '?'}${y.ambiguous ? ' AMBIGUA' : ''} · tempi fonte ${st ? `${st.prep ?? '–'}/${st.cook ?? '–'}/${st.total ?? '–'}` : '–'} · app ${s.servings}p ${s.times.prep}/${s.times.cook}/${s.times.total}`,
      ...lines,
      ...(missing.length ? [`  SOLO FONTE: ${missing.map((x) => cut(x, 60)).join(' | ')}`] : []),
    );
    if (rec) {
      const t = rec.instructions.join(' ').replace(/\s+/g, ' ');
      digest.push(`  PROC FONTE: ${cut(t, 900)}`);
    } else if (f?.textFile && existsSync(f.textFile)) {
      digest.push(`  (nessun JSON-LD: testo in ${f.textFile})`);
    } else digest.push('  FONTE NON LETTA');
    const ABS = /\b(?:\d+(?:[.,]\d+)?\s?(?:g|kg|ml|l|cl|dl)\b|(?:un|uno|una|due|tre|quattro|cinque|sei|mezzo|mezza)\s+(?:cucchia\w+|spicch\w+|limon\w|aranc\w+|uov[ao]|tuorl\w|bicchier\w|tazz\w|bustin\w|lattin\w|scatolett\w|fett\w|manciat\w|noce di burro|filetti|acciugh\w+))/gi;
    const abs = s.steps.flatMap((x, n) => [...x.text.matchAll(ABS)].map((m) => `${n + 1}:"${m[0]}"`));
    if (abs.length) digest.push(`  DOSI NEI PASSAGGI: ${abs.join(' ')}`);
    digest.push(`  PROC APP: ${s.steps.map((x, n) => `${n + 1}[${x.minutes ?? '–'}] ${cut(x.text, 110)}`).join(' ')}`, '');
  }
  const name = keys.length ? `digest-${keys[0]}-${keys.length}.txt` : 'digest-all.txt';
  writeFileSync(join(OUT, name), digest.join('\n'));
  console.log(join(OUT, name));
}

main();
