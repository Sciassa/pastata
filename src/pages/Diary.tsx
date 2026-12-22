import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Check, Plus, Users, X } from 'lucide-react';
import { useAuth } from '@/state/auth';
import { useCatalog } from '@/state/catalog';
import { useDiary, formatDiaryDate, averageScore } from '@/state/diary';
import { refreshUnread } from '@/state/notifications';
import { useToast } from '@/state/toast';
import { SignedInOnly } from '@/components/Gate';
import { Avatar, AvatarStack } from '@/components/Avatar';
import { PrivatePhoto } from '@/components/PrivatePhoto';
import { BigNumber, pad3 } from '@/components/Brand';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';
import type { DiaryEntry, MemoryInvite } from '@/lib/backend';

export function entryTitle(e: Pick<DiaryEntry, 'customTitle' | 'recipeId'>, byId: Map<string, { title: string }>): string {
  return e.customTitle ?? (e.recipeId ? byId.get(e.recipeId)?.title : undefined) ?? 'Senza ricetta';
}

export default function Diary() {
  usePageTitle('Diario', { noindex: true });
  return (
    <div className="page wrap wrap--album diary">
      <header className="page-head page-head--row">
        <div>
          <h1 className="t-h1">Diario</h1>
          <p className="t-muted">Visibile solo a te e a chi inviti.</p>
        </div>
      </header>
      <SignedInOnly>
        <DiaryList />
      </SignedInOnly>
    </div>
  );
}

