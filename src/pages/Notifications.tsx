import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { CheckCheck, ChevronRight } from 'lucide-react';
import { useAuth } from '@/state/auth';
import { setUnread } from '@/state/notifications';
import { useToast } from '@/state/toast';
import { SignedInOnly } from '@/components/Gate';
import { Avatar } from '@/components/Avatar';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';
import type { AppNotification, NotificationKind } from '@/lib/backend';

/** Che cosa dice ogni notifica e dove porta. Se la persona non c'è più, il testo resta vero senza il nome. */
const TEXT: Record<NotificationKind, (name: string | null) => string> = {
  friend_request: (n) => (n ? `${n} ti ha chiesto l'amicizia` : 'Hai ricevuto una richiesta di amicizia'),
  friend_accepted: (n) => (n ? `${n} ha accettato la tua amicizia` : 'Una richiesta di amicizia è stata accettata'),
  memory_invite: (n) => (n ? `${n} ti ha invitato a un ricordo` : 'Hai ricevuto un invito a un ricordo'),
  memory_accepted: (n) => (n ? `${n} ha accettato il tuo invito a un ricordo` : 'Un invito a un ricordo è stato accettato'),
  memory_photo: (n) => (n ? `${n} ha aggiunto una foto a un ricordo` : 'C’è una foto nuova in un ricordo'),
};
export function notificationTarget(n: Pick<AppNotification, 'kind' | 'entryId'>): string {
  if (n.kind === 'friend_request' || n.kind === 'friend_accepted') return '/amici';
  if (n.kind === 'memory_invite') return '/diario#inviti';
  return n.entryId ? `/diario/${n.entryId}` : '/diario';
}

const when = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const mins = Math.round((Date.now() - d.getTime()) / 60_000);
  if (mins < 1) return 'adesso';
  if (mins < 60) return `${mins} min fa`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h fa`;
  if (mins < 60 * 24 * 7) return `${Math.round(mins / 60 / 24)} g fa`;
  return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
};

export default function NotificationsPage() {
  usePageTitle('Notifiche', { noindex: true });
  return (
    <div className="page wrap notifications">
      <SignedInOnly what="le notifiche">
        <List />
      </SignedInOnly>
    </div>
  );
}

function List() {
  const { backend } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    if (!backend) return;
    try {
      const list = await backend.listNotifications();
      setItems(list);
      // L'elenco dice già quante sono da leggere: il segno sull'icona si aggiorna senza un'altra richiesta.
      setUnread(list.filter((n) => !n.read).length);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [backend]);
  useEffect(() => {
    void load();
  }, [load]);

  const unread = items?.filter((n) => !n.read) ?? [];
  const markAll = async () => {
    if (!backend || !items) return;
    try {
      await backend.markNotificationsRead();
      setItems(items.map((n) => ({ ...n, read: true })));
      setUnread(0);
    } catch {
      toast.show('Non riuscito: controlla la connessione.', { tone: 'error' });
    }
  };
  /** Aprire una notifica la segna come letta; se la richiesta non parte, pazienza: resta da leggere. */
  const open = (n: AppNotification) => {
    if (n.read || !backend || !items) return;
    setUnread(unread.length - 1);
    void backend.markNotificationsRead([n.id]).catch(() => undefined);
  };

  return (
    <>
      <header className="page-head page-head--row notifications__head">
        <div>
          <p className="kicker kicker--red">Notifiche</p>
          <h1 className="t-h1">Che cosa è successo</h1>
        </div>
        {unread.length > 0 && (
          <button type="button" className="btn btn--ghost" onClick={() => void markAll()}>
            <CheckCheck size={18} aria-hidden="true" /> Segna tutte come lette
          </button>
        )}
      </header>
      {failed && !items ? (
        <ErrorState title="Le notifiche non si sono caricate" action={<button type="button" className="btn btn--ink" onClick={() => void load()}>Riprova</button>} />
      ) : !items ? (
        <Loading label="Guardo se c'è posta" />
      ) : items.length === 0 ? (
        <EmptyState title="Tutto tace in cucina" pose="seppia" action={<Link to="/amici" className="btn btn--ink">Vai agli amici</Link>}>
          <p>Qui arrivano le richieste di amicizia, gli inviti ai ricordi e le foto nuove nelle pastate condivise. Niente email, niente notifiche sul telefono: le trovi quando apri PASTATA?!.</p>
        </EmptyState>
      ) : (
        <div className="notifications__grid">
        <ul className="notif-list" role="list">
          {items.map((n) => (
            <li key={n.id}>
              <Link to={notificationTarget(n)} className={`notif ${n.read ? '' : 'is-unread'}`} onClick={() => open(n)}>
                <Avatar name={n.from?.avatar} size={44} />
                <span className="notif__text">
                  <span className="notif__what">
                    {TEXT[n.kind](n.from?.displayName ?? null)}
                    {!n.read && <span className="sr-only"> (da leggere)</span>}
                  </span>
                  <span className="notif__when t-small t-muted">
                    {n.from ? `@${n.from.username} · ` : ''}
                    {when(n.at)}
                  </span>
                </span>
                <ChevronRight size={18} aria-hidden="true" className="notif__go" />
              </Link>
            </li>
          ))}
        </ul>
        <aside className="notifications__aside">
          <p className="kicker">Come funzionano</p>
          <p className="t-small t-muted">Arrivano qui le richieste di amicizia, gli inviti ai ricordi e le foto nuove nelle pastate condivise. Niente email e niente avvisi sul telefono: le trovi quando apri PASTATA?!.</p>
          <div className="row-actions">
            <Link to="/amici" className="btn btn--ghost">
              Amici
            </Link>
            <Link to="/diario" className="btn btn--ghost">
              Diario
            </Link>
          </div>
        </aside>
        </div>
      )}
    </>
  );
}
