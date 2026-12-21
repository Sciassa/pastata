/** Controlli dall'esterno su sito e API: usati da `health:check` e dal deploy. */
export interface Check {
  what: string;
  ok: boolean;
  note?: string;
}

/** `expectCatalog`: versione del catalogo appena pubblicata; se indicata, si controlla che online ci sia proprio quella. */
export async function healthCheck(base: string, expectCatalog?: string): Promise<Check[]> {
  const out: Check[] = [];
  const get = async (path: string) => {
    try {
      return await fetch(base + path, { redirect: 'manual', headers: { 'user-agent': 'pastata-health-check' } });
    } catch {
      return null;
    }
  };
  const page = await get('/');
  out.push({ what: 'Il sito risponde', ok: page?.status === 200 && (page.headers.get('content-type') ?? '').includes('text/html'), note: page ? `HTTP ${page.status}` : 'nessuna risposta' });
  if (page) out.push({ what: 'Protezioni del browser attive (CSP)', ok: (page.headers.get('content-security-policy') ?? '').includes("default-src 'self'") });
  const gift = await get('/regalo');
  out.push({ what: 'La pagina regalo si apre e non è indicizzabile', ok: gift?.status === 200 && (gift.headers.get('x-robots-tag') ?? '').includes('noindex'), note: gift ? `HTTP ${gift.status}` : undefined });
  const manifest = await get('/manifest.webmanifest');
  out.push({ what: 'L’app è installabile (manifest)', ok: manifest?.status === 200 });
  const sw = await get('/sw.js');
  out.push({ what: 'Funzionamento offline (service worker)', ok: sw?.status === 200 });

  const health = await get('/api/health');
  let body: { ok?: boolean; environment?: string; database?: string; photos?: string; login?: string; gift?: string; accounts?: string; catalog?: { version?: string; active?: number | null; staticActive?: number } } = {};
  try {
    body = health ? ((await health.json()) as typeof body) : {};
  } catch {
    /* non è JSON: l'API non c'è */
  }
  out.push({ what: 'L’API risponde', ok: health?.status === 200 && body.ok === true, note: health ? `HTTP ${health.status}${body.environment ? `, ambiente ${body.environment}` : ''}` : 'nessuna risposta' });
  out.push({ what: 'Database', ok: body.database === 'ok', note: body.database });
  out.push({ what: 'Archivio foto', ok: body.photos === 'ok', note: body.photos });
  out.push({ what: 'Accesso con Google configurato', ok: body.login === 'configurato', note: body.login });
  out.push({ what: 'Codice regalo configurato', ok: body.gift === 'configurato', note: body.gift });
  out.push({ what: 'Il catalogo si conta', ok: typeof body.catalog?.active === 'number', note: body.catalog ? `${body.catalog.active} ricette attive` : undefined });
  if (expectCatalog) out.push({ what: 'È online la versione appena pubblicata', ok: body.catalog?.version === expectCatalog, note: body.catalog?.version ? `catalogo ${body.catalog.version}` : undefined });
  const diary = await get('/api/diary');
  out.push({ what: 'I dati privati chiedono l’accesso', ok: diary?.status === 401 && diary.headers.get('cache-control') === 'no-store', note: diary ? `HTTP ${diary.status}` : undefined });
  const photo = await get('/api/photos/00000000-0000-4000-8000-000000000000');
  out.push({ what: 'Le foto non sono pubbliche', ok: photo?.status === 401, note: photo ? `HTTP ${photo.status}` : undefined });
  // Account personali: il database conosce le tabelle nuove, e amici, avvisi ed esportazione chiedono l'accesso.
  out.push({ what: 'Account personali attivi (database aggiornato)', ok: body.accounts === 'aperti', note: body.accounts ?? 'versione precedente: pubblica di nuovo per aggiornare' });
  const personal = await Promise.all(['/api/friends', '/api/notifications', '/api/me/export', '/api/diary/invites', '/api/people/pastata'].map(get));
  out.push({ what: 'Amici, avvisi ed esportazione chiedono l’accesso', ok: personal.every((r) => r?.status === 401), note: personal.map((r) => r?.status ?? '—').join(' ') });
  // Aprire la pagina del regalo o chiederne lo stato non consuma nulla: il riscatto è solo un POST di chi ha fatto l'accesso.
  const redeem = await get('/api/gift/redeem');
  out.push({ what: 'Il regalo non si consuma aprendo un link', ok: redeem !== null && redeem.status >= 400, note: redeem ? `HTTP ${redeem.status}` : undefined });
  return out;
}
