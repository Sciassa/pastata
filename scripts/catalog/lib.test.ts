import { describe, expect, it } from 'vitest';
import { candidateVersionHash, isPastaTitle, mergeDiscovered, parseFeed, selectApprovals, stagedOutcome, type RemoteDecision } from './lib';
import { activeRecipeProblem, internalWording, publicTexts, servingsEstimated } from './lib';

describe('catalogo vivo: scoperta', () => {
  const rss = `<?xml version="1.0"?><rss><channel>
    <item><title><![CDATA[Pasta con crema di carote e alici]]></title><link>https://ricette.example.it/pasta-carote</link><pubDate>Mon, 14 Dec 2026 08:00:00 +0000</pubDate><description>testo lungo che non va salvato</description></item>
    <item><title>Torta di Natale all&#8217;arancia</title><link>https://ricette.example.it/torta</link></item>
    <item><title>Spaghetti &amp; vongole</title><link>http://insicuro.example.it/x</link></item>
  </channel></rss>`;
  it('legge titolo, link e data; scarta i link non https', () => {
    const items = parseFeed(rss);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({ title: 'Pasta con crema di carote e alici', url: 'https://ricette.example.it/pasta-carote', publishedAt: '2026-12-14' });
    expect(items[1]!.title).toBe('Torta di Natale all’arancia');
  });
  it('legge anche Atom', () => {
    const atom = `<feed><entry><title>Udon al curry</title><link rel="alternate" href="https://example.com/udon"/><published>2026-12-01T10:00:00Z</published></entry></feed>`;
    expect(parseFeed(atom)).toEqual([{ title: 'Udon al curry', url: 'https://example.com/udon', publishedAt: '2026-12-01' }]);
  });
  it('tiene solo la pasta, non dolci, risotti o pasta sfoglia', () => {
    expect(['Pasta vedova al sugo finto', 'Pad Mee Korat noodles', 'Crockpot Lasagna'].every(isPastaTitle)).toBe(true);
    expect(['Torta rustica di Natale', 'Risotto natalizio', 'Cheesecake pasta phillo', 'Gamberi in crosta con pasta sfoglia', 'Tortellini brisée (vegetali)'].some(isPastaTitle)).toBe(false);
  });
  it('deduplica contro catalogo e coda, non ripete e scarta le voci troppo vecchie', () => {
    const known = new Set(['https://ricette.example.it/gia-in-catalogo']);
    const queue = [{ url: 'https://ricette.example.it/vecchia', title: 'Pasta vecchia', source: 'X', foundAt: '2026-01-01', publishedAt: null }];
    const found = [
      { title: 'Pasta nuova', url: 'https://www.ricette.example.it/nuova/', publishedAt: null, source: 'X' },
      { title: 'Pasta nuova', url: 'https://ricette.example.it/nuova', publishedAt: null, source: 'X' },
      { title: 'Pasta già vista', url: 'https://ricette.example.it/gia-in-catalogo', publishedAt: null, source: 'X' },
    ];
    const { queue: next, added } = mergeDiscovered(queue, found, known, '2026-12-16');
    expect(added.map((a) => a.title)).toEqual(['Pasta nuova']);
    expect(next.map((a) => a.title)).toEqual(['Pasta nuova']); // la voce di gennaio è oltre i 120 giorni
    expect(mergeDiscovered(next, found, known, '2026-12-17').added).toEqual([]); // seconda esecuzione: nulla di nuovo
  });
});

