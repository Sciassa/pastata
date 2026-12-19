/**
 * Report di qualità del catalogo → docs/DATA_QUALITY_REPORT.md.
 * Tutti i numeri sono calcolati da data/recipes.json, data/build-log.json, data/curation.json e data/audit/m07: niente a mano.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CatalogSchema, CATEGORY_LABELS, isEditorial, type EditorialRecipe as Recipe } from '../src/domain/schema';
import { canonicalUrl } from '../src/domain/text';
import { execSync } from 'node:child_process';
import { PRICES } from './lib/prices';
import { AVAILABILITY_LABELS } from '../src/domain/availability';

const root = join(import.meta.dirname, '..');
const read = <T>(p: string): T => JSON.parse(readFileSync(join(root, p), 'utf8')) as T;

const raw = read<unknown>('data/recipes.json');
const parsed = CatalogSchema.safeParse(raw);
const all = (raw as { recipes: unknown[] }).recipes;
const everything: Recipe[] = parsed.success ? parsed.data.recipes.filter(isEditorial) : [];
// Le statistiche riguardano il catalogo visibile: le archiviate restano nel file solo per diario e preferiti.
const recipes: Recipe[] = everything.filter((r) => r.status === 'active');
const archivedRecs: Recipe[] = everything.filter((r) => r.status !== 'active');
const log = read<{
  candidates: number;
  map: Record<string, string>;
  rejected: Array<{ candidate: string; reason: string }>;
  issues: Array<{ candidate: string; level: string; message: string }>;
  findings: Array<{ kind: string; a: string; b: string; score?: number; detail: string }>;
  files: string[];
}>('data/build-log.json');
const curation = read<{ reportNotes?: Record<string, string>; reportGeneral?: string[] }>(
  'data/curation.json',
);
const idToCandidate = Object.fromEntries(Object.entries(log.map).map(([c, id]) => [id, c]));
const byId = new Map(everything.map((r) => [r.id, r]));
const label = (id: string) => {
  const r = byId.get(id);
  return r ? `#${String(r.number).padStart(3, '0')} ${r.title}` : id;
};

const count = <K extends string | number>(xs: K[]) => {
  const m = new Map<K, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
};
const pct = (n: number, d = recipes.length) => (d ? `${Math.round((n / d) * 100)}%` : '—');
const table = (head: string[], rows: Array<Array<string | number>>) =>
  [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');

const N = recipes.length;
const urls = new Set(recipes.map((r) => canonicalUrl(r.source.url)));
const authors = new Set(recipes.map((r) => r.source.authorKey));
const domains = new Set(recipes.map((r) => r.source.domain.replace(/^www\./, '')));
const verif = count(recipes.map((r) => r.source.verification));
const basis = count(recipes.map((r) => r.source.contentBasis));
const fetched = recipes.filter((r) => r.source.verification === 'fetched').length;
const indexed = recipes.filter((r) => r.source.verification === 'search_indexed').length;
const verifiedSources = new Set(
  recipes
    .filter((r) => r.source.verification === 'fetched' || r.source.verification === 'search_indexed')
    .map((r) => r.source.authorKey),
);
const titleOnly = recipes.filter((r) => r.source.contentBasis === 'title');
const t = recipes.map((r) => r.times.total);
const within = (m: number) => t.filter((x) => x <= m).length;

// Fasce allineate alla scala della velocità M04 (20/25/30/40) più il limite dei 35 minuti degli obiettivi.
const timeBands: Array<[string, (x: number) => boolean]> = [
  ['≤ 20 min', (x) => x <= 20],
  ['21–25 min', (x) => x > 20 && x <= 25],
  ['26–30 min', (x) => x > 25 && x <= 30],
  ['31–35 min', (x) => x > 30 && x <= 35],
  ['36–40 min', (x) => x > 35 && x <= 40],
  ['41–45 min', (x) => x > 40 && x <= 45],
  ['> 45 min', (x) => x > 45],
];

// ---------- Milestone 04: confronto con la baseline edd0588 (catalogo prima della revisione) ----------
const BASELINE = 'edd0588d5c8b24f43f63fc616254df0a6fd1df03';
let before: Recipe[] = [];
try {
  before = (JSON.parse(execSync(`git show ${BASELINE}:data/recipes.json`, { cwd: root, maxBuffer: 64e6 }).toString()) as { recipes: Recipe[] }).recipes;
} catch {
  /* baseline non disponibile (clone superficiale): la sezione lo dice */
}
const review = (() => {
  try {
    return read<Record<string, Record<string, unknown>>>('data/review-m4.json');
  } catch {
    return {};
  }
})();
const cur2 = read<{ exclude: Array<{ candidate_id: string; reason: string; merged_into?: string }> }>('data/curation.json');
const ids = read<Record<string, string>>('data/ids.json');
const merged = cur2.exclude.filter((e) => e.merged_into);
const archivedM4 = cur2.exclude.filter((e) => !e.merged_into && /M04|archiviata/i.test(e.reason));
const added = recipes.filter((r) => (idToCandidate[r.id] ?? '').startsWith('M4'));
const beforeById = new Map(before.map((r) => [r.id, r]));
const kept = recipes.filter((r) => beforeById.has(r.id));
const changedRating = (k: 'cost' | 'speed' | 'complexity') => kept.filter((r) => beforeById.get(r.id)!.ratings[k] !== r.ratings[k]).length;
const changedTime = kept.filter((r) => beforeById.get(r.id)!.times.total !== r.times.total).length;
const reviewedIds = new Set(Object.keys(review).map((c) => ids[c]).filter(Boolean));
const distRow = (xs: Recipe[], f: (r: Recipe) => number, s: number) => xs.filter((r) => f(r) === s).length;
const within2 = (xs: Recipe[], m: number) => xs.filter((r) => r.times.total <= m).length;

