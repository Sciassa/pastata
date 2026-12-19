import { describe, expect, it } from 'vitest';
import type { Check } from './health';
import { idClashes, runDeploy, versionMessage, type Compat, type DeployIO, type DeployPlan, type Row } from './deploy-flow';

const ok = (what: string): Check => ({ what, ok: true });
const ko = (what: string): Check => ({ what, ok: false, note: 'HTTP 500' });
const healthy = () => [ok('Il sito risponde'), ok('L’API risponde'), ok('Database'), ok('Il catalogo si conta')];
const apiDown = () => [ok('Il sito risponde'), ko('L’API risponde'), ko('Database'), ok('Il catalogo si conta')];

const list = { version: 'cat-2', activeIds: ['a', 'b', 'c'], archivedIds: ['z'] };
const plan = (over: Partial<DeployPlan> = {}): DeployPlan => ({ list, schema: '0004', commit: 'abc1234', url: 'https://sito.test', autoRollback: true, attempts: 3, waitMs: 1, ...over });

interface World {
  online: string | null;
  pending: { file: string; compat: Compat }[];
  /** Ricette create nell'app (non eliminate) presenti nel database. */
  custom?: { id: string; title: string }[];
  health: (phase: 'before' | 'after' | 'rolled', n: number) => Check[];
  publishFails?: string;
  rollbackFails?: string;
  migrationsFail?: string;
}

