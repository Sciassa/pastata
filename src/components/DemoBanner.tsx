import { Link } from 'react-router';
import { useAuth } from '@/state/auth';

/** Striscia sempre visibile nel build demo: dice dove stanno i dati e chi si sta "impersonando". */
export function DemoBanner() {
  const { backend, status } = useAuth();
  const who = backend?.demo?.current();
  return (
    <div className="demo-banner" role="note">
      <strong>Modalità demo</strong>
      <span className="demo-banner__text">dati salvati su questo dispositivo</span>
      <Link to="/demo" className="demo-banner__link">
        {status === 'member' && who ? `Sei ${who.name} · cambia` : 'Prova come Seppia'}
      </Link>
    </div>
  );
}
