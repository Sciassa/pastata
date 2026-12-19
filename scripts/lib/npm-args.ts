/**
 * Recupero delle opzioni quando PowerShell «mangia» il separatore `--`.
 *
 * In PowerShell `npm` è lo script `npm.ps1`: in alcune versioni il `--` di `npm run comando -- --production` viene
 * consumato da PowerShell e non arriva a npm. npm allora tiene le opzioni per sé e allo script le passa solo come
 * variabili d'ambiente `npm_config_*`. Senza questo recupero un comando pensato per `--production` girerebbe
 * in silenzio sui dati locali. Le opzioni scritte davvero sulla riga di comando hanno sempre la precedenza.
 */
const BOOLEAN = ['local', 'preview', 'production', 'dry-run', 'yes', 'force', 'cancel', 'photos-only', 'with-code', 'no-rollback'] as const;
const VALUE = ['email', 'domain', 'keep-workers-dev', 'persist-to', 'url', 'message'] as const;

export function recoverNpmArgs(argv: string[], env: Record<string, string | undefined> = process.env): { argv: string[]; recovered: string[] } {
  const out = [...argv];
  const recovered: string[] = [];
  const has = (name: string) => out.some((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  const read = (name: string) => env[`npm_config_${name.replace(/-/g, '_')}`];
  for (const name of BOOLEAN) {
    if (read(name) === 'true' && !has(name)) {
      out.push(`--${name}`);
      recovered.push(`--${name}`);
    }
  }
  for (const name of VALUE) {
    const v = read(name);
    if (v && v !== 'true' && v !== 'false' && !has(name)) {
      out.push(`--${name}`, v);
      recovered.push(`--${name}`);
    }
  }
  return { argv: out, recovered };
}

/** Per gli script: argomenti della riga di comando, con le opzioni recuperate da npm se servisse (e un avviso). */
export function scriptArgs(): string[] {
  const { argv, recovered } = recoverNpmArgs(process.argv.slice(2));
  if (recovered.length) console.error(`Nota: opzioni ricevute tramite npm (il separatore «--» non è arrivato): ${recovered.join(' ')}`);
  return argv;
}
