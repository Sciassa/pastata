import { Link } from 'react-router';
import { EmptyState } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';

export default function NotFound() {
  usePageTitle('Pagina non trovata');
  return (
    <div className="page page--narrow">
      <EmptyState title="Pagina non trovata" action={<Link className="btn btn--ink" to="/ricette">Vai alle ricette</Link>}>
        <p>Il link potrebbe essere errato o la ricetta archiviata.</p>
      </EmptyState>
    </div>
  );
}
