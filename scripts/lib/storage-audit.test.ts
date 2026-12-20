import { describe, expect, it } from 'vitest';
import { auditStorage, describeAudit } from './storage-audit';

const k = (n: number) => `photo/00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('controllo dello spazio: database (D1) contro archivio (KV)', () => {
  it('distingue attive, in corso, in attesa di cancellazione, orfane e mancanti', () => {
    const a = auditStorage(
      [
        { name: k(1), metadata: { bytes: '300000' } }, // attiva
        { name: k(2) }, // attiva caricata prima di M09.1: senza dimensione nei metadati → vale quella del database
        { name: k(3), metadata: { bytes: '100000' } }, // caricamento in corso, byte già arrivati
        { name: k(5), metadata: { bytes: '250000' } }, // eliminata, non ancora pulita
        { name: k(7), metadata: { bytes: '400000' } }, // orfana con dimensione
        { name: k(8) }, // orfana di dimensione ignota
      ],
      [
        { storage_key: k(1), status: 'ready', bytes: 300000 },
        { storage_key: k(2), status: 'ready', bytes: 200000 },
        { storage_key: k(3), status: 'pending', bytes: 100000 },
        { storage_key: k(4), status: 'pending', bytes: 150000 }, // prenotata, byte mai arrivati
        { storage_key: k(9), status: 'ready', bytes: 500000 }, // attiva ma i byte non ci sono
      ],
      [
        { storage_key: k(5), bytes: 250000 },
        { storage_key: k(6), bytes: 120000 }, // già cancellata da KV, riga ancora in elenco
      ],
    );
    expect(a.active).toEqual({ count: 2, bytes: 500000 });
    expect(a.pending).toEqual({ count: 2, bytes: 100000, inKv: 1 });
    expect(a.awaiting).toEqual({ count: 1, bytes: 250000 });
    expect(a.staleTombstones).toBe(1);
    expect(a.orphans).toMatchObject({ count: 2, bytes: 400000, keys: [k(7), k(8)], unknown: [k(8)] });
    expect(a.missing).toEqual([k(9)]);
    expect(a.declaredBytes).toBe(300000 + 200000 + 100000 + 150000 + 500000 + 250000 + 120000);
    expect(a.kvBytes).toBe(300000 + 200000 + 100000 + 250000 + 400000);
    expect(a.kvKeys).toBe(6);
    const text = describeAudit(a, 'PROVA').join('\n');
    expect(text).toMatch(/Foto attive:\s+2/);
    expect(text).toMatch(/Orfane.*: 2 .*1 di dimensione ignota/);
    expect(text).toMatch(/1 foto attive NON hanno i byte/);
  });

  it('le orfane senza metadati si pesano scaricandole', () => {
    const a = auditStorage([{ name: k(8) }], [], [], new Map([[k(8), 77000]]));
    expect(a.orphans).toMatchObject({ count: 1, bytes: 77000, unknown: [] });
    expect(a.kvBytes).toBe(77000);
  });

  it('tutto in ordine: lo dice', () => {
    const a = auditStorage([{ name: k(1), metadata: { bytes: '300000' } }], [{ storage_key: k(1), status: 'ready', bytes: 300000 }], []);
    expect(a.missing).toEqual([]);
    expect(describeAudit(a, 'x').join('\n')).toMatch(/Database e archivio coincidono/);
  });
});
