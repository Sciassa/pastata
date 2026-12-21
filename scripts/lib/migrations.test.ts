import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { additiveProblems, migrationCompat } from './migrations';

const DIR = join(import.meta.dirname, '..', '..', 'worker', 'migrations');
const files = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();

describe('migrazioni: compatibilità con la versione già online', () => {
  it('ogni migrazione dichiara la compatibilità; i nomi sono numerati senza buchi', () => {
    expect(files.length).toBeGreaterThan(0);
    files.forEach((f, i) => expect(f.slice(0, 4)).toBe(String(i + 1).padStart(4, '0')));
    for (const f of files) expect(readFileSync(join(DIR, f), 'utf8').split('\n').slice(0, 5).join('\n'), f).toMatch(/^-- compat: (additive|breaking)$/m);
  });

  it('le migrazioni dichiarate «additive» aggiungono soltanto (così si può tornare alla versione precedente senza toccare i dati)', () => {
    for (const f of files) {
      const sql = readFileSync(join(DIR, f), 'utf8');
      if (migrationCompat(sql) === 'additive') expect(additiveProblems(sql), f).toEqual([]);
    }
  });

  it('oggi tutte le migrazioni sono additive: il ritorno automatico resta disponibile', () => {
    for (const f of files) expect(migrationCompat(readFileSync(join(DIR, f), 'utf8')), f).toBe('additive');
  });

  it('senza dichiarazione vale la prudenza: breaking', () => {
    expect(migrationCompat('CREATE TABLE x (id INTEGER);')).toBe('breaking');
    expect(migrationCompat('-- compat: breaking\nDROP TABLE x;')).toBe('breaking');
    expect(migrationCompat('-- compat: additive\nCREATE TABLE x (id INTEGER);')).toBe('additive');
  });

  it('riconosce ciò che romperebbe la versione precedente', () => {
    expect(additiveProblems('DROP TABLE recipes;')).toEqual(['DROP TABLE']);
    expect(additiveProblems('ALTER TABLE a RENAME TO b;')).toEqual(['RENAME']);
    expect(additiveProblems('ALTER TABLE a DROP COLUMN b;')).toEqual(['DROP COLUMN']);
    expect(additiveProblems('ALTER TABLE a ADD COLUMN b TEXT NOT NULL;')).toEqual(['ADD COLUMN NOT NULL senza DEFAULT: b']);
    expect(additiveProblems('ALTER TABLE a ADD COLUMN b INTEGER NOT NULL DEFAULT 0;')).toEqual([]);
    expect(additiveProblems('UPDATE recipes SET status = 1;')).toEqual(['UPDATE su dati esistenti: recipes']);
    expect(additiveProblems('DELETE FROM recipes;')).toEqual(['DELETE sui dati']);
    // Riempire una colonna appena aggiunta nello stesso file non tocca nulla che la versione precedente conosca…
    expect(additiveProblems("ALTER TABLE a ADD COLUMN b TEXT;\nUPDATE a SET b = coalesce((SELECT x FROM c WHERE c.id = a.id), lower(a.d), ',') WHERE b IS NULL;")).toEqual([]);
    expect(additiveProblems('ALTER TABLE a ADD COLUMN b TEXT;\nALTER TABLE a ADD COLUMN c INTEGER;\nUPDATE a\n   SET b = d, c = e\n WHERE d IS NOT NULL;')).toEqual([]);
    // …ma basta una colonna che esisteva già, o la tabella sbagliata, per non essere più «solo aggiunte».
    expect(additiveProblems('ALTER TABLE a ADD COLUMN b TEXT;\nUPDATE a SET b = d, d = NULL;')).toEqual(['UPDATE su dati esistenti: a']);
    expect(additiveProblems('ALTER TABLE a ADD COLUMN b TEXT;\nUPDATE z SET b = 1;')).toEqual(['UPDATE su dati esistenti: z']);
    expect(additiveProblems('DROP TRIGGER t;')).toEqual(['DROP TRIGGER t senza ricrearlo']);
    expect(additiveProblems('DROP TRIGGER t;\nCREATE TRIGGER t AFTER DELETE ON a BEGIN DELETE FROM b WHERE id = OLD.id; END;')).toEqual([]);
    expect(additiveProblems('-- DROP TABLE solo in un commento\nCREATE TABLE x (id INTEGER);')).toEqual([]);
  });
});
