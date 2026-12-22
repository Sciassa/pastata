/**
 * La sequenza di una pubblicazione, separata dai comandi veri (wrangler, rete) per poterla provare con i test.
 *
 *  1. si annota la versione online (per poterci tornare) e come stanno i controlli PRIMA di pubblicare;
 *  2. si applicano le migrazioni mancanti (solo aggiunte: la versione online continua a funzionare);
 *  3. si controlla che il catalogo nuovo non riusi l'identificativo di una ricetta creata nell'app: pubblicandolo
 *     quella ricetta sparirebbe dal sito, quindi ci si ferma senza pubblicare e senza toccarla;
 *  4. si pubblica il Worker;
 *  5. si controlla dall'esterno; se qualcosa che prima funzionava ora non funziona, si torna da soli alla versione
 *     precedente del Worker — quando è sicuro farlo — e si ricontrolla.
 *
 * Il catalogo non ha un numero massimo di ricette (M10): non c'è nulla da prenotare o liberare.
 * Il database non si riporta mai indietro: le migrazioni sono solo aggiunte, i dati restano dove sono.
 * Tornare indietro in automatico è sicuro solo se esiste una versione precedente, nessuna migrazione applicata ora è
 * incompatibile con essa, e quella versione rispetta già i diari personali (schema 0005 o successivo, vedi
 * ROLLBACK_FLOOR in scripts/lib/migrations.ts). Se non si riesce a sapere di quale schema è, non si torna indietro.
 */
import { rollbackProblem } from '../lib/migrations';
import type { Check } from './health';

/** Elenco delle ricette statiche di una versione del catalogo (worker/static-catalog.json). */
export interface StaticList {
  version: string;
  activeIds: string[];
  archivedIds: string[];
}

export type Compat = 'additive' | 'breaking';

export interface Row {
  [k: string]: string | number | null;
}

/** Tutto ciò che tocca il mondo esterno. Nei test è finto. */
export interface DeployIO {
  log(line: string): void;
  now(): string;
  sleep(ms: number): Promise<void>;
  /** Versione del Worker online, o null se non è mai stato pubblicato. `schema`: null se la sua etichetta non lo dice. */
  currentVersion(): { id: string; schema: string | null } | null;
  /** Migrazioni non ancora applicate, con la compatibilità dichiarata nel file. */
  pendingMigrations(): { file: string; compat: Compat }[];
  /** Applica le migrazioni mancanti; solleva un errore se non riesce (il database resta com'era). */
  applyMigrations(): void;
  query(sql: string): Row[];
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
}

export type DeployResult =
  | { status: 'published'; url?: string; missing: Check[] }
  | { status: 'refused'; reason: string }
  | { status: 'not_published'; reason: string }
  | { status: 'rolled_back'; to: string; failed: Check[]; after: Check[] | null }
  /** `previous`: versione a cui si può tornare a mano senza rischi. `unsafe`: perché quella precedente NON va rimessa online. */
  | { status: 'unhealthy'; failed: Check[]; why: string; previous: string | null; unsafe: string | null };

/** Controlli che dipendono da segreti ancora da caricare: non sono colpa della versione pubblicata. */
const NON_BLOCKING = /Google/;
const blocking = (checks: Check[]) => checks.filter((c) => !c.ok && !NON_BLOCKING.test(c.what));
const names = (checks: Check[]) => checks.map((c) => `${c.what}${c.note ? ` (${c.note})` : ''}`).join('; ');

export const versionMessage = (plan: Pick<DeployPlan, 'list' | 'schema' | 'commit'>): string =>
  `pastata${plan.commit ? ` ${plan.commit.slice(0, 12)}` : ''} catalogo=${plan.list.version} schema=${plan.schema}`.slice(0, 100);

/**
 * Ricette create nell'app (dal pannello o da Seppia) che il catalogo nuovo nasconderebbe, perché usa lo stesso
 * identificativo. Le eliminate non contano: non sono più sul sito.
 */
export function idClashes(io: Pick<DeployIO, 'query'>, list: StaticList): { id: string; title: string }[] {
  const known = new Set([...list.activeIds, ...list.archivedIds]);
  return io
    .query("SELECT id, json_extract(data, '$.title') AS title FROM recipes WHERE origin = 'custom' AND status <> 'deleted'")
    .filter((r) => known.has(String(r.id)))
    .map((r) => ({ id: String(r.id), title: String(r.title ?? r.id) }));
}

