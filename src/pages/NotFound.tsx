import { Link } from 'react-router';
import { EmptyState } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';

export default function NotFound() {
  usePageTitle('Pagina non trovata');
  return (
    <div className="page page--narrow">
      <EmptyState title="Questa pagina non esiste" action={<Link className="btn btn--ink" to="/ricette">Vai alle ricette</Link>}>
        <p>Il link potrebbe essere vecchio, oppure la ricetta è stata archiviata.</p>
      </EmptyState>
    </div>
  );
}
