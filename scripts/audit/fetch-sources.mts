/**
 * Audit M07 — scarica le pagine fonte e ne estrae i dati strutturati della ricetta (schema.org/Recipe).
 *
 *   npx tsx scripts/audit/fetch-sources.mts [--only <chiave,...>] [--refresh]
 *
 * - Le pagine e i testi completi restano in `.cache/sources/` (gitignored): nel repository vanno solo
 *   prove sintetiche e dati strutturati, mai testi integrali dei creator.
 * - Rispettoso: rispetta robots.txt (User-agent: *), una richiesta alla volta per sito, pausa tra
 *   richieste allo stesso sito, nessun login, nessun aggiramento di paywall o CAPTCHA.
 * - Usa curl (passa dal proxy e dal bundle CA dell'ambiente).
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { auditTargets, type AuditTarget } from './targets.mts';

const run = promisify(execFile);
const CACHE = join(process.cwd(), '.cache', 'sources');
const UA = 'Mozilla/5.0 (compatible; PASTATA-recipe-audit/1.0; verifica fonti per un ricettario personale)';
const PER_HOST_GAP_MS = 1500;
const CONCURRENCY = 6;

export interface SourceFacts {
  key: string;
  url: string;
  finalUrl?: string;
  status: number;
  fetchedAt: string;
  robotsAllowed: boolean;
  error?: string;
  recipe?: {
    name?: string;
    author?: string;
    yield?: string[];
    ingredients: string[];
    instructions: string[];
    prepTime?: string;
    cookTime?: string;
    totalTime?: string;
  };
  /** Testo visibile della pagina (solo cache locale), per le pagine senza dati strutturati. */
  textFile?: string;
}

const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 16);
export const cachePath = (url: string, ext: string) => join(CACHE, `${hash(url)}.${ext}`);

async function curl(url: string): Promise<{ status: number; body: string; finalUrl: string }> {
  const marker = '\n__PASTATA_META__';
  const { stdout } = await run(
    'curl',
    ['-sL', '--compressed', '-m', '40', '--max-redirs', '6', '-A', UA, '-H', 'Accept-Language: it-IT,it;q=0.9,en;q=0.8',
      '-w', `${marker}%{http_code} %{url_effective}`, url],
    { maxBuffer: 30 * 1024 * 1024 },
  ).catch((e: { stdout?: string; message: string }) => ({ stdout: e.stdout ?? `${marker}000 ${url}` }));
  const i = stdout.lastIndexOf(marker);
  const [code, finalUrl] = stdout.slice(i + marker.length).split(' ');
  return { status: Number(code), body: stdout.slice(0, i), finalUrl: finalUrl ?? url };
}

// ---------- robots.txt ----------
const robots = new Map<string, Promise<string[]>>();
function disallowRules(origin: string): Promise<string[]> {
  if (!robots.has(origin)) {
    robots.set(
      origin,
      curl(`${origin}/robots.txt`).then(({ status, body }) => {
        if (status !== 200) return [];
        const rules: string[] = [];
        let applies = false;
        for (const raw of body.split(/\r?\n/)) {
          const line = raw.replace(/#.*/, '').trim();
          const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
          if (!m) continue;
          const [, k, v] = m;
          if (k!.toLowerCase() === 'user-agent') applies = v === '*';
          else if (applies && k!.toLowerCase() === 'disallow' && v) rules.push(v);
        }
        return rules;
      }),
    );
  }
  return robots.get(origin)!;
}
async function allowedByRobots(url: string): Promise<boolean> {
  const u = new URL(url);
  const rules = await disallowRules(u.origin);
  const path = u.pathname + u.search;
  return !rules.some((r) => {
    const re = new RegExp('^' + r.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    return re.test(path);
  });
}

// ---------- estrazione ----------
const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;|&rsquo;|&#8217;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
const clean = (s: unknown) => decode(String(s ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

function findRecipe(node: unknown): Record<string, unknown> | undefined {
  if (!node || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipe(n);
      if (r) return r;
    }
    return undefined;
  }
  const o = node as Record<string, unknown>;
  const t = o['@type'];
  if (t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'))) return o;
  for (const k of ['@graph', 'mainEntity', 'itemListElement']) {
    const r = findRecipe(o[k]);
    if (r) return r;
  }
  return undefined;
}

function flattenInstructions(x: unknown): string[] {
  if (!x) return [];
  if (typeof x === 'string') return x.split(/\n+/).map(clean).filter(Boolean);
  if (Array.isArray(x)) return x.flatMap(flattenInstructions);
  const o = x as Record<string, unknown>;
  if (o['@type'] === 'HowToSection') return [`## ${clean(o.name)}`, ...flattenInstructions(o.itemListElement)];
  return [clean(o.text ?? o.name)].filter(Boolean);
}

export function extractRecipe(html: string): SourceFacts['recipe'] | undefined {
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1]!.trim());
    } catch {
      try {
        data = JSON.parse(m[1]!.trim().replace(/[\u0000-\u001f]+/g, ' '));
      } catch {
        continue;
      }
    }
    const r = findRecipe(data);
    if (!r) continue;
    const arr = (v: unknown) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
    const author = arr(r.author)
      .map((a) => (typeof a === 'string' ? a : clean((a as Record<string, unknown>).name)))
      .filter(Boolean)
      .join(', ');
    return {
      name: clean(r.name),
      author: author || undefined,
      yield: arr(r.recipeYield).map(clean).filter(Boolean),
      ingredients: arr(r.recipeIngredient ?? r.ingredients).map(clean).filter(Boolean),
      instructions: flattenInstructions(r.recipeInstructions),
      prepTime: r.prepTime ? String(r.prepTime) : undefined,
      cookTime: r.cookTime ? String(r.cookTime) : undefined,
      totalTime: r.totalTime ? String(r.totalTime) : undefined,
    };
  }
  return undefined;
}