describe('catalogo vivo: pubblicazione delle sole approvazioni valide', () => {
  const cand = [
    { id: 'A', audit: { status: 'verified', hash: 'aaaa1111' } },
    { id: 'B', audit: { status: 'verified', hash: 'bbbb2222' } },
    { id: 'C', audit: { status: 'corrected_pending_review', hash: 'cccc3333' } },
    { id: 'D', audit: null },
  ];
  const d = (candidate_id: string, hash: string, decision: 'approve' | 'reject', decided_at = '2026-12-10T10:00:00Z'): RemoteDecision => ({ candidate_id, hash, decision, decided_at });

  it('nessuna approvazione: nessuna pubblicazione', () => {
    expect(selectApprovals([], cand, {}).added).toEqual([]);
  });
  it('approvata con l\'impronta attuale e audit verificato: si pubblica', () => {
    const r = selectApprovals([d('A', 'aaaa1111', 'approve')], cand, {});
    expect(r.added).toEqual(['A']);
    expect(r.approvals.A).toEqual({ hash: 'aaaa1111', approvedAt: '2026-12-10' });
  });
  it('dati cambiati dopo l\'approvazione: non si pubblica, approvazione scaduta', () => {
    const r = selectApprovals([d('B', 'vecchia1', 'approve')], cand, {});
    expect(r.added).toEqual([]);
    expect(r.stale).toEqual(['B']);
  });
  it('audit non verificato o candidata senza audit: mai pubblicata', () => {
    const r = selectApprovals([d('C', 'cccc3333', 'approve'), d('D', 'dddd4444', 'approve'), d('Z', 'zzzz', 'approve')], cand, {});
    expect(r.added).toEqual([]);
    expect(r.skipped.sort()).toEqual(['C', 'D', 'Z']);
  });
  it('un rifiuto successivo prevale sull\'approvazione', () => {
    const r = selectApprovals([d('A', 'aaaa1111', 'approve', '2026-12-10T10:00:00Z'), d('A', 'aaaa1111', 'reject', '2026-12-11T10:00:00Z')], cand, {});
    expect(r.added).toEqual([]);
  });
  it('idempotente, e una versione ritirata con rollback non torna da sola', () => {
    const first = selectApprovals([d('A', 'aaaa1111', 'approve')], cand, {});
    expect(selectApprovals([d('A', 'aaaa1111', 'approve')], cand, first.approvals).added).toEqual([]);
    const revoked = { A: { ...first.approvals.A!, revoked: '2026-12-20' } };
    expect(selectApprovals([d('A', 'aaaa1111', 'approve')], cand, revoked).added).toEqual([]);
  });
});

describe('catalogo vivo: impronta completa, rollback (M08)', () => {
  const cand = [
    { id: 'A', audit: { status: 'verified', hash: 'aaaa1111' } },
    { id: 'B', audit: { status: 'verified', hash: 'bbbb2222' } },
  ];
  const d = (candidate_id: string, hash: string): RemoteDecision => ({ candidate_id, hash, decision: 'approve', decided_at: '2026-12-10T10:00:00Z' });
  it('nessun numero massimo: tutte le approvazioni valide entrano insieme', () => {
    const r = selectApprovals([d('A', 'aaaa1111'), d('B', 'bbbb2222')], cand, {});
    expect(r.added).toEqual(['A', 'B']);
    expect(Object.keys(r.approvals)).toEqual(['A', 'B']);
  });
  const audit = { status: 'verified', decision: 'reserve', source_url: 'https://x.it/r', source_servings: 4, patch: { total_min: 25 }, findings: ['ok'] };
  const raw = { candidate_id: 'M9', title_it: 'Pasta', ingredients: [{ name: 'pasta', qty: 320 }] };
  it('l\'impronta cambia se cambia qualsiasi parte della versione: grezzo, revisione, patch, rilievi', () => {
    const h = candidateVersionHash(raw, undefined, audit);
    expect(candidateVersionHash(structuredClone(raw), null, structuredClone(audit))).toBe(h);
    expect(candidateVersionHash({ ...raw, ingredients: [{ name: 'pasta', qty: 350 }] }, undefined, audit)).not.toBe(h);
    expect(candidateVersionHash(raw, { title_it: 'Altro' }, audit)).not.toBe(h);
    expect(candidateVersionHash(raw, undefined, { ...audit, patch: { total_min: 20 } })).not.toBe(h);
    expect(candidateVersionHash(raw, undefined, { ...audit, findings: ['altro'] })).not.toBe(h);
  });
  it('approvata con l\'impronta giusta: attiva; ritirata o cambiata dopo: archiviata, non sparisce; mai vista: in coda', () => {
    const h = candidateVersionHash(raw, undefined, audit);
    expect(stagedOutcome(audit, { hash: h, approvedAt: '2026-12-10' }, h).outcome).toBe('active');
    expect(stagedOutcome(audit, { hash: h, approvedAt: '2026-12-10', revoked: '2026-12-20' }, h).outcome).toBe('archived');
    expect(stagedOutcome(audit, { hash: h, approvedAt: '2026-12-10' }, 'cambiata').outcome).toBe('archived');
    expect(stagedOutcome(audit, undefined, h).outcome).toBe('queue');
    expect(stagedOutcome({ ...audit, status: 'needs_review' }, { hash: h, approvedAt: '2026-12-10' }, h).outcome).toBe('archived');
    expect(stagedOutcome({ ...audit, decision: 'publish' }, undefined, h).outcome).toBe('active');
  });
});

