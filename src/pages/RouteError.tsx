import { Link, isRouteErrorResponse, useRouteError } from 'react-router';
import { ErrorState } from '@/components/States';

export function RouteError() {
  const err = useRouteError();
  const chunk = err instanceof Error && /dynamically imported module|Importing a module script failed|Loading chunk/i.test(err.message);
  return (
    <main className="page page--narrow" id="main">
      <ErrorState
        title={chunk ? 'Pagina non disponibile offline' : 'Si è verificato un errore'}
        action={
          <div className="row-actions">
            <button type="button" className="btn btn--ink" onClick={() => window.location.reload()}>
              Ricarica
            </button>
            <Link className="btn btn--ghost" to="/">
              Vai alla home
            </Link>
          </div>
        }
      >
        <p>
          {chunk
            ? 'Controlla la connessione e ricarica.'
            : isRouteErrorResponse(err)
              ? `Errore ${err.status}.`
              : 'Ricarica la pagina. I tuoi dati non sono stati modificati.'}
        </p>
      </ErrorState>
    </main>
  );
}
