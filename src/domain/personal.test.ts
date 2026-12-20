import { describe, expect, it } from 'vitest';
import { buildPersonal } from './personal';
import { EXAMPLE_DRAFT, EXAMPLE_ID, EXAMPLE_NUMBER } from './personal-example';

const META = { id: EXAMPLE_ID, number: EXAMPLE_NUMBER, example: false };

describe('ricette personali: dosi fisse nei passaggi', () => {
  it('la ricetta di esempio non ne ha: nessun avviso', () => {
    const built = buildPersonal(EXAMPLE_DRAFT, META);
    expect(built.recipe).not.toBeNull();
    expect(built.warnings.filter((w) => w.includes('dose fissa'))).toEqual([]);
  });

  it('un passaggio scritto a mano con «200 g di…» o «2 spicchi» viene segnalato, ma la ricetta si pubblica', () => {
    const steps = EXAMPLE_DRAFT.steps.map((s, i) => (i === 0 ? { ...s, text: 'Cuoci 200 g di spaghetti in acqua salata con 2 spicchi di aglio.' } : s));
    const built = buildPersonal({ ...EXAMPLE_DRAFT, steps }, META);
    expect(built.recipe).not.toBeNull();
    const fixed = built.warnings.filter((w) => w.includes('dose fissa'));
    expect(fixed.length).toBeGreaterThanOrEqual(1);
    expect(fixed.every((w) => w.startsWith('Passaggio 1:'))).toBe(true);
    expect(fixed.join(' ')).toContain('200 g');
  });

  it('tempi, temperature, frazioni e acqua non sono dosi fisse', () => {
    const steps = EXAMPLE_DRAFT.steps.map((s, i) =>
      i === 0 ? { ...s, text: 'Cuoci gli spaghetti per 9 minuti; aggiungi metà del prezzemolo e un mestolo di acqua di cottura.' } : s,
    );
    const built = buildPersonal({ ...EXAMPLE_DRAFT, steps }, META);
    expect(built.warnings.filter((w) => w.includes('dose fissa'))).toEqual([]);
  });
});
