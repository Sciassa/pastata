/**
 * Controllo dello spazio delle foto: confronta ciò che D1 dichiara con ciò che c'è davvero in KV.
 *
 * D1 è la fonte di verità (quali foto esistono); KV conserva i byte. Le due cose possono divergere:
 * - orfane: chiavi in KV senza riga in D1 e senza richiesta di cancellazione. Occupano spazio che il pannello non vede;
 * - mancanti: foto attive in D1 i cui byte non sono in KV (da ripristinare da un backup);
 * - in attesa di cancellazione: foto eliminate, byte ancora in KV finché la pulizia non passa;
 * - caricamenti in corso: spazio prenotato in D1, byte forse già in KV.
 * L'elenco delle chiavi di KV non riporta le dimensioni: si leggono dai metadati (`bytes`, scritto a ogni
 * caricamento), poi da D1; per le orfane senza metadati serve scaricarle (lo fa il comando, non questa funzione).
 */
export interface KvKey {
  name: string;
  metadata?: { bytes?: string } | null;
}
export interface PhotoRow {
  storage_key: string;
  status: string;
  bytes: number;
}
export interface TombRow {
  storage_key: string;
  bytes: number;
}
interface Group {
  count: number;
  bytes: number;
}
export interface StorageAudit {
  /** Foto attive presenti in KV. */
  active: Group;
  /** Caricamenti in corso; `inKv` = quanti hanno già i byte in KV. */
  pending: Group & { inKv: number };
  /** Foto eliminate i cui byte sono ancora in KV. */
  awaiting: Group;
  /** Richieste di cancellazione già soddisfatte (la chiave non c'è più): la pulizia toglierà solo la riga. */
  staleTombstones: number;
  /** Chiavi in KV che D1 non conosce. `unknown` = quelle di cui non si sa la dimensione. */
  orphans: Group & { keys: string[]; unknown: string[] };
  /** Foto attive in D1 senza byte in KV. */
  missing: string[];
  /** Byte dichiarati da D1 (attive + in corso + in attesa): il numero che vede il pannello. */
  declaredBytes: number;
  /** Byte davvero presenti in KV, per quanto misurabile. */
  kvBytes: number;
  kvKeys: number;
}

export function auditStorage(kv: KvKey[], photos: PhotoRow[], tombs: TombRow[], measured: ReadonlyMap<string, number> = new Map()): StorageAudit {
  const byKey = new Map(photos.map((p) => [p.storage_key, p]));
  const tombByKey = new Map(tombs.map((t) => [t.storage_key, t]));
  const inKv = new Set(kv.map((k) => k.name));
  const a: StorageAudit = {
    active: { count: 0, bytes: 0 },
    pending: { count: photos.filter((p) => p.status === 'pending').length, bytes: 0, inKv: 0 },
    awaiting: { count: 0, bytes: 0 },
    staleTombstones: tombs.filter((t) => !inKv.has(t.storage_key)).length,
    orphans: { count: 0, bytes: 0, keys: [], unknown: [] },
    missing: photos.filter((p) => p.status === 'ready' && !inKv.has(p.storage_key)).map((p) => p.storage_key),
    declaredBytes: photos.reduce((n, p) => n + p.bytes, 0) + tombs.reduce((n, t) => n + t.bytes, 0),
    kvBytes: 0,
    kvKeys: kv.length,
  };
  for (const k of kv) {
    const row = byKey.get(k.name);
    const tomb = tombByKey.get(k.name);
    const fromMeta = Number(k.metadata?.bytes);
    const size = Number.isFinite(fromMeta) && fromMeta > 0 ? fromMeta : (row?.bytes ?? (tomb && tomb.bytes > 0 ? tomb.bytes : measured.get(k.name)));
    a.kvBytes += size ?? 0;
    if (row?.status === 'ready') {
      a.active.count++;
      a.active.bytes += size ?? 0;
    } else if (row) {
      a.pending.inKv++;
      a.pending.bytes += size ?? 0;
    } else if (tomb) {
      a.awaiting.count++;
      a.awaiting.bytes += size ?? 0;
    } else {
      a.orphans.count++;
      a.orphans.bytes += size ?? 0;
      a.orphans.keys.push(k.name);
      if (size === undefined) a.orphans.unknown.push(k.name);
    }
  }
  return a;
}

const mb = (n: number) => `${(n / 1_000_000).toFixed(n < 10_000_000 ? 2 : 0)} MB`;

/** Il rapporto in parole, riga per riga. */
export function describeAudit(a: StorageAudit, label: string): string[] {
  const out = [
    `Spazio delle foto — ${label}`,
    `  Foto attive:                    ${a.active.count} (${mb(a.active.bytes)})`,
    `  Caricamenti in corso:           ${a.pending.count}${a.pending.count ? ` (${a.pending.inKv} già nell'archivio, ${mb(a.pending.bytes)})` : ''}`,
    `  Eliminate, ancora nell'archivio: ${a.awaiting.count}${a.awaiting.count ? ` (${mb(a.awaiting.bytes)}) → si tolgono con «Pulisci» nel pannello` : ''}`,
    `  Orfane (l'archivio le ha, il database no): ${a.orphans.count}${a.orphans.count ? ` (${mb(a.orphans.bytes)}${a.orphans.unknown.length ? `, ${a.orphans.unknown.length} di dimensione ignota` : ''})` : ''}`,
    `  Dichiarato dal database: ${mb(a.declaredBytes)} · Presente nell'archivio: ${mb(a.kvBytes)} in ${a.kvKeys} file`,
  ];
  if (a.staleTombstones) out.push(`  ${a.staleTombstones} cancellazioni già avvenute ma ancora in elenco: spariscono alla prossima pulizia.`);
  if (a.missing.length) out.push(`  ✖ ${a.missing.length} foto attive NON hanno i byte nell'archivio: ripristinale da un backup (npm run backup:restore -- <cartella> --photos-only).`);
  const diff = a.kvBytes - a.declaredBytes;
  if (!a.missing.length && !a.orphans.count && Math.abs(diff) < 1024) out.push('  ✔ Database e archivio coincidono.');
  else if (diff > 0) out.push(`  L'archivio occupa ${mb(diff)} in più di quanto dichiara il database (orfane).`);
  else if (diff < 0) out.push(`  Il database dichiara ${mb(-diff)} in più di quanto c'è nell'archivio (caricamenti non completati, cancellazioni già avvenute o foto mancanti).`);
  return out;
}