export async function runDeploy(io: DeployIO, plan: DeployPlan): Promise<DeployResult> {
  const attempts = plan.attempts ?? 4;
  const waitMs = plan.waitMs ?? 8000;

  // 1. Punto di ritorno e stato di partenza
  const online = io.currentVersion();
  const previous = online?.id ?? null;
  const unsafe = online ? rollbackProblem(online.schema, plan.schema) : null;
  io.log(previous ? `Versione online prima di pubblicare: ${previous} (schema ${online?.schema ?? 'sconosciuto'})` : 'Prima pubblicazione: non esiste una versione precedente.');
  if (unsafe) io.log(`Attenzione: se qualcosa va storto NON tornerò indietro da solo: ${unsafe}.`);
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

  // 3. Identificativi: il catalogo nuovo non deve coprire una ricetta creata nell'app
  const clash = idClashes(io, plan.list);
  if (clash.length)
    return {
      status: 'refused',
      reason: [
        `Il catalogo nuovo contiene ricette con lo stesso identificativo di ricette create nell’app: ${clash.map((r) => `«${r.title}» (${r.id})`).join(', ')}.`,
        'Pubblicandolo, quelle create nell’app sparirebbero dal sito. Va cambiato l’identificativo nel catalogo; oppure, se sono doppioni, chi le ha scritte può eliminarle dal sito.',
        'Nessuna ricetta è stata archiviata o eliminata in automatico.',
      ].join('\n  '),
    };
  io.log(`Catalogo ${plan.list.version}: ${plan.list.activeIds.length} ricette di base, nessun identificativo in conflitto con le ricette create nell’app.`);

  // 4. Pubblicazione
  let url = plan.url;
  try {
    url = io.publish(versionMessage(plan)).url ?? url;
  } catch (e) {
    return { status: 'not_published', reason: `${(e as Error).message}\n  Online è rimasta la versione precedente.` };
  }
  io.log(`Pubblicato${url ? `: ${url}` : '.'}`);
  if (!url) return { status: 'published', missing: [] };

  // 5. Controlli dall'esterno (un indirizzo nuovo può metterci qualche istante)
  let checks: Check[] = [];
  let failed: Check[] = [];
  for (let i = 0; i < attempts; i++) {
    if (i) await io.sleep(waitMs);
    checks = await io.health(url, plan.list.version);
    failed = blocking(checks);
    if (!failed.length) break;
  }
  if (!failed.length) return { status: 'published', url, missing: checks.filter((c) => !c.ok) };

  // 6. Qualcosa non va: si può tornare indietro da soli?
  const brokenBefore = new Set(before ? blocking(before).map((c) => c.what) : []);
  const regressions = failed.filter((c) => !brokenBefore.has(c.what));
  let why = '';
  if (!previous) why = 'è la prima pubblicazione: non esiste una versione a cui tornare';
  else if (!plan.autoRollback) why = 'il ritorno automatico è stato disattivato (--no-rollback)';
  else if (breaking.length) why = `la migrazione ${breaking.map((m) => m.file).join(', ')} non è compatibile con la versione precedente`;
  else if (unsafe) why = unsafe;
  else if (!regressions.length) why = 'gli stessi controlli non passavano già prima di pubblicare: tornare indietro non li sistemerebbe';
  if (why || !previous) return { status: 'unhealthy', failed, why, previous: unsafe ? null : previous, unsafe };

  io.log(`Controlli non superati (${names(regressions)}): torno alla versione precedente ${previous}.`);
  try {
    io.rollback(previous, `Controlli non superati dopo la pubblicazione: ${regressions.map((c) => c.what).join(', ')}`.slice(0, 100));
  } catch (e) {
    return { status: 'unhealthy', failed, why: `il ritorno automatico non è riuscito (${(e as Error).message})`, previous, unsafe: null };
  }
  let after: Check[] | null = null;
  for (let i = 0; i < 2; i++) {
    await io.sleep(waitMs);
    after = await io.health(url);
    if (!blocking(after).length) break;
  }
  return { status: 'rolled_back', to: previous, failed, after };
}
