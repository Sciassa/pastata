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
  it('la pubblicazione mensile controlla catalogo e test prima del commit e poi avvia i deploy', () => {
    const y = wf('catalog-monthly.yml');
    expect(y).toMatch(/actions: write/);
    expect(y.indexOf('build:demo')).toBeLessThan(y.indexOf('git commit'));
    expect(y).toMatch(/gh workflow run deploy-demo\.yml --ref main/);
    expect(y).toMatch(/gh workflow run deploy-production\.yml --ref main/);
    expect(y).not.toMatch(/SERVICE_ROLE|service_role/);
    // la base del limite di 215 viaggia con il catalogo: va nello stesso commit
    expect(y).toMatch(/git add data\/ worker\/static-catalog\.json/);
  });
});

describe('workflow dopo il passaggio a Cloudflare (M09)', () => {
  const all = ['ci.yml', 'catalog-monthly.yml', 'catalog-weekly.yml', 'deploy-demo.yml', 'deploy-production.yml'];

  it('nessun workflow usa più Supabase né chiavi amministrative globali', () => {
    for (const name of all) {
      const y = wf(name);
      expect(y, name).not.toMatch(/supabase/i);
      expect(y, name).not.toMatch(/CLOUDFLARE_API_KEY|CF_API_KEY|GLOBAL_API_KEY/);
    }
  });

  it('le credenziali Cloudflare stanno solo nel deploy della versione vera, che è spento finché non lo si attiva', () => {
    for (const name of all.filter((n) => n !== 'deploy-production.yml')) expect(wf(name), name).not.toMatch(/CLOUDFLARE_API_TOKEN|secrets\./);
    const y = wf('deploy-production.yml');
    expect(y).toMatch(/if: github\.ref == 'refs\/heads\/main' && vars\.CLOUDFLARE_DEPLOY == 'true'/);
    expect(y).not.toMatch(/pull_request/);
    expect(y).toMatch(/permissions:\n {2}contents: read/);
    expect(y.indexOf('npm run test:worker')).toBeLessThan(y.indexOf('deploy.ts --production'));
    expect(y.indexOf('npm run build')).toBeLessThan(y.indexOf('deploy.ts --production'));
  });

  it('le pull request si verificano senza credenziali e senza pubblicare', () => {
    const y = wf('ci.yml');
    expect(y).toMatch(/--dry-run/);
    expect(y).not.toMatch(/wrangler deploy(?! --dry-run)|deploy\.ts --(preview|production)(?! --dry-run)/);
    expect(y).toMatch(/test:e2e:worker/);
  });

  it('nessun workflow tiene «sveglio» il sito con richieste finte', () => {
    for (const name of all) expect(wf(name), name).not.toMatch(/keep.?alive|curl .*\/api\/health|ping/i);
  });

  it('la pubblicazione mensile legge solo l’API pubblica, senza chiavi', () => {
    const y = wf('catalog-monthly.yml');
    expect(y).toMatch(/PASTATA_API_URL: \$\{\{ vars\.PASTATA_API_URL \}\}/);
    const src = readFileSync(join(process.cwd(), 'scripts', 'catalog', 'publish-approved.mts'), 'utf8');
    expect(src).not.toMatch(/authorization|apikey|cookie/i);
    expect(src).toMatch(/\/api\/catalog\/decisions/);
  });
});
