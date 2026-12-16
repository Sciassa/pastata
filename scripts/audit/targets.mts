/**
 * Elenco delle fonti da leggere per l'audit M07: ricette attive (data/raw), candidati M06 in staging
 * e fonti alternative proposte dalle correzioni documentate. Una chiave per URL.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export interface AuditTarget {
  key: string; // candidate_id, con suffisso :alt per le fonti alternative
  url: string;
  origin: 'raw' | 'm06' | 'correzione' | 'extra';
}

const DATA = join(process.cwd(), 'data');
const readJson = <T,>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;

export function auditTargets(): AuditTarget[] {
  const out: AuditTarget[] = [];
  const seen = new Set<string>();
  const add = (key: string, url: string | undefined, origin: AuditTarget['origin']) => {
    if (!url || !/^https?:\/\//.test(url)) return;
    const k = `${key}|${url}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ key, url, origin });
  };
  for (const f of readdirSync(join(DATA, 'raw')).filter((f) => f.endsWith('.json')).sort()) {
    for (const r of readJson<Array<{ candidate_id: string; source: { url: string } }>>(join(DATA, 'raw', f)))
      add(r.candidate_id, r.source.url, 'raw');
  }
  const staging = join(DATA, 'staging', 'm06', 'candidati-141.json');
  if (existsSync(staging))
    for (const r of readJson<Array<{ candidate_id: string; source: { url: string } }>>(staging)) add(r.candidate_id, r.source.url, 'm06');
  const extra = join(DATA, 'staging', 'audit-sources-extra.json');
  if (existsSync(extra))
    for (const e of readJson<Array<{ key: string; url: string }>>(extra)) add(e.key, e.url, 'extra');
  return out;
}
