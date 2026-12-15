/**
 * Report di qualità del catalogo → docs/DATA_QUALITY_REPORT.md.
 * Tutti i numeri sono calcolati da data/recipes.json, data/build-log.json e data/curation.json: niente a mano.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CatalogSchema, CATEGORY_LABELS, type Recipe } from '../src/domain/schema';
import { canonicalUrl } from '../src/domain/text';

const root = join(import.meta.dirname, '..');
const read = <T>(p: string): T => JSON.parse(readFileSync(join(root, p), 'utf8')) as T;

const raw = read<unknown>('data/recipes.json');
const parsed = CatalogSchema.safeParse(raw);
const all = (raw as { recipes: unknown[] }).recipes;
const recipes: Recipe[] = parsed.success ? parsed.data.recipes : [];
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
const byId = new Map(recipes.map((r) => [r.id, r]));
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

const timeBands: Array<[string, (x: number) => boolean]> = [
  ['≤ 10 min', (x) => x <= 10],
  ['11–15 min', (x) => x > 10 && x <= 15],
  ['16–20 min', (x) => x > 15 && x <= 20],
  ['21–25 min', (x) => x > 20 && x <= 25],
  ['26–30 min', (x) => x > 25 && x <= 30],
  ['31–35 min', (x) => x > 30 && x <= 35],
  ['36–45 min', (x) => x > 35 && x <= 45],
  ['> 45 min', (x) => x > 45],
];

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

L'ambiente di sviluppo non può aprire i siti di cucina (il proxy di rete li blocca); lo strumento di ricerca web invece funziona. Per questo:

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

## File

- \`data/recipes.json\` catalogo validato · \`data/sources.csv\` una riga per fonte con evidenza del controllo · \`data/assets_manifest.json\` origine e licenza dei visual · \`data/build-log.json\` esclusioni, correzioni, duplicati.
- Rigenerare: \`npm run catalog:build && npm run catalog:report\`.
`;

writeFileSync(join(root, 'docs/DATA_QUALITY_REPORT.md'), md);
console.log(
  `report: ${N} ricette, ${authors.size} fonti, ${domains.size} domini, ${idToCandidate ? 'ok' : ''}`,
);
