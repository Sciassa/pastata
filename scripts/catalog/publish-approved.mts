/**
 * Catalogo vivo — pubblicazione mensile (GitHub Actions). Porta nel repository SOLO le candidate che l'owner ha
 * approvato dall'app con l'impronta dei dati attuali e audit "verified". Nessuna approvazione automatica.
 *
 * Legge le decisioni dall'API pubblica del sito (GET /api/catalog/decisions): senza accesso si vedono solo
 * candidata, impronta, esito e data, e solo il proprietario può scriverle. Nessuna chiave, nessun segreto.
 * Senza l'indirizzo del sito (variabile PASTATA_API_URL): nessuna operazione.
 *
 *   PASTATA_API_URL=https://… npx tsx scripts/catalog/publish-approved.mts [--dry]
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

  const base = (process.env.PASTATA_API_URL ?? '').trim().replace(/\/$/, '');
  if (!base) {
    console.log('Indirizzo del sito non configurato (PASTATA_API_URL): nessuna pubblicazione.');
    out('changed', 'false');
    return;
  }
  if (!/^https:\/\/[a-z0-9.-]+$|^http:\/\/localhost:\d+$/.test(base)) throw new Error('PASTATA_API_URL deve essere un indirizzo https senza percorso (nessuna modifica)');
  const api = async <T,>(path: string, what: string): Promise<T> => {
    const res = await fetch(base + path, { headers: { accept: 'application/json', 'user-agent': 'pastata-catalog-publish' }, redirect: 'error', signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`${what} non leggibili: HTTP ${res.status} (nessuna modifica)`);
    return (await res.json()) as T;
  };
  const decisions = (await api<Array<{ candidateId: string; hash: string; decision: 'approve' | 'reject'; decidedAt: string }>>('/api/catalog/decisions', 'decisioni')).map(
    (d): RemoteDecision => ({ candidate_id: d.candidateId, hash: d.hash, decision: d.decision, decided_at: d.decidedAt }),
  );
  const queue = readJson<{ items: QueueCandidate[] }>(join(DATA, 'queue', 'candidates.json'), { items: [] });
  // Tetto di 215 attive, contato come l'app e il Worker (countActive): statiche attive non archiviate né eliminate
  // dal pannello, più le ricette nuove attive. Si usa il catalogo statico del repository (quello che verrà
  // pubblicato) insieme alle righe del pannello lette dall'API pubblica.
  const staticIds = readJson<{ recipes: Array<{ id: string; status: string }> }>(join(DATA, 'recipes.json'), { recipes: [] })
    .recipes.filter((r) => r.status === 'active')
    .map((r) => r.id);
  const rows = await api<RecipeRow[]>('/api/catalog/rows', 'ricette del pannello');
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
