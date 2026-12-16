/**
 * Catalogo vivo (M07): funzioni pure condivise da scoperta settimanale, pubblicazione mensile e test.
 * Nessuna rete qui: solo parsing, deduplica e regole di pubblicazione.
 */
import { canonicalUrl } from '../../src/domain/text';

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
