import { describe, expect, it } from 'vitest';
import type { Check } from './health';
import { runDeploy, versionMessage, type Compat, type DeployIO, type DeployPlan, type Row } from './deploy-flow';

const ok = (what: string): Check => ({ what, ok: true });
const ko = (what: string): Check => ({ what, ok: false, note: 'HTTP 500' });
const healthy = () => [ok('Il sito risponde'), ok('L’API risponde'), ok('Database'), ok('Catalogo entro il limite')];
const apiDown = () => [ok('Il sito risponde'), ko('L’API risponde'), ko('Database'), ok('Catalogo entro il limite')];

const list = { version: 'cat-2', activeIds: ['a', 'b', 'c'], archivedIds: ['z'] };
const plan = (over: Partial<DeployPlan> = {}): DeployPlan => ({ list, schema: '0003', commit: 'abc1234', url: 'https://sito.test', autoRollback: true, attempts: 3, waitMs: 1, ...over });

interface World {
  online: string | null;
  inForce: string[];
  pending: { file: string; compat: Compat }[];
  /** La prenotazione riesce? (nel mondo vero lo decide il database) */
  fits: boolean;
  health: (phase: 'before' | 'after' | 'rolled', n: number) => Check[];
  publishFails?: string;
  rollbackFails?: string;
  migrationsFail?: string;
}

function fake(w: World) {
  const calls: string[] = [];
  let phase: 'before' | 'after' | 'rolled' = 'before';
  let n = 0;
  let token = '';
  const io: DeployIO = {
    log: () => undefined,
    now: () => '2026-12-17T10:00:00.000Z',
    sleep: async () => undefined,
    currentVersion: () => w.online,
    pendingMigrations: () => w.pending,
    applyMigrations: () => {
      calls.push('migrate');
      if (w.migrationsFail) throw new Error(w.migrationsFail);
    },
    query: (sql): Row[] => {
      if (/FROM catalog_lists WHERE enforced = 1$/.test(sql)) return w.inForce.map((version) => ({ version }));
      if (/reserved_at =/.test(sql)) return w.fits && sql.includes(token) ? [{ version: list.version }] : [];
      if (/FROM recipes/.test(sql))
        return [
          { id: 'nuova-1', status: 'active', origin: 'custom', title: 'Carbonara di Seppia' },
          { id: 'nuova-2', status: 'active', origin: 'custom', title: 'Pasta al forno' },
        ];
      return [];
    },
    exec: (sql) => {
      const text = [sql].flat().join('\n');
      if (/INSERT INTO catalog_lists/.test(text)) {
        calls.push('reserve');
        token = /1, '([^']+)' FROM nuovo/.exec(text)![1]!;
        if (w.fits && !w.inForce.includes(list.version)) w.inForce.push(list.version);
      } else if (/SET online_at/.test(text)) {
        calls.push('confirm');
        w.inForce = [list.version];
      } else if (/SET enforced = 0 WHERE version = /.test(text)) {
        calls.push('release');
        w.inForce = w.inForce.filter((v) => v !== list.version);
      }
    },
    publish: (message) => {
      calls.push(`publish:${message}`);
      if (w.publishFails) throw new Error(w.publishFails);
      phase = 'after';
      n = 0;
      w.online = 'v-new';
      return {};
    },
    rollback: (id) => {
      calls.push(`rollback:${id}`);
      if (w.rollbackFails) throw new Error(w.rollbackFails);
      phase = 'rolled';
      n = 0;
      w.online = id;
    },
    health: async () => w.health(phase, n++),
  };
  return { io, calls, world: w };
}