describe('catalog:check, requisiti di una ricetta attiva (M08)', () => {
  const steps = [{ text: 'Cuoci la pasta in acqua salata.' }];
  it('fallisce senza record di audit', () => {
    expect(activeRecipeProblem({ id: 'x', steps })).toMatch(/senza audit/);
    expect(activeRecipeProblem({ id: 'x', audit: null, steps })).toMatch(/senza audit/);
  });
  it('fallisce con audit non verificato', () => {
    expect(activeRecipeProblem({ id: 'x', audit: { status: 'corrected_pending_review' }, steps })).toMatch(/non verificata/);
  });
  it('fallisce con una dose assoluta nei passaggi', () => {
    expect(activeRecipeProblem({ id: 'x', audit: { status: 'verified' }, steps: [{ text: 'Aggiungi 200 g di panna.' }] })).toMatch(/quantità assoluta/);
  });
  it('passa con audit verificato e passaggi senza dosi', () => {
    expect(activeRecipeProblem({ id: 'x', audit: { status: 'verified' }, steps })).toBeNull();
  });
});

describe('porzioni stimate (C2)', () => {
  it('riconosce solo le porzioni dedotte, non quelle dichiarate', () => {
    expect(servingsEstimated({ findings: ['Conversione documentata (C2): la fonte non dichiara le porzioni; 250 g / 100 g = 3 porzioni.'] })).toBe(true);
    expect(servingsEstimated({ findings: ['Conversione documentata: la fonte non dichiara le porzioni; 300 g / 100 g = 3 porzioni (C2).'] })).toBe(true);
    expect(servingsEstimated({ findings: ['Proporzioni stimate per 2 sostituite con quelle della fonte per 4.'] })).toBe(false);
    expect(servingsEstimated({ findings: ['Conversione documentata (C1): 1 cup di parmigiano = 100 g.'] })).toBe(false);
  });
});

describe('catalogo generato: porzioni stimate dichiarate (M08)', () => {
  it('le ricette con porzioni dedotte lo dicono, quelle dichiarate no', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const cat = JSON.parse(readFileSync(join(process.cwd(), 'data', 'recipes.json'), 'utf8')) as {
      recipes: Array<{ status: string; audit?: { servingsEstimated?: boolean }; editorial: { adapted: string } }>;
    };
    const est = cat.recipes.filter((r) => r.audit?.servingsEstimated);
    expect(est.length).toBeGreaterThan(0);
    for (const r of est) expect(r.editorial.adapted).toMatch(/non dichiara le porzioni/);
    for (const r of cat.recipes.filter((x) => x.status === 'active' && !x.audit?.servingsEstimated))
      expect(r.editorial.adapted).not.toMatch(/stima di PASTATA/);
  });
});

describe('testi per chi cucina', () => {
  const r = {
    title: 'Fusilli al limone',
    description: 'Cremosi e veloci.',
    ingredients: [{ name: 'fusilli', qty: 227, note: '8 oz; la fonte usa fettuccine' }, { name: 'sale', qty: 1, note: 'kosher nella fonte' }, { name: 'limone', qty: 1, note: 'solo la scorza' }],
    steps: [{ text: 'Cuoci i fusilli e tieni da parte una tazza di acqua di cottura.' }],
    substitutions: ['Basilico → menta, come suggerisce la fonte'],
    mistakes: [],
    foodSafety: [],
  };
  const texts = { '8 oz; la fonte usa fettuccine': 'o fettuccine', 'kosher nella fonte': '', 'Basilico → menta, come suggerisce la fonte': 'Basilico → menta' };
  it('sostituisce le note di lavorazione, toglie quelle vuote e non tocca le dosi', () => {
    const out = publicTexts(r, texts);
    expect(out.ingredients).toEqual([{ name: 'fusilli', qty: 227, note: 'o fettuccine' }, { name: 'sale', qty: 1 }, { name: 'limone', qty: 1, note: 'solo la scorza' }]);
    expect(out.substitutions).toEqual(['Basilico → menta']);
    expect(out.steps).toEqual(r.steps);
    expect(internalWording(out)).toBeNull();
  });
  it('riconosce i testi di lavorazione', () => {
    expect(internalWording(r)).toBe('8 oz; la fonte usa fettuccine');
    for (const t of ['Variante (ricetta accorpata in M04)', 'citato nel procedimento senza dose', '1/4 di cup']) expect(internalWording({ ...r, ingredients: [], substitutions: [t] })).toBe(t);
  });
  it('nel catalogo pubblicato non ne resta nessuno', async () => {
    const { readFileSync } = await import('node:fs');
    const cat = JSON.parse(readFileSync('data/recipes.json', 'utf8')) as { recipes: Array<typeof r & { id: string }> };
    expect(cat.recipes.filter((x) => internalWording(x)).map((x) => x.id)).toEqual([]);
  });
});