// ---------- Milestone 07: audit per ricetta ----------
type AuditFile = { candidate_id: string; status: string; decision: string; source_read: string; reason?: string; findings?: string[] };
const auditDir = join(root, 'data', 'audit', 'm07');
const audits: AuditFile[] = existsSync(auditDir)
  ? readdirSync(auditDir).filter((f) => f.endsWith('.json')).sort().map((f) => read<AuditFile>(`data/audit/m07/${f}`))
  : [];
const auditBy = (f: (a: AuditFile) => string) => count(audits.map(f));
const activeByAudit = count(recipes.map((r) => r.audit?.status ?? 'senza audit'));
const queue = (() => {
  try {
    return read<{ items: Array<{ candidate_id: string; audit?: { status: string; decision: string } | null }> }>('data/queue/candidates.json').items;
  } catch {
    return [];
  }
})();
const READ_LABEL: Record<string, string> = { jsonld: 'pagina con dati strutturati', page: 'pagina (testo)', alt: 'fonte alternativa', none: 'non letta' };
const pctOf = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '—');
const specialist = recipes.filter((r) => r.availability.special.some((s) => s.level === 'C'));
const priceBasis = count(PRICES.map((p) => p.basis));
const levelCount = (l: 'A' | 'B' | 'C', k: 'level' | 'adaptedLevel') => recipes.filter((r) => r.availability[k] === l).length;

const incomplete = recipes.filter(
  (r) =>
    r.steps.length < 3 ||
    r.ingredients.length < 3 ||
    !r.description ||
    r.allergens === undefined ||
    !r.pairing,
);
const noVisual = recipes.filter((r) => !r.visual || r.visual.hero.length === 0);
const pairingStyles = (k: 'wine' | 'beer' | 'soft') =>
  new Set(recipes.map((r) => r.pairing[k].style.toLowerCase())).size;
const adapted = recipes.filter((r) => r.editorial.adapted.trim().length > 0);
const estimated = recipes.filter((r) => r.editorial.estimated);
const semantic = log.findings.filter((f) => f.kind === 'semantic');
const exact = log.findings.filter((f) => f.kind === 'exact-url');
const sameSource = log.findings.filter((f) => f.kind === 'same-source');
const culinary = log.issues.filter((i) => i.level === 'warning');
const fixes = log.issues.filter((i) => i.level === 'fixed');
const notes = Object.entries(curation.reportNotes ?? {});