/** Inviti a ricordi di altri: in evidenza, sopra l'album. Prima di accettare si vede solo di che cosa si tratta. */
function Invites({ onAccepted }: { onAccepted: () => void }) {
  const { backend } = useAuth();
  const { byId } = useCatalog();
  const toast = useToast();
  const [invites, setInvites] = useState<MemoryInvite[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const { hash } = useLocation();
  useEffect(() => {
    let alive = true;
    backend
      ?.listMemoryInvites()
      .then((l) => alive && setInvites(l))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [backend]);
  useEffect(() => {
    if (hash === '#inviti' && invites.length) document.getElementById('inviti')?.scrollIntoView({ block: 'start' });
  }, [hash, invites.length]);
  if (!invites.length || !backend) return null;

  const answer = async (inv: MemoryInvite, accept: boolean) => {
    setBusy(inv.entryId);
    try {
      await backend.answerMemoryInvite(inv.entryId, accept);
      setInvites((l) => l.filter((x) => x.entryId !== inv.entryId));
      toast.show(accept ? 'Ricordo aggiunto al diario.' : 'Invito rifiutato.');
      if (accept) onAccepted();
      void refreshUnread();
    } catch (e) {
      toast.show(e instanceof Error && e.message ? e.message : 'Non riuscito: controlla la connessione.', { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section id="inviti" className="invites" aria-labelledby="h-invites">
      <h2 id="h-invites" className="kicker kicker--red">
        {invites.length === 1 ? '1 invito' : `${invites.length} inviti`}
      </h2>
      <ul className="invites__list" role="list">
        {invites.map((inv) => (
          <li key={inv.entryId} className="invite">
            <Avatar name={inv.from.avatar} size={52} />
            <div className="invite__text">
              <p className="invite__who">
                <strong>{inv.from.displayName}</strong> <span className="t-muted">@{inv.from.username}</span>
              </p>
              <p className="invite__what">
                ti ha invitato al ricordo <span className="invite__title">«{entryTitle(inv, byId)}»</span>
              </p>
              <p className="t-small t-muted">
                Pastata #{pad3(inv.number)} del suo diario · {formatDiaryDate(inv)}
              </p>
            </div>
            <div className="invite__actions">
              <button type="button" className="btn btn--primary" disabled={busy === inv.entryId} onClick={() => void answer(inv, true)}>
                <Check size={18} aria-hidden="true" /> Accetta
              </button>
              <button type="button" className="btn btn--ghost" disabled={busy === inv.entryId} onClick={() => void answer(inv, false)}>
                <X size={18} aria-hidden="true" /> Rifiuta
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p className="t-small t-muted">Accettando, il ricordo compare nel tuo diario e puoi aggiungere foto e voto.</p>
    </section>
  );
}

function DiaryList() {
  const { status, entries, error, reload } = useDiary();
  const { byId } = useCatalog();
  const onAccepted = useCallback(() => void reload(), [reload]);
  if (status === 'loading' || status === 'idle') return <Loading label="Caricamento" />;
  if (status === 'error')
    return (
      <ErrorState title="Il diario non si è caricato" action={<button type="button" className="btn btn--ink" onClick={() => void reload()}>Riprova</button>}>
        <p>{error}</p>
      </ErrorState>
    );
  const mine = entries.filter((e) => e.mine).length;
  return (
    <>
      <Invites onAccepted={onAccepted} />
      {entries.length > 0 && (
        <div className="row-actions diary__actions">
          <Link to="/diario/nuova" className="btn btn--primary">
            <Plus size={18} aria-hidden="true" /> Nuovo ricordo
          </Link>
          <Link to="/hall-of-fame" className="btn btn--ghost">
            Hall of Fame
          </Link>
          <Link to="/amici" className="btn btn--ghost">
            <Users size={18} aria-hidden="true" /> Amici
          </Link>
          <p className="diary__count t-small t-muted">
            {mine === 1 ? '1 ricordo' : `${mine} ricordi`}
            {entries.length > mine ? ` · ${entries.length - mine} ${entries.length - mine === 1 ? 'condiviso' : 'condivisi'} con te` : ''}
          </p>
        </div>
      )}
      {entries.length === 0 ? (
        <EmptyState
          title="Nessun ricordo"
          pose="diario"
          action={
            <div className="row-actions">
              <Link to="/diario/nuova" className="btn btn--primary">
                <Plus size={18} aria-hidden="true" /> Nuovo ricordo
              </Link>
              <Link to="/amici" className="btn btn--ghost">
                <Users size={18} aria-hidden="true" /> Amici
              </Link>
            </div>
          }
        />
      ) : (
        <ul className="archive album" role="list">
          {entries.map((e) => (
            <AlbumCard key={e.id} e={e} title={entryTitle(e, byId)} />
          ))}
        </ul>
      )}
    </>
  );
}

function AlbumCard({ e, title }: { e: DiaryEntry; title: string }) {
  const avg = averageScore(e);
  const shared = e.people.filter((p) => p.status === 'accepted');
  return (
    <li className={`archive__item album__item ${e.mine ? '' : 'album__item--shared'}`}>
      <Link to={`/diario/${e.id}`} className="archive__link">
        <span className="archive__media">
          {e.photos[0] ? (
            <PrivatePhoto photo={e.photos[0]} alt="" sizes="(min-width: 1100px) 25vw, (min-width: 600px) 33vw, 100vw" />
          ) : (
            <span className="archive__nophoto">
              <BigNumber text={pad3(e.number)} size="md" />
            </span>
          )}
          {e.photos.length > 1 && <span className="album__count t-data">{e.photos.length} foto</span>}
        </span>
        <span className="archive__body">
          <span className="archive__number t-data">
            Pastata #{pad3(e.number)}
            {!e.mine && e.owner ? <span className="album__owner"> di @{e.owner.username}</span> : null}
          </span>
          <span className="archive__title">{title}</span>
          <span className="t-small t-muted">
            {formatDiaryDate(e)}
            {avg !== null ? ` · media ${avg.toLocaleString('it-IT', { maximumFractionDigits: 1 })}/10` : ''}
          </span>
          {(shared.length > 0 || !e.mine) && (
            <span className="album__people">
              <AvatarStack people={e.mine ? shared : [...(e.owner ? [e.owner] : []), ...shared]} size={26} />
              <span className="t-small t-muted">{e.mine ? (shared.length === 1 ? `con ${shared[0]!.displayName}` : `con ${shared.length} persone`) : 'condiviso con te'}</span>
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
