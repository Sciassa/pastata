import { Link } from 'react-router';
import type { StorageInfo } from '@/lib/backend';

/**
 * Avviso sullo spazio delle foto: informativo al 70%, evidente all'85% con invito al backup, blocco a circa 900 MB.
 * Le soglie le decide il server; qui si mostra soltanto il livello.
 */
export function StorageNotice({ level, owner = false }: { level: StorageInfo['level'] | undefined; owner?: boolean }) {
  if (!level || level === 'ok') return null;
  const backup = owner ? (
    'Scarica le foto qui sotto e poi elimina dal diario quelle che non servono.'
  ) : (
    <>
      Il proprietario può fare un backup dal <Link to="/admin?tab=dati">pannello</Link>.
    </>
  );
  if (level === 'notice')
    return (
      <p className="t-small t-muted" role="status">
        Lo spazio per le foto è pieno per più di due terzi. Per ora non serve fare nulla.
      </p>
    );
  return (
    <div className={`callout ${level === 'blocked' ? 'callout--warn' : ''}`} role="status">
      <p className="t-small">
        <strong>{level === 'blocked' ? 'Spazio per le foto finito: i nuovi caricamenti sono sospesi.' : 'Lo spazio per le foto sta per finire.'}</strong> {backup} Le foto già salvate restano al loro posto.
      </p>
    </div>
  );
}