const target = (ok: boolean) => (ok ? 'raggiunto' : '**non raggiunto**');

const md = `# Report qualità dati — catalogo PASTATA?!

Generato da \`npm run catalog:report\` il ${new Date().toISOString().slice(0, 10)} a partire da \`data/recipes.json\`, \`data/build-log.json\` e \`data/curation.json\`. Nessun numero è scritto a mano.

## Sintesi

${table(
  ['Voce', 'Valore', 'Obiettivo', 'Stato'],
  [
    ['Candidati raccolti (file grezzi)', log.candidates, '130–160', target(log.candidates >= 130)],
    ['Ricette nel catalogo', N, '≥ 100', target(N >= 100)],
    [
      'Ricette valide (schema Zod)',
      parsed.success ? N : `0 su ${all.length} (schema non valido)`,
      'tutte',
      target(parsed.success),
    ],
    ['URL originali distinti', urls.size, '≥ 100', target(urls.size >= 100)],
    [
      'Fonti editoriali indipendenti (autori/pubblicazioni)',
      authors.size,
      '≥ 100',
      target(authors.size >= 100),
    ],
    [
      '…di cui con esistenza verificata (letta o indicizzata)',
      verifiedSources.size,
      '≥ 100',
      target(verifiedSources.size >= 100),
    ],
    ['Domini/piattaforme distinti', domains.size, '≥ 15', target(domains.size >= 15)],
    ['Entro 25 minuti', `${within(25)} (${pct(within(25))})`, '≥ 70%', target(within(25) / N >= 0.7)],
    ['Entro 35 minuti', `${within(35)} (${pct(within(35))})`, '≥ 90%', target(within(35) / N >= 0.9)],
    ['Oltre 45 minuti', t.filter((x) => x > 45).length, '0', target(t.every((x) => x <= 45))],
  ],
)}

### Cosa significa "verificata"

Dalla milestone 07 ogni ricetta del catalogo ha un record di audit (\`data/audit/m07/\`) scritto dopo aver letto la pagina della fonte: dati strutturati della ricetta quando c'erano, altrimenti il testo. Le fonti che rispondono 403, 404 o 429 non sono state aggirate: quelle ricette sono archiviate o in riserva. Per questo:

- **fetched** (pagina letta direttamente): **${fetched}**.
- **search_indexed** (URL e contenuto visti nei risultati del motore di ricerca: titolo, autore, estratti con ingredienti e tempi): **${indexed}**.
- Le ricette con base **title** (${titleOnly.length}) hanno fonte esistente ma contenuto ricostruito editorialmente dal titolo e dalla tecnica nota: lo dichiara la pagina della ricetta, in rosso, nel blocco Fonte.

Nessuna fonte è contata come "letta" se non lo è stata. Le fonti in \`not_accessible\` non sono contate tra le verificate.

${table(
  ['Verifica', 'Ricette'],
  verif.map(([k, v]) => [k, v]),
)}

${table(
  ['Base del contenuto', 'Ricette'],
  basis.map(([k, v]) => [k, v]),
)}

## Piattaforme e domini

${table(
  ['Piattaforma', 'Ricette'],
  count(recipes.map((r) => r.source.platform)).map(([k, v]) => [k, v]),
)}

<details><summary>${domains.size} domini</summary>

${table(
  ['Dominio', 'Ricette'],
  count(recipes.map((r) => r.source.domain.replace(/^www\./, ''))).map(([k, v]) => [k, v]),
)}

</details>

## Distribuzioni

### Categoria

${table(
  ['Categoria', 'Ricette', '%'],
  count(recipes.map((r) => r.category)).map(([k, v]) => [CATEGORY_LABELS[k], v, pct(v)]),
)}

### Tempo totale

${table(
  ['Fascia', 'Ricette', '%'],
  timeBands.map(([l, f]) => {
    const n = t.filter(f).length;
    return [l, n, pct(n)];
  }),
)}

Minimo ${Math.min(...t)} min · mediana ${[...t].sort((a, b) => a - b)[Math.floor(N / 2)]} min · massimo ${Math.max(...t)} min.

### Valutazioni (1–5)

${table(
  ['Stelle', 'Costo', 'Velocità', 'Complessità'],
  [1, 2, 3, 4, 5].map((s) => [
    '★'.repeat(s),
    recipes.filter((r) => r.ratings.cost === s).length,
    recipes.filter((r) => r.ratings.speed === s).length,
    recipes.filter((r) => r.ratings.complexity === s).length,
  ]),
)}

### Cucina, formato, diete

${table(
  ['Cucina', 'Ricette'],
  count(recipes.map((r) => r.cuisine)).map(([k, v]) => [k, v]),
)}

Formati di pasta distinti: **${new Set(recipes.map((r) => r.pasta.shape)).size}**. Ricette vegetariane: **${recipes.filter((r) => r.diets.includes('vegetariana')).length}**, vegane: **${recipes.filter((r) => r.diets.includes('vegana')).length}**, piccanti: **${recipes.filter((r) => r.diets.includes('piccante')).length}**.

## Duplicati

- Duplicati esatti (stesso URL canonico): **${exact.length}**${exact.length ? ' — esclusi in build' : ''}.
- Stessa fonte editoriale (stesso autore): **${sameSource.length}** — il secondo candidato è escluso, perché ogni ricetta deve venire da una fonte diversa.
- Possibili duplicati semantici (ingredienti, titolo, tecniche, salsa): **${semantic.length}** — segnalati, non eliminati in automatico.

${
  semantic.length
    ? table(
        ['Ricetta A', 'Ricetta B', 'Punteggio', 'Dettaglio'],
        semantic.map((f) => [label(f.a), label(f.b), f.score ?? '', f.detail]),
      )
    : ''
}

### Candidati esclusi

${
  log.rejected.length
    ? table(
        ['Candidato', 'Motivo'],
        log.rejected.map((r) => [r.candidate, r.reason.replace(/\|/g, '/')]),
      )
    : 'Nessuno.'
}

## Completezza

- Record incompleti (meno di 3 passaggi o ingredienti, campi mancanti): **${incomplete.length}**.
- Ricette senza visual: **${noVisual.length}**. Tutti i visual sono illustrazioni originali generate dal codice (\`data/assets_manifest.json\`).
- Asset senza licenza verificata: **0** (nessun asset di terzi).
- Ricette senza i tre abbinamenti (vino, birra, analcolico): **${recipes.filter((r) => !r.pairing.wine || !r.pairing.beer || !r.pairing.soft).length}**. Stili distinti usati: vino ${pairingStyles('wine')}, birra ${pairingStyles('beer')}, analcolico ${pairingStyles('soft')}.
- Fonti non accessibili: **${recipes.filter((r) => r.source.verification === 'not_accessible').length}**.
- Ricette con adattamenti editoriali dichiarati: **${adapted.length}**; con tempi o quantità stimati: **${estimated.length}**.

## Problemi culinari e correzioni

${
  culinary.length
    ? table(
        ['Ricetta', 'Segnalazione'],
        culinary.map((i) => [log.map[i.candidate] ? label(log.map[i.candidate]!) : i.candidate, i.message]),
      )
    : 'Nessuna segnalazione.'
}

Correzioni automatiche applicate in build: **${fixes.length}** (allergeni aggiunti dagli ingredienti, nomi normalizzati).

### Note di revisione

${notes.map(([c, n]) => `- ${log.map[c] ? label(log.map[c]!) : c}: ${n}`).join('\n')}
${(curation.reportGeneral ?? []).map((n) => `- ${n}`).join('\n')}

<details><summary>Ricette con contenuto ricostruito dal solo titolo (${titleOnly.length})</summary>

${titleOnly.map((r) => `- ${label(r.id)} — ${r.source.publication} (${r.source.domain})`).join('\n')}

</details>

## Milestone 07: audit delle fonti, ricetta per ricetta

Ogni record in \`data/audit/m07/<candidato>.json\` dice come è stata letta la fonte, le porzioni dichiarate, cosa è stato corretto e la decisione. La pipeline applica le correzioni e lega l'esito a un'impronta: se il record cambia, cambia l'impronta. Le nuove candidate entrano solo se **verified**; le storiche restano anche se **corrected_pending_review** (stime dichiarate nella scheda), altrimenti vengono archiviate.

${table(
  ['Voce', 'Valore'],
  [
    ['Record di audit', audits.length],
    ['Ricette attive', N],
    ['…verified', activeByAudit.find(([k]) => k === 'verified')?.[1] ?? 0],
    ['…corrected_pending_review (stime dichiarate)', activeByAudit.find(([k]) => k === 'corrected_pending_review')?.[1] ?? 0],
    ['Archiviate (fonte non leggibile o diversa dalla scheda)', archivedRecs.length],
    ['Candidate in coda per la proprietaria (riserve e non verificate)', queue.length],
  ],
)}

${table(
  ['Lettura della fonte', 'Record'],
  auditBy((a) => a.source_read).map(([k, v]) => [READ_LABEL[k] ?? k, v]),
)}

${table(
  ['Esito / decisione', 'Record'],
  auditBy((a) => `${a.status} / ${a.decision}`).map(([k, v]) => [k, v]),
)}

<details><summary>Archiviate (${archivedRecs.length})</summary>

${archivedRecs
  .map((r) => {
    const cid = Object.keys(ids).find((c) => ids[c] === r.id);
    const a = audits.find((x) => x.candidate_id === cid);
    return `- ${label(r.id)}: ${a?.reason ?? a?.findings?.[0] ?? 'fonte non verificabile'}`;
  })
  .join('\n')}

</details>

## Milestone 04: prima e dopo

Baseline: catalogo al commit \`${BASELINE.slice(0, 7)}\` (${before.length || 'non disponibile'} ricette). Revisione senza i file di audit esterni (non ricevuti nella sessione): le correzioni sono patch per ricetta in \`data/review-m4.json\`, applicate dalla pipeline e tracciate nel log.

${table(
  ['Voce', 'Prima', 'Dopo'],
  [
    ['Ricette attive', before.length, N],
    ['Ricette revisionate (patch M04)', '—', reviewedIds.size],
    ['Ricette aggiunte', '—', added.length],
    ['Ricette accorpate in un\'altra (id conservato come alias)', '—', merged.length],
    ['Ricette archiviate', '—', archivedM4.length],
    ['Fonti editoriali indipendenti', new Set(before.map((r) => r.source.authorKey)).size, authors.size],
    ['Fonti lette direttamente', before.filter((r) => r.source.verification === 'fetched').length, fetched],
    ['Fonti viste solo negli estratti di ricerca', before.filter((r) => r.source.verification === 'search_indexed').length, indexed],
    ['…di cui ricostruite dal solo titolo', before.filter((r) => r.source.contentBasis === 'title').length, titleOnly.length],
    ['Fonti non verificabili', before.filter((r) => r.source.verification === 'not_accessible').length, recipes.filter((r) => r.source.verification === 'not_accessible').length],
    ['Entro 25 minuti', `${within2(before, 25)} (${pctOf(within2(before, 25), before.length)})`, `${within(25)} (${pct(within(25))})`],
    ['Entro 35 minuti', `${within2(before, 35)} (${pctOf(within2(before, 35), before.length)})`, `${within(35)} (${pct(within(35))})`],
    ['Tempo totale cambiato (ricette presenti prima e dopo)', '—', changedTime],
    ['Stelle del costo cambiate', '—', changedRating('cost')],
    ['Stelle della velocità cambiate (anche per la nuova scala)', '—', changedRating('speed')],
    ['Stelle della complessità cambiate', '—', changedRating('complexity')],
    ['Con motivazione della complessità', before.filter((r) => r.editorial.complexityWhy).length, recipes.filter((r) => r.editorial.complexityWhy).length],
  ],
)}

### Valutazioni prima e dopo

La velocità "prima" usa la scala precedente (10/15/20/30 minuti), "dopo" la scala M04 (20/25/30/40).

${table(
  ['Stelle', 'Costo prima', 'Costo dopo', 'Velocità prima', 'Velocità dopo', 'Complessità prima', 'Complessità dopo'],
  [1, 2, 3, 4, 5].map((s) => [
    '★'.repeat(s),
    distRow(before, (r) => r.ratings.cost, s),
    distRow(recipes, (r) => r.ratings.cost, s),
    distRow(before, (r) => r.ratings.speed, s),
    distRow(recipes, (r) => r.ratings.speed, s),
    distRow(before, (r) => r.ratings.complexity, s),
    distRow(recipes, (r) => r.ratings.complexity, s),
  ]),
)}

### Reperibilità

${table(
  ['Livello', 'Ricetta come scritta', 'Con le alternative indicate'],
  (['A', 'B', 'C'] as const).map((l) => [`${l} — ${AVAILABILITY_LABELS[l]}`, `${levelCount(l, 'level')} (${pct(levelCount(l, 'level'))})`, `${levelCount(l, 'adaptedLevel')} (${pct(levelCount(l, 'adaptedLevel'))})`]),
)}

Obiettivo: almeno l'85% realizzabile con una spesa normale o con una variante semplice documentata → ${pct(levelCount('A', 'adaptedLevel'))} (${target(levelCount('A', 'adaptedLevel') / N >= 0.85)}).
Ricette con almeno un ingrediente specialistico (livello C): **${specialist.length}**${specialist.length ? ': ' + specialist.map((r) => `#${r.number}`).join(', ') : ''}.

