import { describe, expect, it } from 'vitest';
import { DEMO_PERSONAS, DEMO_SCHEMA, migrateDemoState } from './demo';
import { BackendError } from './types';

describe('demo: stato e migrazioni', () => {
  it('senza dati salvati crea uno stato vuoto con le persone di prova', () => {
    const s = migrateDemoState(undefined);
    expect(s.schema).toBe(DEMO_SCHEMA);
    expect(s.entries).toEqual([]);
    // Un ruolo nel ricettario lo hanno solo due persone di prova: la terza ha un account personale e basta.
    expect(s.members.map((m) => m.role)).toEqual(['owner', 'collaborator']);
    expect(Object.values(s.users).map((u) => u.username)).toEqual(['seppia', 'pietro', 'ospite']);
    // indirizzi nel dominio riservato: mai email reali
    for (const m of s.members) expect(m.email).toMatch(/@demo\.invalid$/);
  });
  it('rifiuta dati salvati da una versione futura invece di rovinarli', () => {
    expect(() => migrateDemoState({ schema: DEMO_SCHEMA + 1 })).toThrow(BackendError);
  });
  it('tiene i dati della versione corrente così come sono', () => {
    const s = migrateDemoState(undefined);
    expect(migrateDemoState(s)).toBe(s);
  });
  it('le persone hanno ruoli solo dichiarativi, uno per tipo', () => {
    expect(DEMO_PERSONAS.map((p) => p.id)).toEqual(['seppia', 'pietro', 'ospite']);
  });
});
