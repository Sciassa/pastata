import { Link, isRouteErrorResponse, useRouteError } from 'react-router';
import { ErrorState } from '@/components/States';

export function RouteError() {
  const err = useRouteError();
  const chunk = err instanceof Error && /dynamically imported module|Importing a module script failed|Loading chunk/i.test(err.message);
  return (
    <main className="page page--narrow" id="main">
      <ErrorState
        title={chunk ? 'Questa pagina non è ancora salvata sul dispositivo' : 'Qualcosa si è rotto in questa pagina'}
        action={
          <div className="row-actions">
            <button type="button" className="btn btn--ink" onClick={() => window.location.reload()}>
              Ricarica
            </button>
            <Link className="btn btn--ghost" to="/">
              Torna all'inizio
            </Link>
          </div>
        }
      >
        <p>
          {chunk
            ? 'Serve una connessione per scaricarla la prima volta. Se sei online, ricarica: probabilmente è uscita una nuova versione.'
            : isRouteErrorResponse(err)
              ? `Errore ${err.status}.`
              : 'Ricarica la pagina. Se il problema resta, i tuoi dati sono comunque al sicuro.'}
        </p>
      </ErrorState>
    </main>
  );
}
