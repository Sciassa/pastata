import { createHash } from 'node:crypto';
/**
 * Catalogo vivo (M07): funzioni pure condivise da scoperta settimanale, pubblicazione mensile e test.
 * Nessuna rete qui: solo parsing, deduplica e regole di pubblicazione.
 */
import { canonicalUrl, shortHash } from '../../src/domain/text';

export interface FeedItem {
  title: string;
  url: string;
  publishedAt: string | null;
}

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** RSS 2.0 e Atom, solo titolo, link e data: nessun testo della ricetta viene conservato. */
export function parseFeed(xml: string): FeedItem[] {
  const out: FeedItem[] = [];
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>|<entry\b[\s\S]*?<\/entry>/g) ?? [];
  for (const b of blocks) {
    const title = decode(b.match(/<title\b[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? '');
    const link =
      decode(b.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '') ||
      (b.match(/<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/)?.[1] ?? b.match(/<link\b[^>]*href=["']([^"']+)["']/)?.[1] ?? '');
    const date = decode(b.match(/<(?:pubDate|published|updated)>([\s\S]*?)<\/(?:pubDate|published|updated)>/)?.[1] ?? '');
    if (!title || !/^https:\/\//.test(link)) continue;
    const t = Date.parse(date);
    out.push({ title: title.slice(0, 160), url: link, publishedAt: Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null });
  }
  return out;
}

/** Solo pasta: titoli che nominano un formato o la parola pasta (italiano e inglese), non dolci né risotti. */
const PASTA = /\b(pasta|spaghett\w*|penne|rigaton\w*|maccheron\w*|bucatin\w*|linguin\w*|fusill\w*|orecchiette|paccheri|mezze maniche|trofie|casarecce|tagliatelle|pappardelle|fettuccine|lasagn\w*|gnocch\w*|ditalini|tubetti|conchiglie|farfalle|calamarata|pici|vermicelli|noodles?|udon|ramen|orzo|risoni|tortellini|ravioli|agnolotti|cannelloni|anelletti|carbonara|amatriciana|gricia|cacio e pepe|mac and cheese|macaroni|lo mein|chow mein|pad thai)\b/i;
const EXCLUDE = /\b(dolc\w*|torta|biscott\w*|risotto|pizza|frolla|brioche|sfoglia|crostata|plumcake|cake|cheesecake|cookies?|pane|phillo|fillo|filo|bris[eè]e?)\b|bris[ée]e/i;

export function isPastaTitle(title: string): boolean {
  return PASTA.test(title) && !EXCLUDE.test(title.replace(/pasta (sfoglia|frolla|brisè|brisée)/i, 'sfoglia'));
}

export interface DiscoveredItem {
  url: string;
  title: string;
  source: string;
  foundAt: string;
  publishedAt: string | null;
}

/** Unisce le novità alla coda: deduplica per URL canonico contro catalogo, staging e coda; tiene le più recenti. */
export function mergeDiscovered(
  queue: DiscoveredItem[],
  found: Array<FeedItem & { source: string }>,
  known: Set<string>,
  today: string,
  opts: { maxAgeDays?: number; max?: number } = {},
): { queue: DiscoveredItem[]; added: DiscoveredItem[] } {
  const maxAge = opts.maxAgeDays ?? 120;
  const max = opts.max ?? 60;
  const seen = new Set([...known].map(canonicalUrl));
  for (const q of queue) seen.add(canonicalUrl(q.url));
  const added: DiscoveredItem[] = [];
  for (const f of found) {
    const key = canonicalUrl(f.url);
    if (seen.has(key) || !isPastaTitle(f.title)) continue;
    seen.add(key);
    added.push({ url: f.url, title: f.title, source: f.source, foundAt: today, publishedAt: f.publishedAt });
  }
  const cutoff = Date.parse(today) - maxAge * 86400000;
  const next = [...added, ...queue].filter((q) => Date.parse(q.foundAt) >= cutoff).slice(0, max);
  return { queue: next, added };
}

export interface Approval {
  hash: string;
  approvedAt: string;
  /** Approvazione ritirata da un rollback: la stessa versione non si ripubblica da sola. */
  revoked?: string;
}
export interface RemoteDecision {
  candidate_id: string;
  hash: string;
  decision: 'approve' | 'reject';
  decided_at: string;
}
export interface QueueCandidate {
  id: string;
  audit: { status: string; hash: string } | null;
}

/**
 * Regola di pubblicazione: una candidata entra solo se l'owner l'ha approvata con la stessa impronta dei dati
 * attuali e l'audit è "verified". Un rifiuto più recente prevale. Le approvazioni ritirate non tornano.
 */
export function selectApprovals(
  decisions: RemoteDecision[],
  candidates: QueueCandidate[],
  current: Record<string, Approval>,
): { approvals: Record<string, Approval>; added: string[]; stale: string[]; skipped: string[] } {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const latest = new Map<string, RemoteDecision>();
  for (const d of [...decisions].sort((a, b) => a.decided_at.localeCompare(b.decided_at))) latest.set(d.candidate_id, d);
  const approvals = structuredClone(current);
  const added: string[] = [];
  const stale: string[] = [];
  const skipped: string[] = [];
  for (const [id, d] of latest) {
    if (d.decision !== 'approve') continue;
    const c = byId.get(id);
    if (!c?.audit) {
      skipped.push(id);
      continue;
    }
    if (c.audit.hash !== d.hash) {
      stale.push(id); // dati cambiati dopo l'approvazione: serve una nuova approvazione
      continue;
    }
    if (c.audit.status !== 'verified') {
      skipped.push(id);
      continue;
    }
    const prev = approvals[id];
    if (prev && prev.hash === d.hash) continue; // già pubblicata, oppure ritirata: non si ripubblica
    approvals[id] = { hash: d.hash, approvedAt: d.decided_at.slice(0, 10) };
    added.push(id);
  }
  return { approvals, added, stale, skipped };
}

/** Audit come lo legge la pipeline (sottoinsieme usato per impronta ed esito). */
export interface StagedAudit {
  status: string;
  decision: string;
  source_url?: string;
  source_servings: number | null;
  patch: Record<string, unknown>;
  findings: string[];
}

/**
 * Impronta dell'intera versione pubblicabile di una candidata: record grezzo, revisione e audit completo.
 * L'approvazione dell'owner vale solo per questa impronta.
 */
export function candidateVersionHash(raw: unknown, review: unknown, a: StagedAudit): string {
  return shortHash(
    JSON.stringify({ raw, review: review ?? null, audit: { s: a.status, d: a.decision, u: a.source_url, n: a.source_servings, p: a.patch, f: a.findings } }),
    12,
  );
}

/**
 * Esito di una candidata della coda: attiva (pubblicata), archiviata (era pubblicata, poi ritirata o cambiata dopo
 * l'approvazione: resta consultabile da diario e preferiti) oppure solo in coda.
 */
export function stagedOutcome(
  a: StagedAudit | undefined,
  approval: Approval | undefined,
  versionHash: string | null,
): { outcome: 'active' | 'archived' | 'queue'; ownerApproved: boolean } {
  const ownerApproved = Boolean(a && approval && !approval.revoked && approval.hash === versionHash && a.status === 'verified' && a.decision !== 'reject');
  if (a && a.status === 'verified' && (a.decision === 'publish' || ownerApproved)) return { outcome: 'active', ownerApproved };
  return { outcome: approval ? 'archived' : 'queue', ownerApproved };
}

/**
 * Quantità assolute scritte in un passaggio: non seguirebbero lo slider delle persone. Pesi e volumi (tranne l'acqua),
 * pezzi contati (uova, tuorli, spicchi, dadi) e cucchiai "di" un ingrediente (non il cucchiaio di legno).
 */
export function stepQuantities(text: string): string[] {
  const out: string[] = [];
  const m = text.match(/\b\d+(?:[.,]\d+)?\s?(?:g|kg|ml|l|cl|dl|grammi|litri?)\b(?!\s*(?:di\s|d['’])acqua)/i);
  if (m) out.push(m[0]);
  const c = text.match(/\b(?:\d+|due|tre|quattro|cinque|sei|otto|uno|una|un)\s+(?:uova|uovo|tuorli|tuorlo|albumi|spicchi|spicchio|dadi|dado|cucchiai(?:ni)?\s+di|cucchiaio\s+di|cucchiaino\s+di)\b(?!\s*legno)/i);
  if (c) out.push(c[0]);
  return out;
}

/**
 * Requisiti di una ricetta attiva del catalogo statico (M08), usati da `catalog:check`:
 * record di audit presente e `verified`, nessuna quantità assoluta nei passaggi. Restituisce il problema o null.
 */
export function activeRecipeProblem(r: { id: string; audit?: { status: string } | null; steps: ReadonlyArray<{ text: string }> }): string | null {
  if (!r.audit) return `ricetta attiva senza audit ${r.id}`;
  if (r.audit.status !== 'verified') return `ricetta attiva non verificata ${r.id} (${r.audit.status})`;
  for (const [k, st] of r.steps.entries()) {
    const q = stepQuantities(st.text)[0];
    if (q) return `${r.id}: passaggio ${k + 1} con quantità assoluta "${q}" (non segue le persone)`;
  }
  return null;
}

/** Porzioni dedotte (conversione C2): la fonte dà le quantità ma non dichiara per quante persone. */
export function servingsEstimated(a: { findings: readonly string[] }): boolean {
  return a.findings.some((f) => /\bC2\b/.test(f) && /non dichiara le porzioni/i.test(f));
}


/**
 * Elenco delle ricette statiche attive e archiviate di questa versione del catalogo, scritto in
 * worker/static-catalog.json e incluso nel Worker: sito e server partono dallo stesso deploy con lo stesso elenco
 * (il server lo usa per distinguere le ricette di base da quelle create nell'app). `version` è l'impronta dei due elenchi.
 */
export function staticCatalogFor(recipes: ReadonlyArray<{ id: string; status: string }>): { version: string; activeIds: string[]; archivedIds: string[] } {
  const activeIds = recipes.filter((r) => r.status === 'active').map((r) => r.id).sort();
  const archivedIds = recipes.filter((r) => r.status !== 'active').map((r) => r.id).sort();
  const version = createHash('sha256').update(JSON.stringify([activeIds, archivedIds])).digest('hex').slice(0, 16);
  return { version, activeIds, archivedIds };
}

interface VisibleTexts {
  title: string;
  description: string;
  ingredients: Array<{ name: string; note?: string }>;
  steps: Array<{ text: string }>;
  substitutions: string[];
  mistakes: string[];
  foodSafety: string[];
}

/** Sostituisce i testi di lavorazione con quelli per chi cucina (data/public-texts.json). Un testo vuoto toglie la nota. */
export function publicTexts<T extends VisibleTexts>(r: T, texts: Record<string, string>): T {
  const line = (t: string) => texts[t] ?? t;
  const lines = (list: string[]) => list.map(line).filter(Boolean);
  return {
    ...r,
    ingredients: r.ingredients.map(({ note, ...i }) => (note && line(note) ? { ...i, note: line(note) } : i)),
    substitutions: lines(r.substitutions),
    mistakes: lines(r.mistakes),
    foodSafety: lines(r.foodSafety),
  };
}

/** Parole di chi lavora al catalogo (fonte, milestone, revisioni) o misure americane: chi cucina non deve vederle. */
const INTERNAL = /\bfont[ei]\b|\bM\d{2}\b|\baccorpat[aeio]\b|\bnel procedimento\b|\bvariante dichiarata\b|\baudit\b|\b(cups?|oz|lb|pint)\b/i;

export function internalWording(r: VisibleTexts): string | null {
  const all = [r.title, r.description, ...r.ingredients.flatMap((i) => [i.name, i.note ?? '']), ...r.steps.map((s) => s.text), ...r.substitutions, ...r.mistakes, ...r.foodSafety];
  return all.find((t) => INTERNAL.test(t)) ?? null;
}
