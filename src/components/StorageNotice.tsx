import { Link } from 'react-router';
import type { StorageInfo } from '@/lib/backend';

/**
 * Avviso sullo spazio comune delle foto: informativo al 70%, evidente all'85%, blocco dei caricamenti poco prima del limite.
 * Le soglie le decide il server; qui si mostra soltanto il livello. `manager`: chi gestisce il ricettario (vede i totali
 * nel pannello: solo numeri, mai le foto degli altri).
 */
export function StorageNotice({ level, manager = false }: { level: StorageInfo['level'] | undefined; manager?: boolean }) {
  if (!level || level === 'ok') return null;
  const what = manager ? (
    <>
      I dettagli sono nel <Link to="/admin?tab=dati">pannello</Link>.
    </>
  ) : (
    'Per liberare spazio, elimina le foto che non ti servono.'
  );
  if (level === 'notice')
    return (
      <p className="t-small t-muted" role="status">
        Lo spazio per le foto è occupato per più di due terzi.
      </p>
    );
  return (
    <div className={`callout ${level === 'blocked' ? 'callout--warn' : ''}`} role="status">
      <p className="t-small">
        <strong>{level === 'blocked' ? 'Spazio per le foto finito: i nuovi caricamenti sono sospesi.' : 'Lo spazio per le foto sta per finire.'}</strong> {what} Le foto già salvate non vengono toccate.
      </p>
    </div>
  );
}
