import { describe, expect, it } from 'vitest';
import { recoverNpmArgs } from './npm-args';

describe('opzioni recuperate quando PowerShell mangia «--»', () => {
  it('senza variabili npm non cambia nulla', () => {
    expect(recoverNpmArgs(['private\\backup', '--production'], {})).toEqual({ argv: ['private\\backup', '--production'], recovered: [] });
  });

  it('recupera ambiente, opzioni con valore e opzioni col trattino', () => {
    const r = recoverNpmArgs(['private\\foto di prova.jpg'], {
      npm_config_production: 'true',
      npm_config_dry_run: 'true',
      npm_config_email: 'pietro@example.test',
      npm_config_keep_workers_dev: 'https://pastata.example.workers.dev',
    });
    expect(r.argv).toEqual([
      'private\\foto di prova.jpg',
      '--production',
      '--dry-run',
      '--email',
      'pietro@example.test',
      '--keep-workers-dev',
      'https://pastata.example.workers.dev',
    ]);
    expect(r.recovered).toEqual(['--production', '--dry-run', '--email', '--keep-workers-dev']);
  });

  it('la riga di comando ha la precedenza: nessun doppione, nessun secondo ambiente', () => {
    const r = recoverNpmArgs(['--preview', '--email=a@example.test'], { npm_config_preview: 'true', npm_config_email: 'b@example.test' });
    expect(r.argv).toEqual(['--preview', '--email=a@example.test']);
    expect(r.recovered).toEqual([]);
  });

  it('ignora valori che non sono opzioni vere (false, vuoto, «true» al posto di un valore)', () => {
    const r = recoverNpmArgs([], { npm_config_production: 'false', npm_config_yes: '', npm_config_email: 'true', npm_config_url: '' });
    expect(r.argv).toEqual([]);
  });
});
