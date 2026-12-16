import { describe, expect, it } from 'vitest';
import { isPastaTitle, mergeDiscovered, parseFeed, selectApprovals, type RemoteDecision } from './lib';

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
