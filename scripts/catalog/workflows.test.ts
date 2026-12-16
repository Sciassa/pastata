import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const wf = (name: string) => readFileSync(join(process.cwd(), '.github', 'workflows', name), 'utf8');

describe('workflow del catalogo vivo (M08)', () => {
  it('la scoperta settimanale, se cambia la coda, avvia il deploy (un push con GITHUB_TOKEN non lo farebbe)', () => {
    const y = wf('catalog-weekly.yml');
    expect(y).toMatch(/actions: write/);
    expect(y).toMatch(/if: steps\.discover\.outputs\.changed == 'true'\s+env:\s+GH_TOKEN: \$\{\{ github\.token \}\}\s+run: gh workflow run deploy-demo\.yml --ref main/);
  });
  it('la pubblicazione mensile controlla catalogo e test prima del commit e poi avvia il deploy', () => {
    const y = wf('catalog-monthly.yml');
    expect(y).toMatch(/actions: write/);
    expect(y.indexOf('build:demo')).toBeLessThan(y.indexOf('git commit'));
    expect(y).toMatch(/gh workflow run deploy-demo\.yml --ref main/);
    expect(y).not.toMatch(/SERVICE_ROLE|service_role/);
  });
});