function fake(w: World) {
  const calls: string[] = [];
  let phase: 'before' | 'after' | 'rolled' = 'before';
  let n = 0;
  const io: DeployIO = {
    log: () => undefined,
    now: () => '2026-12-19T10:00:00.000Z',
    sleep: async () => undefined,
    currentVersion: () => w.online,
    pendingMigrations: () => w.pending,
    applyMigrations: () => {
      calls.push('migrate');
      if (w.migrationsFail) throw new Error(w.migrationsFail);
    },
    query: (sql): Row[] => {
      calls.push('check-ids');
      if (!/FROM recipes WHERE origin = 'custom' AND status <> 'deleted'/.test(sql)) throw new Error(`query inattesa: ${sql}`);
      return w.custom ?? [];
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

const many = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}-${i}`, title: `Ricetta ${i}` }));

describe('pubblicazione: ordine dei passi e ritorno alla versione precedente', () => {
  it('tutto bene: migrazioni → controllo degli identificativi → pubblicazione', async () => {
    const f = fake({ online: 'v-old', pending: [], health: healthy });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('published');
    expect(f.calls).toEqual(['migrate', 'check-ids', `publish:${versionMessage(plan())}`]);
  });

  it('nessun numero massimo: 213 ricette di base + 2 nell’app, e un catalogo nuovo da 215, si pubblica (217 attive)', async () => {
    const big = { version: 'cat-215', activeIds: many(215, 's').map((r) => r.id), archivedIds: [] };
    const f = fake({ online: 'v-old', pending: [], custom: many(2, 'app'), health: healthy });
    const r = await runDeploy(f.io, plan({ list: big }));
    expect(r.status).toBe('published');
    expect(f.world.online).toBe('v-new');
  });

  it('nessun numero massimo: 1.000 ricette di base e 300 create nell’app si pubblicano senza archiviare nulla', async () => {
    const huge = { version: 'cat-1000', activeIds: many(1000, 's').map((r) => r.id), archivedIds: [] };
    const f = fake({ online: 'v-old', pending: [], custom: many(300, 'app'), health: healthy });
    expect((await runDeploy(f.io, plan({ list: huge }))).status).toBe('published');
  });

  it('il catalogo nuovo riusa l’identificativo di una ricetta creata nell’app: nessuna pubblicazione, e il motivo è spiegato', async () => {
    const f = fake({ online: 'v-old', pending: [], custom: [{ id: 'b', title: 'Carbonara di Seppia' }, { id: 'altra', title: 'Pasta al forno' }], health: healthy });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('refused');
    expect(f.calls).toEqual(['migrate', 'check-ids']);
    expect(f.world.online).toBe('v-old');
    if (r.status !== 'refused') throw new Error();
    expect(r.reason).toMatch(/«Carbonara di Seppia» \(b\)/);
    expect(r.reason).not.toMatch(/Pasta al forno/);
    expect(r.reason).toMatch(/Nessuna ricetta è stata archiviata o eliminata in automatico/);
  });

  it('anche un identificativo fra le archiviate del catalogo nuovo è un conflitto', async () => {
    const f = fake({ online: 'v-old', pending: [], custom: [{ id: 'z', title: 'Omonima' }], health: healthy });
    expect((await runDeploy(f.io, plan())).status).toBe('refused');
    expect(idClashes(f.io, list)).toEqual([{ id: 'z', title: 'Omonima' }]);
  });

  it('migrazioni fallite: ci si ferma prima di controllare e di pubblicare', async () => {
    const f = fake({ online: 'v-old', pending: [], health: healthy, migrationsFail: 'errore SQL' });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('not_published');
    expect(f.calls).toEqual(['migrate']);
  });

  it('wrangler non riesce a pubblicare: online resta la versione di prima', async () => {
    const f = fake({ online: 'v-old', pending: [], health: healthy, publishFails: 'rete assente' });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('not_published');
    expect(f.world.online).toBe('v-old');
  });

  it('controlli falliti dopo la pubblicazione: torna da solo alla versione precedente e ricontrolla', async () => {
    const f = fake({ online: 'v-old', pending: [], health: (phase) => (phase === 'after' ? apiDown() : healthy()) });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('rolled_back');
    expect(f.calls).toEqual(['migrate', 'check-ids', `publish:${versionMessage(plan())}`, 'rollback:v-old']);
    expect(f.world.online).toBe('v-old');
    if (r.status !== 'rolled_back') throw new Error();
    expect(r.failed.map((c) => c.what)).toEqual(['L’API risponde', 'Database']);
    expect(r.after!.every((c) => c.ok)).toBe(true);
  });

  it('il ritorno funziona anche oltre le 215 ricette: non dipende da quante sono', async () => {
    const big = { version: 'cat-400', activeIds: many(400, 's').map((r) => r.id), archivedIds: [] };
    const f = fake({ online: 'v-old', pending: [{ file: '0004_seppia.sql', compat: 'additive' }], custom: many(40, 'app'), health: (phase) => (phase === 'after' ? apiDown() : healthy()) });
    const r = await runDeploy(f.io, plan({ list: big }));
    expect(r.status).toBe('rolled_back');
    expect(f.world.online).toBe('v-old');
  });

  it('un indirizzo lento a rispondere non fa scattare il ritorno: si riprova prima di decidere', async () => {
    const f = fake({ online: 'v-old', pending: [], health: (phase, n) => (phase === 'after' && n < 2 ? apiDown() : healthy()) });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('published');
    expect(f.calls.some((c) => c.startsWith('rollback'))).toBe(false);
  });

  it('segreti non ancora caricati (Google, regalo) non sono un guasto della versione', async () => {
    const f = fake({ online: 'v-old', pending: [], health: () => [...healthy(), ko('Accesso con Google configurato'), ko('Codice regalo configurato')] });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('published');
    if (r.status !== 'published') throw new Error();
    expect(r.missing).toHaveLength(2);
  });

  it('prima pubblicazione: non c’è nulla a cui tornare', async () => {
    const f = fake({ online: null, pending: [{ file: '0001_init.sql', compat: 'additive' }], health: apiDown });
    const r = await runDeploy(f.io, plan());
    expect(r).toMatchObject({ status: 'unhealthy', previous: null });
    expect(f.calls.some((c) => c.startsWith('rollback'))).toBe(false);
  });

  it('migrazione non compatibile con la versione precedente: nessun ritorno automatico', async () => {
    const f = fake({ online: 'v-old', pending: [{ file: '0009_rinomina.sql', compat: 'breaking' }], health: (phase) => (phase === 'after' ? apiDown() : healthy()) });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('unhealthy');
    if (r.status !== 'unhealthy') throw new Error();
    expect(r.why).toMatch(/0009_rinomina\.sql non è compatibile/);
    expect(f.world.online).toBe('v-new');
  });

  it('il guasto c’era già prima di pubblicare: tornare indietro non serve, e non lo fa', async () => {
    const f = fake({ online: 'v-old', pending: [], health: apiDown });
    const r = await runDeploy(f.io, plan());
    expect(r.status).toBe('unhealthy');
    if (r.status !== 'unhealthy') throw new Error();
    expect(r.why).toMatch(/già prima di pubblicare/);
  });

  it('--no-rollback e ritorno non riuscito: lo dice, con la versione a cui tornare a mano', async () => {
    const bad = (phase: string) => (phase === 'after' ? apiDown() : healthy());
    const a = await runDeploy(fake({ online: 'v-old', pending: [], health: bad }).io, plan({ autoRollback: false }));
    expect(a).toMatchObject({ status: 'unhealthy', previous: 'v-old' });
    const f = fake({ online: 'v-old', pending: [], health: bad, rollbackFails: 'permesso negato' });
    const b = await runDeploy(f.io, plan());
    expect(b).toMatchObject({ status: 'unhealthy', previous: 'v-old' });
    if (b.status !== 'unhealthy') throw new Error();
    expect(b.why).toMatch(/permesso negato/);
  });

  it('senza indirizzo noto prima (workers.dev): niente confronto col «prima», un guasto fa comunque tornare indietro', async () => {
    const f = fake({ online: 'v-old', pending: [], health: (phase) => (phase === 'after' ? apiDown() : healthy()) });
    f.io.publish = ((orig) => (m: string) => ({ ...orig(m), url: 'https://pastata.esempio.workers.dev' }))(f.io.publish);
    const r = await runDeploy(f.io, plan({ url: undefined }));
    expect(r.status).toBe('rolled_back');
  });

  it('l’etichetta della versione dice codice, catalogo e schema, entro 100 caratteri', () => {
    expect(versionMessage(plan())).toBe('pastata abc1234 catalogo=cat-2 schema=0004');
    expect(versionMessage(plan({ commit: 'x'.repeat(200) })).length).toBeLessThanOrEqual(100);
  });
});
