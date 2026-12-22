import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Ban, Check, Search, Share2, UserMinus, UserPlus, X } from 'lucide-react';
import { useAuth } from '@/state/auth';
import { useToast } from '@/state/toast';
import { useDiary } from '@/state/diary';
import { refreshUnread } from '@/state/notifications';
import { SignedInOnly } from '@/components/Gate';
import { Avatar, PersonLine } from '@/components/Avatar';
import { Confirm } from '@/components/Sheet';
import { ErrorState, Loading } from '@/components/States';
import { Mascot } from '@/components/Brand';
import { usePageTitle } from '@/lib/usePageTitle';
import { appUrl } from '@/lib/env';
import { normalizeUsername, usernameProblem, USERNAME_MAX } from '@/domain/social';
import { BackendError, type FriendsOverview, type Person, type PersonCard } from '@/lib/backend';
import { CopyButton } from './Profile';

export default function FriendsPage() {
  usePageTitle('Amici', { noindex: true });
  return (
    <div className="page wrap friends">
      <header className="page-head">
        <h1 className="t-h1">Amici</h1>
        <p className="t-muted friends__lead">Gli amici vedono solo i ricordi che condividi con loro.</p>
      </header>
      <SignedInOnly what="gli amici">
        <Friends />
      </SignedInOnly>
    </div>
  );
}

type Action = 'request' | 'cancel' | 'accept' | 'decline' | 'remove' | 'block' | 'unblock';

