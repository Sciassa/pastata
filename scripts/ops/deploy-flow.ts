/**
 * La sequenza di una pubblicazione, separata dai comandi veri (wrangler, rete) per poterla provare con i test.
 *
 *  1. si annota la versione online (per poterci tornare) e come stanno i controlli PRIMA di pubblicare;
 *  2. si applicano le migrazioni mancanti (solo aggiunte: la versione online continua a funzionare);
 *  3. si PRENOTA il catalogo nuovo nel database: se con quell'elenco le ricette attive supererebbero il tetto,
 *     ci si ferma qui e nulla viene pubblicato né archiviato;
 *  4. si pubblica il Worker;
 *  5. si controlla dall'esterno; se qualcosa che prima funzionava ora non funziona, si torna da soli alla versione
 *     precedente del Worker — quando è sicuro farlo — e si ricontrolla.
 *
 * Il database non si riporta mai indietro: le migrazioni sono solo aggiunte, i dati restano dove sono.
 * Tornare indietro in automatico è sicuro solo se: esiste una versione precedente; è stata pubblicata con questa
 * procedura (il suo catalogo è «in vigore» nel database); nessuna migrazione applicata ora è incompatibile con essa.
 */
import { confirmSql, releaseSql, reserveSql, reservedSql, MAX_ACTIVE_RECIPES, type StaticList } from '../../worker/lib/catalog-guard';
import type { Check } from './health';

export type Compat = 'additive' | 'breaking';

export interface Row {
  [k: string]: string | number | null;
}

/** Tutto ciò che tocca il mondo esterno. Nei test è finto. */
export interface DeployIO {
  log(line: string): void;
  now(): string;
  sleep(ms: number): Promise<void>;
  /** Id della versione del Worker online, o null se non è mai stato pubblicato. */
  currentVersion(): string | null;
  /** Migrazioni non ancora applicate, con la compatibilità dichiarata nel file. */
  pendingMigrations(): { file: string; compat: Compat }[];
  /** Applica le migrazioni mancanti; solleva un errore se non riesce (il database resta com'era). */
  applyMigrations(): void;
  query(sql: string): Row[];
  exec(sql: string | string[]): void;
  /** Pubblica il Worker; restituisce l'indirizzo se lo conosce. Solleva un errore se non riesce. */
  publish(message: string): { url?: string };
  /** Riporta online una versione precedente del Worker (solo codice e configurazione: mai i dati). */
  rollback(versionId: string, reason: string): void;
  health(url: string, expectCatalog?: string): Promise<Check[]>;
}

export interface DeployPlan {
  list: StaticList;
  /** Numero dell'ultima migrazione del repository (per l'etichetta della versione). */
  schema: string;
  /** Commit del codice, se noto (solo per l'etichetta). */
  commit?: string;
  /** Indirizzo del sito, se già noto prima di pubblicare. */
  url?: string;
  autoRollback: boolean;
  attempts?: number;
  waitMs?: number;
  max?: number;
}

export type DeployResult =
  | { status: 'published'; url?: string; missing: Check[] }
  | { status: 'refused'; reason: string }
  | { status: 'not_published'; reason: string }
  | { status: 'rolled_back'; to: string; failed: Check[]; after: Check[] | null }
  | { status: 'unhealthy'; failed: Check[]; why: string; previous: string | null };

/** Controlli che dipendono da segreti ancora da caricare: non sono colpa della versione pubblicata. */
const NON_BLOCKING = /Google|Codice regalo/;
const blocking = (checks: Check[]) => checks.filter((c) => !c.ok && !NON_BLOCKING.test(c.what));
const names = (checks: Check[]) => checks.map((c) => `${c.what}${c.note ? ` (${c.note})` : ''}`).join('; ');

export const versionMessage = (plan: Pick<DeployPlan, 'list' | 'schema' | 'commit'>): string =>
  `pastata${plan.commit ? ` ${plan.commit.slice(0, 12)}` : ''} catalogo=${plan.list.version} schema=${plan.schema}`.slice(0, 100);

/** Perché la prenotazione è stata rifiutata, in parole (il rifiuto vero l'ha già deciso il database). */
export function explainRefusal(io: Pick<DeployIO, 'query'>, list: StaticList, max: number): string {
  const rows = io.query("SELECT id, status, origin, json_extract(data, '$.title') AS title FROM recipes");
  const active = new Set(list.activeIds);
  const known = new Set([...list.activeIds, ...list.archivedIds]);
  const off = new Set(rows.filter((r) => r.origin === 'catalog' && r.status !== 'active').map((r) => r.id));
  const staticOn = list.activeIds.filter((id) => !off.has(id)).length;
  const custom = rows.filter((r) => r.origin === 'custom' && r.status === 'active' && !active.has(String(r.id)));
  const clash = rows.filter((r) => r.origin === 'custom' && r.status !== 'deleted' && known.has(String(r.id)));
  const total = staticOn + custom.length;
  const out: string[] = [];
  if (total > max) {
    out.push(
      `Con questo catalogo le ricette attive sarebbero ${total}: ${staticOn} del catalogo + ${custom.length} aggiunte dal pannello. Il massimo è ${max}.`,
      `Ne vanno liberate ${total - max}. Decide il proprietario, dal sito: Pannello → Ricette → archivia (o elimina) ${total - max === 1 ? 'una ricetta' : `${total - max} ricette`}; poi rilancia la pubblicazione.`,
      'In alternativa si pubblica un catalogo con meno ricette nuove. Nessuna ricetta è stata archiviata o eliminata in automatico.',
    );
    if (custom.length) out.push(`Ricette aggiunte dal pannello, oggi attive: ${custom.map((r) => `«${r.title ?? r.id}»`).slice(0, 12).join(', ')}${custom.length > 12 ? '…' : ''}`);
  }
  if (clash.length)
    out.push(
      `Il catalogo nuovo contiene ricette con lo stesso identificativo di ricette create dal pannello: ${clash.map((r) => `«${r.title ?? r.id}» (${r.id})`).join(', ')}.`,
      'Pubblicandolo, quelle del pannello sparirebbero dal sito. Il proprietario può eliminarle dal pannello (se sono doppioni), oppure va cambiato l’identificativo nel catalogo.',
    );
  if (!out.length) out.push('Il database ha rifiutato la prenotazione del catalogo, ma i conti tornano: riprova fra un minuto (potrebbe esserci stato un salvataggio in corso).');
  return out.join('\n  ');
}

