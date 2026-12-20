import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { getBackend } from '@/lib/backend';
import { safeNext } from '@/lib/env';
import { ErrorState, Loading } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';

/**
 * Pagina di servizio dell'accesso. Il ritorno da Google lo gestisce il server (/api/auth/callback), che poi porta
 * direttamente alla pagina richiesta; qui si arriva quando qualcosa non è andato (accesso annullato, richiesta scaduta)
 * e, nei test, dopo l'accesso simulato. Si torna solo a un percorso interno (niente open redirect).
 */
export default function AuthCallback() {
  usePageTitle('Accesso', { noindex: true });
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const next = safeNext(url.searchParams.get('next'));
    const errDesc = url.searchParams.get('error_description') ?? new URLSearchParams(url.hash.slice(1)).get('error_description');
    if (errDesc) {
      setError(errDesc.slice(0, 200));
      return;
    }
    let alive = true;
    (async () => {
      try {
        const b = await getBackend();
        const user = await b.getUser();
        if (!alive) return;
        if (!user) {
          setError('La sessione non è stata creata. Il link potrebbe essere scaduto: riprova ad accedere.');
          return;
        }
        navigate(next, { replace: true });
      } catch {
        if (alive) setError('Accesso non completato: controlla la connessione e riprova.');
      }
    })();
    return () => {
      alive = false;
    };
  }, [navigate]);

  if (error)
    return (
      <div className="page wrap page--narrow">
        <ErrorState title="Accesso non riuscito" action={<Link to="/profilo" className="btn btn--ink">Riprova</Link>}>
          <p>{error}</p>
        </ErrorState>
      </div>
    );
  return <Loading label="Completo l'accesso" />;
}
