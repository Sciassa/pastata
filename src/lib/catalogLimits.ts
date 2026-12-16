import type { Backend } from '@/lib/backend';

/**
 * M08: comunica al database quali ricette statiche sono attive in questa versione del sito
 * (site_settings.catalog_limits.staticIds). Il trigger `recipes_guard` conta con questo elenco esattamente
 * come `countActive` nell'app; senza elenco rifiuta nuove attivazioni. Scrive solo se l'elenco è cambiato.
 * Solo la proprietaria può scrivere le impostazioni (RLS).
 */
export async function syncCatalogLimits(backend: Backend, staticActive: ReadonlyArray<{ id: string }>): Promise<void> {
  const ids = staticActive.map((r) => r.id).sort();
  const cur = (await backend.getSettings()).catalog_limits as { staticIds?: unknown } | undefined;
  const prev = Array.isArray(cur?.staticIds) ? [...(cur.staticIds as string[])].sort() : null;
  if (prev && prev.length === ids.length && prev.every((x, i) => x === ids[i])) return;
  await backend.setSetting('catalog_limits', { staticIds: ids });
}
