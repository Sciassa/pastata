/**
 * Catalogo vivo — pubblicazione mensile (GitHub Actions). Porta nel repository SOLO le candidate che l'owner ha
 * approvato dall'app con l'impronta dei dati attuali e audit "verified". Nessuna approvazione automatica.
 *
 * Legge le decisioni con la chiave pubblica (anon) di Supabase: le RLS consentono all'anonimo solo
 * candidate_id/impronta/esito/data, e solo l'owner può scriverle. Senza configurazione: nessuna operazione.
 *
 *   SUPABASE_URL=… SUPABASE_ANON_KEY=… npx tsx scripts/catalog/publish-approved.mts [--dry]
 *   npx tsx scripts/catalog/publish-approved.mts --rollback <release>   # ritira le approvazioni di una pubblicazione
 *
 * Il workflow poi rigenera il catalogo, esegue i controlli e, solo se tutto passa, fa il commit.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { countActive, MAX_ACTIVE_RECIPES, type RecipeRow } from '../../src/domain/reconcile';
import { selectApprovals, type Approval, type QueueCandidate, type RemoteDecision } from './lib';

const ROOT = process.cwd();
const MAX_ACTIVE = MAX_ACTIVE_RECIPES;
const DATA = join(ROOT, 'data');
const readJson = <T,>(p: string, f: T): T => (existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : f);
const out = (k: string, v: string) => process.env.GITHUB_OUTPUT && writeFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`, { flag: 'a' });

interface Release {
  id: string;
  date: string;
  kind: 'publish' | 'rollback';
  added: Array<{ id: string; hash: string }>;
  note: string;
}

async function main() {
  const dry = process.argv.includes('--dry');
  const approvalsPath = join(DATA, 'catalog-approvals.json');
  const releasesPath = join(DATA, 'releases.json');
  const approvals = readJson<Record<string, Approval>>(approvalsPath, {});
  const releases = readJson<Release[]>(releasesPath, []);
  const today = new Date().toISOString().slice(0, 10);

  const rb = process.argv.indexOf('--rollback');
  if (rb > 0) {
    const target = releases.find((r) => r.id === process.argv[rb + 1] && r.kind === 'publish');
    if (!target) throw new Error(`pubblicazione ${process.argv[rb + 1]} non trovata in data/releases.json`);
    for (const a of target.added) if (approvals[a.id]?.hash === a.hash) approvals[a.id]!.revoked = today;
    releases.push({ id: `${today}-rollback-${target.id}`, date: today, kind: 'rollback', added: target.added, note: `Ritirate le ricette della pubblicazione ${target.id}` });
    if (!dry) {
      writeFileSync(approvalsPath, JSON.stringify(approvals, null, 1) + '\n');
      writeFileSync(releasesPath, JSON.stringify(releases, null, 1) + '\n');
    }
    console.log(`rollback di ${target.id}: ${target.added.length} ricette ritirate (restano consultabili da diario e preferiti)`);
    out('changed', String(!dry));
    return;
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.log('Supabase non configurato (SUPABASE_URL / SUPABASE_ANON_KEY): nessuna pubblicazione.');
    out('changed', 'false');
    return;
  }
  const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/catalog_decisions?select=candidate_id,hash,decision,decided_at`, {
    headers: { apikey: key, authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`decisioni non leggibili: HTTP ${res.status} (nessuna modifica)`);
  const decisions = (await res.json()) as RemoteDecision[];
  const queue = readJson<{ items: QueueCandidate[] }>(join(DATA, 'queue', 'candidates.json'), { items: [] });
  // Tetto di 215 attive, contato come l'app e il trigger del database (countActive): statiche attive non archiviate
  // né eliminate dal pannello, più le ricette nuove attive. La tabella recipes è leggibile con la chiave pubblica.
  const staticIds = readJson<{ recipes: Array<{ id: string; status: string }> }>(join(DATA, 'recipes.json'), { recipes: [] })
    .recipes.filter((r) => r.status === 'active')
    .map((r) => r.id);
  const cres = await fetch(`${url.replace(/\/$/, '')}/rest/v1/recipes?select=id,origin,status`, {
    headers: { apikey: key, authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(20000),
  });
  if (!cres.ok) throw new Error(`ricette del pannello non leggibili: HTTP ${cres.status} (nessuna modifica)`);
  const rows = (await cres.json()) as RecipeRow[];
  const active = countActive(staticIds, rows);
  const freeSlots = Math.max(0, MAX_ACTIVE - active);
  console.log(`posti liberi: ${freeSlots} (attive ${active}, tetto ${MAX_ACTIVE})`);
  const { approvals: next, added, stale, skipped, waiting } = selectApprovals(decisions, queue.items, approvals, freeSlots);
  for (const id of waiting) console.log(`${id}: approvata, ma il catalogo è pieno: entrerà quando si libera un posto`);
  for (const id of stale) console.log(`approvazione scaduta per ${id}: i dati sono cambiati dopo l'approvazione, serve una nuova approvazione`);
  for (const id of skipped) console.log(`${id}: non approvabile (candidata assente o audit non verificato)`);
  if (!added.length) {
    console.log('Nessuna nuova approvazione: nessuna pubblicazione.');
    out('changed', 'false');
    return;
  }
  const release: Release = {
    id: `${today}-${added.length}`,
    date: today,
    kind: 'publish',
    added: added.map((id) => ({ id, hash: next[id]!.hash })),
    note: 'Candidate approvate dall\'owner nell\'app',
  };
  if (!dry) {
    writeFileSync(approvalsPath, JSON.stringify(next, null, 1) + '\n');
    writeFileSync(releasesPath, JSON.stringify([...releases, release], null, 1) + '\n');
  }
  console.log(`da pubblicare: ${added.join(', ')}`);
  out('changed', String(!dry));
  out('release', release.id);
}

main().catch((e: unknown) => {
  console.error((e as Error).message);
  process.exit(1);
});
