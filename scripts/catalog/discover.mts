/**
 * Catalogo vivo — scoperta settimanale (GitHub Actions, gratuita). Legge i feed RSS pubblici delle fonti in
 * data/queue/sources.json, tiene solo titoli di pasta non già presenti, e aggiorna data/queue/discovered.json.
 * Non pubblica nulla: le novità sono link da valutare per l'owner. Nessun testo delle ricette viene salvato.
 * Rispettosa: robots.txt, una richiesta per feed, user agent dichiarato, timeout, nessun login.
 *
 *   npx tsx scripts/catalog/discover.mts [--dry]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mergeDiscovered, parseFeed, type DiscoveredItem, type FeedItem } from './lib';

const ROOT = process.cwd();
const UA = 'Mozilla/5.0 (compatible; PASTATA-catalog-discovery/1.0; ricettario personale, solo titoli e link)';
const readJson = <T,>(p: string, f: T): T => (existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : f);

async function get(url: string): Promise<{ status: number; body: string }> {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
  return { status: res.status, body: res.status === 200 ? (await res.text()).slice(0, 3_000_000) : '' };
}

/** robots.txt, gruppo User-agent: * — regole Disallow per prefisso (sufficiente per i percorsi dei feed). */
async function allowed(url: string): Promise<boolean> {
  const u = new URL(url);
  try {
    const { status, body } = await get(`${u.origin}/robots.txt`);
    if (status !== 200) return true;
    let inStar = false;
    const rules: string[] = [];
    for (const raw of body.split('\n')) {
      const line = raw.replace(/#.*/, '').trim();
      const [k, ...rest] = line.split(':');
      const v = rest.join(':').trim();
      if (/^user-agent$/i.test(k ?? '')) inStar = v === '*';
      else if (inStar && /^disallow$/i.test(k ?? '') && v) rules.push(v);
    }
    return !rules.some((r) => u.pathname.startsWith(r));
  } catch {
    return true;
  }
}

async function main() {
  const dry = process.argv.includes('--dry');
  const sources = readJson<Array<{ name: string; feed: string }>>(join(ROOT, 'data', 'queue', 'sources.json'), []);
  const queuePath = join(ROOT, 'data', 'queue', 'discovered.json');
  const queue = readJson<{ updatedAt: string | null; items: DiscoveredItem[] }>(queuePath, { updatedAt: null, items: [] });
  const known = new Set<string>();
  for (const r of readJson<{ recipes: Array<{ source: { url: string } }> }>(join(ROOT, 'data', 'recipes.json'), { recipes: [] }).recipes) known.add(r.source.url);
  for (const r of readJson<Array<{ source: { url: string } }>>(join(ROOT, 'data', 'staging', 'm06', 'candidati-141.json'), [])) known.add(r.source.url);

  const found: Array<FeedItem & { source: string }> = [];
  const report: string[] = [];
  for (const s of sources) {
    try {
      if (!(await allowed(s.feed))) {
        report.push(`${s.name}: robots.txt non consente il feed, saltato`);
        continue;
      }
      const { status, body } = await get(s.feed);
      if (status !== 200) {
        report.push(`${s.name}: HTTP ${status}`);
        continue;
      }
      const items = parseFeed(body);
      found.push(...items.map((i) => ({ ...i, source: s.name })));
      report.push(`${s.name}: ${items.length} voci`);
    } catch (e) {
      report.push(`${s.name}: errore ${(e as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  const today = new Date().toISOString().slice(0, 10);
  const { queue: next, added } = mergeDiscovered(queue.items, found, known, today);
  console.log(report.join('\n'));
  console.log(`nuove candidate da valutare: ${added.length}${added.length ? '\n' + added.map((a) => `  + ${a.title} — ${a.url}`).join('\n') : ''}`);
  const changed = JSON.stringify(next) !== JSON.stringify(queue.items);
  if (!dry && changed) writeFileSync(queuePath, JSON.stringify({ updatedAt: today, items: next }, null, 1) + '\n');
  if (process.env.GITHUB_OUTPUT) writeFileSync(process.env.GITHUB_OUTPUT, `changed=${changed && !dry}\n`, { flag: 'a' });
}

void main();