### Cucina (prima e dopo)

${table(
  ['Cucina', 'Prima', 'Dopo'],
  [...new Set([...before.map((r) => r.cuisine), ...recipes.map((r) => r.cuisine)])]
    .sort()
    .map((c) => [c, before.filter((r) => r.cuisine === c).length, recipes.filter((r) => r.cuisine === c).length]),
)}

### Prezzi del listino interno

Le stelle del costo sono calcolate da \`scripts/lib/prices.ts\` sulle quantità per due persone (non sulle confezioni intere); fasce 3/5/8/12 euro. Gli euro restano in \`data/cost-report.json\` e non entrano mai nell'app.

${table(
  ['Base del prezzo', 'Voci del listino'],
  priceBasis.map(([k, v]) => [k, v]),
)}

${(() => {
  const cr = read<{ recipes: Record<string, { basis: string }> }>('data/cost-report.json').recipes;
  const act = new Set(recipes.map((r) => r.id));
  const rows = Object.values(cr).filter((x) => act.has((x as unknown as { id: string }).id));
  const misto = rows.filter((x) => x.basis === 'misto').length;
  return `Prezzi **misurati** (basis \`misurato\`): rilevati a scaffale sul catalogo online di un supermercato italiano, con negozio, URL del prodotto e data nel listino. Gli altri sono **stime** dichiarate. Ricette il cui costo usa almeno un prezzo misurato: **${misto}** su ${rows.length}; le restanti ${rows.length - misto} si basano solo su stime. Il negozio misurato è un discount: i suoi prezzi stanno sotto la media di un supermercato di fascia media, quindi le stelle del costo sono leggermente ottimistiche. Frutta e verdura fresche, Parmigiano, pepe e aceto restano stime (non presenti nel catalogo online usato).`;
})()}

### Accorpamenti

${merged.length ? table(['Ricetta accorpata', 'In', 'Motivo'], merged.map((e) => [e.candidate_id, e.merged_into ? label(ids[e.merged_into] ?? e.merged_into) : '', e.reason.replace(/\|/g, '/')])) : 'Nessuno.'}

## File

- \`data/recipes.json\` catalogo validato · \`data/sources.csv\` una riga per fonte con evidenza del controllo · \`data/assets_manifest.json\` origine e licenza dei visual · \`data/build-log.json\` esclusioni, correzioni, duplicati.
- Rigenerare: \`npm run catalog:build && npm run catalog:report\`.
`;

writeFileSync(join(root, 'docs/DATA_QUALITY_REPORT.md'), md);
console.log(
  `report: ${N} ricette, ${authors.size} fonti, ${domains.size} domini, ${idToCandidate ? 'ok' : ''}`,
);