describe('pubblicazione: ordine dei passi e ritorno alla versione precedente', () => {
  it('tutto bene: migrazioni → prenotazione → pubblicazione → conferma; resta in vigore solo il catalogo nuovo', async () => {
    const f = fake({ online: 'v-old', inForce: ['cat-1'], pending: [], fits: true, health: healthy });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('published');
    expect(f.calls).toEqual(['migrate', 'reserve', `publish:${versionMessage(plan())}`, 'confirm']);
    expect(f.world.inForce).toEqual(['cat-2']);
  });

  it('il catalogo nuovo non ci sta: nessuna pubblicazione, nessun ritorno, e il motivo è spiegato', async () => {
    const f = fake({ online: 'v-old', inForce: ['cat-1'], pending: [], fits: false, health: healthy });
    const r = await runDeploy(f.io, plan({ max: 4 }));
    expect(r.status).toBe('refused');
    expect(f.calls).toEqual(['migrate', 'reserve']);
    expect(f.world.online).toBe('v-old');
    if (r.status !== 'refused') throw new Error();
    expect(r.reason).toMatch(/sarebbero 5: 3 del catalogo \+ 2 aggiunte dal pannello/);
    expect(r.reason).toMatch(/Carbonara di Seppia/);
    expect(r.reason).toMatch(/Nessuna ricetta è stata archiviata o eliminata in automatico/);
  });

  it('migrazioni fallite: ci si ferma prima di prenotare e di pubblicare', async () => {
    const f = fake({ online: 'v-old', inForce: ['cat-1'], pending: [], fits: true, health: healthy, migrationsFail: 'errore SQL' });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('not_published');
    expect(f.calls).toEqual(['migrate']);
  });

  it('wrangler non riesce a pubblicare: la prenotazione viene tolta, online resta la versione di prima', async () => {
    const f = fake({ online: 'v-old', inForce: ['cat-1'], pending: [], fits: true, health: healthy, publishFails: 'rete assente' });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('not_published');
    expect(f.calls.at(-1)).toBe('release');
    expect(f.world.inForce).toEqual(['cat-1']);
    expect(f.world.online).toBe('v-old');
  });

  it('stesso catalogo già in vigore (cambia solo il codice): un deploy fallito non lo toglie dal vincolo', async () => {
    const f = fake({ online: 'v-old', inForce: ['cat-2'], pending: [], fits: true, health: healthy, publishFails: 'rete assente' });
    await runDeploy(f.io, plan());
    expect(f.calls).not.toContain('release');
    expect(f.world.inForce).toEqual(['cat-2']);
  });

  it('controlli falliti dopo la pubblicazione: torna da solo alla versione precedente e ricontrolla', async () => {
    const f = fake({ online: 'v-old', inForce: ['cat-1'], pending: [], fits: true, health: (phase) => (phase === 'after' ? apiDown() : healthy()) });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('rolled_back');
    expect(f.calls).toEqual(['migrate', 'reserve', `publish:${versionMessage(plan())}`, 'rollback:v-old', 'release']);
    expect(f.world.online).toBe('v-old');
    expect(f.world.inForce).toEqual(['cat-1']);
    if (r.status !== 'rolled_back') throw new Error();
    expect(r.failed.map((c) => c.what)).toEqual(['L’API risponde', 'Database']);
    expect(r.after!.every((c) => c.ok)).toBe(true);
  });

  it('un indirizzo lento a rispondere non fa scattare il ritorno: si riprova prima di decidere', async () => {
    const f = fake({ online: 'v-old', inForce: ['cat-1'], pending: [], fits: true, health: (phase, n) => (phase === 'after' && n < 2 ? apiDown() : healthy()) });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('published');
    expect(f.calls.some((c) => c.startsWith('rollback'))).toBe(false);
  });

  it('segreti non ancora caricati (Google, regalo) non sono un guasto della versione', async () => {
    const f = fake({ online: 'v-old', inForce: ['cat-1'], pending: [], fits: true, health: () => [...healthy(), ko('Accesso con Google configurato'), ko('Codice regalo configurato')] });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('published');
    if (r.status !== 'published') throw new Error();
    expect(r.missing).toHaveLength(2);
  });

  it('prima pubblicazione: non c’è nulla a cui tornare', async () => {
    const f = fake({ online: null, inForce: [], pending: [{ file: '0001_init.sql', compat: 'additive' }], fits: true, health: apiDown });
    const r = await runDeploy(f.io, plan());
    expect(r).toMatchObject({ status: 'unhealthy', previous: null });
    expect(f.calls.some((c) => c.startsWith('rollback'))).toBe(false);
  });

  it('migrazione non compatibile con la versione precedente: nessun ritorno automatico', async () => {
    const f = fake({ online: 'v-old', inForce: ['cat-1'], pending: [{ file: '0009_rinomina.sql', compat: 'breaking' }], fits: true, health: (phase) => (phase === 'after' ? apiDown() : healthy()) });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('unhealthy');
    if (r.status !== 'unhealthy') throw new Error();
    expect(r.why).toMatch(/0009_rinomina\.sql non è compatibile/);
    expect(f.world.online).toBe('v-new');
    // la versione nuova è online: il suo catalogo resta in vigore insieme a quello precedente
    expect(f.world.inForce).toEqual(['cat-1', 'cat-2']);
  });

  it('versione precedente pubblicata senza questa procedura: nessun ritorno automatico (catalogo sconosciuto)', async () => {
    const f = fake({ online: 'v-old', inForce: [], pending: [], fits: true, health: (phase) => (phase === 'after' ? apiDown() : healthy()) });
    const r = await runDeploy(f.io, plan());
    expect(r).toMatchObject({ status: 'unhealthy' });
    expect(f.calls.some((c) => c.startsWith('rollback'))).toBe(false);
  });

  it('il guasto c’era già prima di pubblicare: tornare indietro non serve, e non lo fa', async () => {
    const f = fake({ online: 'v-old', inForce: ['cat-1'], pending: [], fits: true, health: apiDown });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('unhealthy');
    if (r.status !== 'unhealthy') throw new Error();
    expect(r.why).toMatch(/già prima di pubblicare/);
  });

  it('--no-rollback e ritorno non riuscito: lo dice, con la versione a cui tornare a mano', async () => {
    const bad = (phase: string) => (phase === 'after' ? apiDown() : healthy());
    const a = await runDeploy(fake({ online: 'v-old', inForce: ['cat-1'], pending: [], fits: true, health: bad }).io, plan({ autoRollback: false }));
    expect(a).toMatchObject({ status: 'unhealthy', previous: 'v-old' });
    const f = fake({ online: 'v-old', inForce: ['cat-1'], pending: [], fits: true, health: bad, rollbackFails: 'permesso negato' });
    const b = await runDeploy(f.io, plan());
    expect(b).toMatchObject({ status: 'unhealthy', previous: 'v-old' });
    if (b.status !== 'unhealthy') throw new Error();
    expect(b.why).toMatch(/permesso negato/);
    expect(f.world.inForce).toEqual(['cat-1', 'cat-2']); // la versione nuova è ancora online: il suo elenco resta in vigore
  });

  it('senza indirizzo noto prima (workers.dev): niente confronto col «prima», un guasto fa comunque tornare indietro', async () => {
    const f = fake({ online: 'v-old', inForce: ['cat-1'], pending: [], fits: true, health: (phase) => (phase === 'after' ? apiDown() : healthy()) });
    f.io.publish = ((orig) => (m: string) => ({ ...orig(m), url: 'https://pastata.esempio.workers.dev' }))(f.io.publish);
    const r = await runDeploy(f.io, plan({ url: undefined }));
    expect(r.status).toBe('rolled_back');
  });

  it('l’etichetta della versione dice codice, catalogo e schema, entro 100 caratteri', () => {
    expect(versionMessage(plan())).toBe('pastata abc1234 catalogo=cat-2 schema=0003');
    expect(versionMessage(plan({ commit: 'x'.repeat(200) })).length).toBeLessThanOrEqual(100);
  });
});
