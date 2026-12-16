/** Lettura dei fatti della fonte dalla cache locale, provando le varianti dell'URL (www, barra finale). */
import { existsSync, readFileSync } from 'node:fs';
import { cachePath, type SourceFacts } from './fetch-sources.mts';

function variants(url: string): string[] {
  const u = new URL(url);
  const hosts = u.hostname.startsWith('www.') ? [u.hostname, u.hostname.slice(4)] : [u.hostname, 'www.' + u.hostname];
  const paths = u.pathname.endsWith('/') ? [u.pathname, u.pathname.slice(0, -1)] : [u.pathname, u.pathname + '/'];
  const out = [url];
  for (const h of hosts) for (const p of paths) out.push(`${u.protocol}//${h}${p}${u.search}`);
  return out;
}
export function facts(url: string): SourceFacts | null {
  for (const v of variants(url)) {
    const p = cachePath(v, 'json');
    if (existsSync(p)) {
      const f = JSON.parse(readFileSync(p, 'utf8')) as SourceFacts;
      if (f.status === 200) return f;
    }
  }
  return null;
}