export async function runDeploy(io: DeployIO, plan: DeployPlan): Promise<DeployResult> {
  const max = plan.max ?? MAX_ACTIVE_RECIPES;
  const attempts = plan.attempts ?? 4;
  const waitMs = plan.waitMs ?? 8000;

  // 1. Punto di ritorno e stato di partenza
  const previous = io.currentVersion();
  io.log(previous ? `Versione online prima di pubblicare: ${previous}` : 'Prima pubblicazione: non esiste una versione precedente.');
  let before: Check[] | null = null;
  if (previous && plan.url) {
    before = await io.health(plan.url);
    const bad = blocking(before);
    io.log(bad.length ? `Attenzione: già prima di pubblicare non passano: ${names(bad)}` : 'Controlli prima di pubblicare: tutto a posto.');
  }

  // 2. Migrazioni
  const pending = io.pendingMigrations();
  const breaking = pending.filter((m) => m.compat === 'breaking');
  if (pending.length) io.log(`Migrazioni da applicare: ${pending.map((m) => m.file).join(', ')}`);
  if (breaking.length)
    io.log(`Attenzione: ${breaking.map((m) => m.file).join(', ')} non è compatibile con la versione online. Se qualcosa va storto NON potrò tornare indietro da solo.`);
  try {
    io.applyMigrations();
  } catch (e) {
    return { status: 'not_published', reason: `Migrazioni non applicate: ${(e as Error).message}\n  Il sito online è rimasto com’era.` };
  }

  // 3. Prenotazione del catalogo (il tetto di ricette attive)
  const inForce = io.query('SELECT version FROM catalog_lists WHERE enforced = 1').map((r) => String(r.version));
  const wasInForce = inForce.includes(plan.list.version);
  const token = `${io.now()}#${Math.random().toString(36).slice(2, 10)}`;
  io.exec(reserveSql(plan.list, token, max));
  if (io.query(reservedSql(plan.list.version, token)).length !== 1) {
    return { status: 'refused', reason: explainRefusal(io, plan.list, max) };
  }
  io.log(`Catalogo ${plan.list.version} prenotato: ${plan.list.activeIds.length} ricette statiche, entro il tetto di ${max}.`);
  const release = () => {
    if (!wasInForce) io.exec(releaseSql(plan.list.version));
  };

  // 4. Pubblicazione
  let url = plan.url;
  try {
    url = io.publish(versionMessage(plan)).url ?? url;
  } catch (e) {
    release();
    return { status: 'not_published', reason: `${(e as Error).message}\n  Online è rimasta la versione precedente.` };
  }
  io.log(`Pubblicato${url ? `: ${url}` : '.'}`);
  if (!url) {
    io.exec(confirmSql(plan.list.version, io.now()));
    return { status: 'published', missing: [] };
  }

  // 5. Controlli dall'esterno (un indirizzo nuovo può metterci qualche istante)
  let checks: Check[] = [];
  let failed: Check[] = [];
  for (let i = 0; i < attempts; i++) {
    if (i) await io.sleep(waitMs);
    checks = await io.health(url, plan.list.version);
    failed = blocking(checks);
    if (!failed.length) break;
  }
  if (!failed.length) {
    io.exec(confirmSql(plan.list.version, io.now()));
    return { status: 'published', url, missing: checks.filter((c) => !c.ok) };
  }

  // 6. Qualcosa non va: si può tornare indietro da soli?
  const brokenBefore = new Set(before ? blocking(before).map((c) => c.what) : []);
  const regressions = failed.filter((c) => !brokenBefore.has(c.what));
  let why = '';
  if (!previous) why = 'è la prima pubblicazione: non esiste una versione a cui tornare';
  else if (!plan.autoRollback) why = 'il ritorno automatico è stato disattivato (--no-rollback)';
  else if (breaking.length) why = `la migrazione ${breaking.map((m) => m.file).join(', ')} non è compatibile con la versione precedente`;
  else if (!inForce.length) why = 'la versione precedente non era stata pubblicata con questa procedura: non so se il suo catalogo rispetta il tetto';
  else if (!regressions.length) why = 'gli stessi controlli non passavano già prima di pubblicare: tornare indietro non li sistemerebbe';
  if (why || !previous) return { status: 'unhealthy', failed, why, previous };

  io.log(`Controlli non superati (${names(regressions)}): torno alla versione precedente ${previous}.`);
  try {
    io.rollback(previous, `Controlli non superati dopo la pubblicazione: ${regressions.map((c) => c.what).join(', ')}`.slice(0, 100));
  } catch (e) {
    return { status: 'unhealthy', failed, why: `il ritorno automatico non è riuscito (${(e as Error).message})`, previous };
  }
  release();
  let after: Check[] | null = null;
  for (let i = 0; i < 2; i++) {
    await io.sleep(waitMs);
    after = await io.health(url);
    if (!blocking(after).length) break;
  }
  return { status: 'rolled_back', to: previous, failed, after };
}