function Friends() {
  const { backend, profile } = useAuth();
  const { reload: reloadDiary } = useDiary();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [overview, setOverview] = useState<FriendsOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState(() => normalizeUsername(params.get('u') ?? ''));
  const [searching, setSearching] = useState(false);
  /** undefined: nessuna ricerca fatta; null: nessuno con quello username. */
  const [card, setCard] = useState<PersonCard | null | undefined>(undefined);
  const [searched, setSearched] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ person: Person; what: 'block' | 'remove' } | null>(null);

  const load = useCallback(async () => {
    if (!backend) return;
    try {
      setOverview(await backend.friends());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [backend]);
  useEffect(() => {
    void load();
  }, [load]);

  const search = useCallback(
    async (raw: string) => {
      const u = normalizeUsername(raw);
      if (!backend || !u) return;
      setSearched(u);
      // Uno username scritto male non può esistere: nessuna richiesta al server.
      if (usernameProblem(u) && u !== profile?.username) {
        setCard(null);
        return;
      }
      setSearching(true);
      try {
        setCard(await backend.findPerson(u));
      } catch (e) {
        setCard(undefined);
        toast.show(e instanceof BackendError && e.code === 'rate_limited' && e.message ? e.message : 'Ricerca non riuscita: controlla la connessione.', { tone: 'error' });
      } finally {
        setSearching(false);
      }
    },
    [backend, profile?.username, toast],
  );
  // Il link condivisibile /amici?u=<username> apre direttamente la scheda.
  const linked = params.get('u');
  useEffect(() => {
    if (linked) void search(linked);
  }, [linked, search]);

  const act = async (person: Person, what: Action) => {
    if (!backend) return;
    setBusy(person.username);
    try {
      const done: Record<Action, string> = {
        request: 'Richiesta inviata.',
        cancel: 'Richiesta annullata.',
        accept: `Tu e ${person.displayName} siete amici.`,
        decline: 'Richiesta rifiutata.',
        remove: 'Amicizia rimossa.',
        block: `${person.displayName}: persona bloccata.`,
        unblock: 'Persona sbloccata.',
      };
      let msg = done[what];
      if (what === 'request') {
        if ((await backend.requestFriend(person.username)) === 'friends') msg = `Tu e ${person.displayName} siete amici.`;
      } else if (what === 'cancel') await backend.cancelFriendRequest(person.username);
      else if (what === 'accept' || what === 'decline') await backend.answerFriend(person.username, what === 'accept');
      else if (what === 'remove') await backend.removeFriend(person.username);
      else if (what === 'block') await backend.blockPerson(person.username);
      else await backend.unblockPerson(person.username);
      toast.show(msg);
      // Bloccare toglie anche i ricordi condivisi tra noi: il diario si rilegge.
      if (what === 'block') void reloadDiary();
      await load();
      if (card && card.username === person.username) setCard(await backend.findPerson(person.username).catch(() => undefined));
      void refreshUnread();
    } catch (e) {
      toast.show(e instanceof BackendError && e.message && e.code !== 'unavailable' && e.code !== 'unknown' ? e.message : 'Non riuscito: controlla la connessione.', { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  if (failed && !overview) return <ErrorState title="Gli amici non si sono caricati" action={<button type="button" className="btn btn--ink" onClick={() => void load()}>Riprova</button>} />;
  if (!overview) return <Loading label="Caricamento" />;
  const myLink = profile?.username ? appUrl(`/amici?u=${profile.username}`) : null;
  const share = async () => {
    if (!myLink) return;
    try {
      await navigator.share({ title: 'PASTATA?!', text: `Aggiungimi su PASTATA?!: sono @${profile!.username}`, url: myLink });
    } catch {
      /* annullato */
    }
  };
  const empty = overview.friends.length + overview.received.length + overview.sent.length === 0;

  return (
    <>
      {overview.received.length > 0 && (
        <section className="friends__block friends__block--hot" aria-labelledby="h-received">
          <h2 id="h-received" className="kicker kicker--red">
            Richieste ricevute
          </h2>
          <ul className="people-list" role="list">
            {overview.received.map((p) => (
              <li key={p.username}>
                <PersonLine person={p}>
                  <button type="button" className="btn btn--primary" disabled={busy === p.username} onClick={() => void act(p, 'accept')}>
                    <Check size={16} aria-hidden="true" /> Accetta
                  </button>
                  <button type="button" className="btn btn--ghost" disabled={busy === p.username} onClick={() => void act(p, 'decline')}>
                    Rifiuta
                  </button>
                </PersonLine>
              </li>
            ))}
          </ul>
        </section>
      )}
    <div className="friends__grid">
      <div className="friends__main">
        <section className="friends__block" aria-labelledby="h-friends">
          <h2 id="h-friends" className="kicker">
            I tuoi amici{overview.friends.length ? ` · ${overview.friends.length}` : ''}
          </h2>
          {overview.friends.length === 0 ? (
            <div className="friends__empty">
              <Mascot name="scimmia" size={96} />
              <div>
                <p>
                  <strong>{empty ? 'Nessun amico.' : 'Nessun amico.'}</strong>
                </p>
                <p className="t-small t-muted">Cerca uno username o condividi il tuo link.</p>
              </div>
            </div>
          ) : (
            <ul className="people-list" role="list">
              {overview.friends.map((p) => (
                <li key={p.username}>
                  <PersonLine person={p}>
                    <button type="button" className="icon-btn" aria-label={`Rimuovi ${p.displayName} dagli amici`} disabled={busy === p.username} onClick={() => setConfirm({ person: p, what: 'remove' })}>
                      <UserMinus size={18} aria-hidden="true" />
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Blocca ${p.displayName}`} disabled={busy === p.username} onClick={() => setConfirm({ person: p, what: 'block' })}>
                      <Ban size={18} aria-hidden="true" />
                    </button>
                  </PersonLine>
                </li>
              ))}
            </ul>
          )}
        </section>

        {overview.sent.length > 0 && (
          <section className="friends__block" aria-labelledby="h-sent">
            <h2 id="h-sent" className="kicker">
              Richieste inviate
            </h2>
            <ul className="people-list" role="list">
              {overview.sent.map((p) => (
                <li key={p.username}>
                  <PersonLine person={p} note="in attesa">
                    <button type="button" className="btn btn--ghost" disabled={busy === p.username} onClick={() => void act(p, 'cancel')}>
                      Annulla
                    </button>
                  </PersonLine>
                </li>
              ))}
            </ul>
          </section>
        )}

        {overview.blocked.length > 0 && (
          <section className="friends__block" aria-labelledby="h-blocked">
            <h2 id="h-blocked" className="kicker">
              Persone bloccate
            </h2>
            <ul className="people-list" role="list">
              {overview.blocked.map((p) => (
                <li key={p.username}>
                  <PersonLine person={p}>
                    <button type="button" className="btn btn--ghost" disabled={busy === p.username} onClick={() => void act(p, 'unblock')}>
                      Sblocca
                    </button>
                  </PersonLine>
                </li>
              ))}
            </ul>
            <p className="t-small t-muted">Chi è bloccato non può trovarti, chiederti l'amicizia o invitarti. Non riceve avvisi.</p>
          </section>
        )}
      </div>

      <aside className="friends__side">
        {profile?.username && myLink && (
          <section className="my-handle" aria-labelledby="h-handle">
            <h2 id="h-handle" className="kicker">
              Il mio username
            </h2>
            <p className="my-handle__row">
              <Avatar name={profile.avatar} size={48} />
              <span className="my-handle__name t-data">@{profile.username}</span>
            </p>
            <div className="row-actions">
              <CopyButton text={profile.username} label="Copia username" />
              <CopyButton text={myLink} label="Copia link" done="Link copiato" />
              {typeof navigator !== 'undefined' && 'share' in navigator && (
                <button type="button" className="btn btn--ghost" onClick={() => void share()}>
                  <Share2 size={16} aria-hidden="true" /> Condividi
                </button>
              )}
            </div>
            <p className="t-small t-muted">Chi apre il link può inviarti una richiesta di amicizia.</p>
          </section>
        )}

        <section className="friend-search" aria-labelledby="h-search">
          <h2 id="h-search" className="kicker">
            Aggiungi amico
          </h2>
          <form
            className="friend-search__form"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              if (params.get('u')) setParams({}, { replace: true });
              void search(query);
            }}
          >
            <label htmlFor="friend-q" className="sr-only">
              Username esatto
            </label>
            <div className="handle-input">
              <span className="handle-input__at" aria-hidden="true">
                @
              </span>
              <input
                id="friend-q"
                className="input handle-input__field"
                value={query}
                maxLength={USERNAME_MAX + 1}
                placeholder="username esatto"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="search"
                onChange={(e) => setQuery(e.target.value.replace(/\s+/g, ''))}
              />
            </div>
            <button type="submit" className="btn btn--primary" disabled={searching || !normalizeUsername(query)}>
              <Search size={18} aria-hidden="true" /> Cerca
            </button>
          </form>
          <p className="t-small t-muted">La ricerca funziona solo con lo username esatto.</p>
          <div aria-live="polite">
            {searching && <p className="t-small t-muted">Ricerca in corso…</p>}
            {!searching && card === null && (
              <p className="friend-search__none">
                Nessun account con questo username.<span className="t-muted">: @{searched}</span>
              </p>
            )}
            {!searching && card && (
              <div className="person-card">
                <Avatar name={card.avatar} size={72} />
                <p className="person-card__name">{card.displayName}</p>
                <p className="person-card__handle t-data">@{card.username}</p>
                <CardActions card={card} busy={busy === card.username} act={act} ask={setConfirm} />
              </div>
            )}
          </div>
        </section>
      </aside>

      <Confirm
        open={confirm?.what === 'block'}
        title={`Bloccare ${confirm?.person.displayName ?? ''}?`}
        body={
          <>
            <p>Vengono rimossi l'amicizia, le richieste in sospeso e i ricordi condivisi tra voi, con le foto e i voti che vi eravate aggiunti a vicenda.</p>
            <p className="t-small t-muted">Non potrà più trovarti o invitarti e non riceverà avvisi. Sbloccando la persona, i ricordi condivisi non tornano.</p>
          </>
        }
        confirmLabel="Blocca"
        danger
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          const c = confirm;
          setConfirm(null);
          if (c) void act(c.person, 'block');
        }}
      />
      <Confirm
        open={confirm?.what === 'remove'}
        title={`Rimuovere ${confirm?.person.displayName ?? ''} dagli amici?`}
        body={
          <>
            <p>Non potrete più invitarvi a nuovi ricordi. Gli inviti in attesa vengono annullati.</p>
            <p className="t-small t-muted">I ricordi già condivisi restano visibili a entrambi finché non li modificate.</p>
          </>
        }
        confirmLabel="Rimuovi"
        danger
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          const c = confirm;
          setConfirm(null);
          if (c) void act(c.person, 'remove');
        }}
      />
    </div>
    </>
  );
}

function CardActions({ card, busy, act, ask }: { card: PersonCard; busy: boolean; act: (p: Person, what: Action) => Promise<void>; ask: (c: { person: Person; what: 'block' | 'remove' }) => void }) {
  const block = (
    <button type="button" className="link-btn link-btn--danger" disabled={busy} onClick={() => ask({ person: card, what: 'block' })}>
      <Ban size={14} aria-hidden="true" /> Blocca
    </button>
  );
  switch (card.relation) {
    case 'self':
      return (
        <p className="t-small t-muted">
          Questo è il tuo profilo. <Link to="/profilo">Vai al profilo</Link>
        </p>
      );
    case 'none':
      return (
        <div className="person-card__actions">
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void act(card, 'request')}>
            <UserPlus size={18} aria-hidden="true" /> Aggiungi amico
          </button>
          {block}
        </div>
      );
    case 'sent':
      return (
        <div className="person-card__actions">
          <p className="pill pill--quiet">Richiesta inviata</p>
          <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void act(card, 'cancel')}>
            <X size={16} aria-hidden="true" /> Annulla la richiesta
          </button>
          {block}
        </div>
      );
    case 'received':
      return (
        <div className="person-card__actions">
          <p className="t-small">Ti ha chiesto l'amicizia.</p>
          <div className="row-actions">
            <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void act(card, 'accept')}>
              <Check size={16} aria-hidden="true" /> Accetta
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void act(card, 'decline')}>
              Rifiuta
            </button>
          </div>
          {block}
        </div>
      );
    case 'friends':
      return (
        <div className="person-card__actions">
          <p className="pill">Siete amici</p>
          <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => ask({ person: card, what: 'remove' })}>
            <UserMinus size={16} aria-hidden="true" /> Rimuovi dagli amici
          </button>
          {block}
        </div>
      );
    case 'blocked':
      return (
        <div className="person-card__actions">
          <p className="pill pill--quiet">Persona bloccata</p>
          <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void act(card, 'unblock')}>
            Sblocca
          </button>
        </div>
      );
  }
}
