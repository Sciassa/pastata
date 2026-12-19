import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { useAuth } from '@/state/auth';
import { useToast } from '@/state/toast';
import { EmptyState, ErrorState, Loading } from './States';

/** Login reale con Google (gestito dal server dell'app). Nessun login simulato in produzione. */
export function SignInButton({ next, className = 'btn btn--ink' }: { next?: string; className?: string }) {
  const { signIn, backend } = useAuth();
  const toast = useToast();
  const loc = useLocation();
  // Demo: nessun login Google, nemmeno finto. Si sceglie una persona di prova, dichiarata come tale.
  if (__DEMO__ && backend?.kind === 'demo')
    return (
      <Link to={`/demo?next=${encodeURIComponent(next ?? loc.pathname + loc.search)}`} className={className}>
        Entra nella versione demo
      </Link>
    );
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        signIn(next ?? loc.pathname + loc.search).catch(() => toast.show('Accesso non avviato: controlla la connessione.', { tone: 'error' }))
      }
    >
      <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
        <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
        <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
        <path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z" />
        <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
      </svg>
      Accedi con Google
    </button>
  );
}

/**
 * Mostra i contenuti privati solo ai membri invitati. La protezione vera è sul server:
 * questo componente evita solo di mostrare schermate inutili.
 */
export function MembersOnly({ children, what = 'il diario' }: { children: ReactNode; what?: string }) {
  const { status, user, signOut, refreshRole } = useAuth();
  if (status === 'loading') return <Loading label="Controllo l'accesso" />;
  if (status === 'member') return <>{children}</>;
  if (status === 'unconfigured')
    return (
      <EmptyState title="Area privata non ancora attiva" pose="seppia" action={<Link to="/profilo#stato" className="btn btn--ghost">Dettagli</Link>}>
        <p>Il ricettario funziona già. Per {what} serve completare la configurazione dell'accesso: è un passaggio descritto nella guida di pubblicazione.</p>
      </EmptyState>
    );
  if (status === 'offline')
    return (
      <ErrorState
        title="Il server non risponde"
        action={
          <button type="button" className="btn btn--ink" onClick={() => void refreshRole()}>
            Riprova
          </button>
        }
      >
        <p>Sei offline, oppure il servizio ha raggiunto per oggi il suo limite gratuito. Le ricette restano consultabili.</p>
        <p>
          <Link to="/profilo#stato">Stato del servizio</Link>
        </p>
      </ErrorState>
    );
  if (status === 'outsider')
    return (
      <EmptyState
        title="Questo account non è invitato"
        pose="seppia"
        action={
          <button type="button" className="btn btn--ghost" onClick={() => void signOut()}>
            Esci
          </button>
        }
      >
        <p>
          Hai fatto l'accesso come <strong>{user?.email}</strong>, ma {what} è riservato alle persone invitate dal proprietario.
        </p>
      </EmptyState>
    );
  return (
    <EmptyState title={`Per ${what} serve l'accesso`} pose="seppia" action={<SignInButton />}>
      <p>Il ricettario è aperto a tutti; le pastate cucinate, le foto e i voti restano privati.</p>
    </EmptyState>
  );
}