export function visibleText(html: string): string {
  return decode(
    html
      .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<(br|\/p|\/li|\/h\d|\/div|\/tr)[^>]*>/gi, '\n')
      .replace(/<li[^>]*>/gi, '\n• ')
      .replace(/<[^>]+>/g, ' '),
  )
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

// ---------- coda ----------
const lastHit = new Map<string, number>();
async function politeFetch(t: AuditTarget, refresh: boolean): Promise<SourceFacts> {
  const factsFile = cachePath(t.url, 'json');
  if (!refresh && existsSync(factsFile)) {
    const prev = JSON.parse(readFileSync(factsFile, 'utf8')) as SourceFacts;
    if (prev.status === 200) return { ...prev, key: t.key };
  }
  const host = new URL(t.url).host;
  const facts: SourceFacts = { key: t.key, url: t.url, status: 0, fetchedAt: new Date().toISOString(), robotsAllowed: true };
  facts.robotsAllowed = await allowedByRobots(t.url).catch(() => true);
  if (!facts.robotsAllowed) {
    facts.error = 'robots.txt non consente la lettura automatica: verificare a mano';
    writeFileSync(factsFile, JSON.stringify(facts, null, 1));
    return facts;
  }
  const wait = (lastHit.get(host) ?? 0) + PER_HOST_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastHit.set(host, Date.now());
  const res = await curl(t.url);
  facts.status = res.status;
  facts.finalUrl = res.finalUrl;
  if (res.status === 200 && res.body) {
    writeFileSync(cachePath(t.url, 'html'), res.body);
    facts.recipe = extractRecipe(res.body);
    const txt = cachePath(t.url, 'txt');
    writeFileSync(txt, visibleText(res.body));
    facts.textFile = txt;
  } else facts.error = `HTTP ${res.status}`;
  writeFileSync(factsFile, JSON.stringify(facts, null, 1));
  return facts;
}

async function main() {
  mkdirSync(CACHE, { recursive: true });
  const onlyIdx = process.argv.indexOf('--only');
  const only = onlyIdx > 0 ? new Set(process.argv[onlyIdx + 1]!.split(',')) : null;
  const refresh = process.argv.includes('--refresh');
  const targets = auditTargets().filter((t) => !only || only.has(t.key));
  const busyHosts = new Set<string>();
  const queue = [...targets];
  const results: SourceFacts[] = [];
  let done = 0;
  async function worker() {
    while (queue.length) {
      const i = queue.findIndex((t) => !busyHosts.has(new URL(t.url).host));
      if (i < 0) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }
      const t = queue.splice(i, 1)[0]!;
      const host = new URL(t.url).host;
      busyHosts.add(host);
      try {
        results.push(await politeFetch(t, refresh));
      } catch (e) {
        results.push({ key: t.key, url: t.url, status: 0, fetchedAt: new Date().toISOString(), robotsAllowed: true, error: String(e) });
      } finally {
        busyHosts.delete(host);
      }
      if (++done % 20 === 0) console.log(`${done}/${targets.length}`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  const ok = results.filter((r) => r.status === 200);
  const ld = ok.filter((r) => r.recipe && r.recipe.ingredients.length);
  console.log(`fonti: ${results.length} · lette ${ok.length} · con dati strutturati ${ld.length} · non lette ${results.length - ok.length}`);
  for (const r of results.filter((x) => x.status !== 200)) console.log(`  NON LETTA ${r.key} ${r.url} — ${r.error}`);
  writeFileSync(join(CACHE, 'index.json'), JSON.stringify(results.sort((a, b) => a.key.localeCompare(b.key)), null, 1));
}

if (import.meta.url === `file://${process.argv[1]}`) void main();
