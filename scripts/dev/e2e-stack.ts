/**
 * Stack locale completo per i test end-to-end «veri»: Worker (sito compilato + API + D1 + KV locali) e provider
 * di accesso finto al posto di Google. Parte da dati vuoti a ogni avvio; non tocca Cloudflare né .dev.vars.
 *
 *   npm run build && npx tsx scripts/dev/e2e-stack.ts      → http://localhost:8788
 *
 * Il primo proprietario è preparato come farebbe `npm run owner:bootstrap` (invito per l'account di prova «pietro»).
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WRANGLER = join(REPO, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const STATE = join(REPO, '.wrangler', 'e2e');
const PORT = Number(process.env.E2E_PORT ?? 8788);
const OIDC_PORT = Number(process.env.E2E_OIDC_PORT ?? 8791);
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', NO_COLOR: '1', CI: '1' };

if (!existsSync(join(REPO, 'dist', 'index.html'))) {
  console.error('Manca dist/: esegui prima `npm run build`.');
  process.exit(1);
}
rmSync(STATE, { recursive: true, force: true });
const run = (args: string[]) => {
  const r = spawnSync(process.execPath, [WRANGLER, ...args], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'] });
  if (r.status !== 0) {
    console.error(r.stdout.toString(), r.stderr.toString());
    process.exit(1);
  }
};
run(['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', STATE]);
run([
  'd1',
  'execute',
  'DB',
  '--local',
  '--persist-to',
  STATE,
  '--command',
  `INSERT INTO invites (email, role, created_at) VALUES ('pietro@example.test', 'owner', '${new Date().toISOString()}')`,
]);

const secret = () => randomBytes(32).toString('base64url');
const children = [
  spawn(process.execPath, [join(REPO, 'node_modules', 'tsx', 'dist', 'cli.mjs'), join(REPO, 'scripts', 'dev', 'fake-oidc.ts')], {
    cwd: REPO,
    env: { ...env, FAKE_OIDC_PORT: String(OIDC_PORT) },
    stdio: 'inherit',
  }),
  spawn(
    process.execPath,
    [
      WRANGLER,
      'dev',
      '--port',
      String(PORT),
      '--persist-to',
      STATE,
      '--var',
      `OIDC_TEST_ISSUER:http://localhost:${OIDC_PORT}`,
      '--var',
      'GOOGLE_CLIENT_ID:pastata-e2e',
      '--var',
      'GOOGLE_CLIENT_SECRET:pastata-e2e',
      '--var',
      `SESSION_SECRET:${secret()}`,
      '--var',
      `GIFT_PEPPER:${secret()}`,
      '--var',
      `PHOTO_LIMIT_BYTES:${process.env.E2E_PHOTO_LIMIT_BYTES ?? '4000000'}`,
    ],
    { cwd: REPO, env, stdio: 'inherit' },
  ),
];
const stop = () => {
  for (const c of children) c.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const c of children) c.on('exit', (code) => code && stop());
