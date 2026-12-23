import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowRight, Bell, Check, Copy, Download, Images, LogOut, Monitor, Moon, Pencil, Smartphone, Sun, Users } from 'lucide-react';
import { useAuth, ROLE_LABELS } from '@/state/auth';
import { formatDiaryDate, useDiary } from '@/state/diary';
import { entryTitle } from '@/domain/diary';
import { PrivatePhoto } from '@/components/PrivatePhoto';
import { useUnread } from '@/state/notifications';
import { useCatalog } from '@/state/catalog';
import { useCollections, localCollections } from '@/state/collections';
import { shoppingStore } from '@/state/shopping';
import { pantryStore } from '@/state/pantry';
import { applyTheme, themeStore, type ThemePref } from '@/state/theme';
import { useStore } from '@/state/storage';
import { useToast } from '@/state/toast';
import { useInstall } from '@/lib/install';
import { SignInButton } from '@/components/Gate';
import { BackendError, type DiaryEntry, type FriendsOverview, type Proposal, type StorageInfo } from '@/lib/backend';
import { Confirm, Sheet } from '@/components/Sheet';
import { Avatar, PersonLine } from '@/components/Avatar';
import { ProfileForm } from '@/components/ProfileForm';
import { Mascot, pad3 } from '@/components/Brand';
import { usePageTitle } from '@/lib/usePageTitle';
import { appUrl } from '@/lib/env';
import { dayStamp, downloadJson } from '@/lib/download';
import { downloadMyPhotos } from '@/lib/photo-export';
import { counted, plural } from '@/domain/text';

const PROPOSAL_STATUS: Record<Proposal['status'], string> = {
  pending: 'inviata',
  reviewing: 'in valutazione',
  accepted: 'accolta',
  rejected: 'non accolta',
};

/** Chi ha un account propone; chi gestisce il ricettario decide dal pannello (lo impone il server). Non si propone a sé stessi. */
function Propose() {
  const { can, backend, role } = useAuth();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [mine, setMine] = useState<Proposal[] | null>(null);
  const [busy, setBusy] = useState(false);
  const allowed = can('propose') && role !== 'owner';
  useEffect(() => {
    if (allowed && backend) backend.listProposals().then(setMine, () => setMine([]));
  }, [allowed, backend]);
  if (!allowed || !backend) return null;
  const urlOk = !url.trim() || /^https:\/\/\S+$/.test(url.trim());
  const submit = async () => {
    setBusy(true);
    try {
      await backend.submitProposal({ title: title.trim(), sourceUrl: url.trim() || null, note: note.trim() || null });
      setTitle('');
      setUrl('');
      setNote('');
      setMine(await backend.listProposals());
      toast.show('Proposta inviata.');
    } catch {
      toast.show('Proposta non inviata: controlla connessione e link.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="band form" id="proponi" aria-labelledby="h-prop">
      <h2 id="h-prop" className="t-h3">
        Proponi una ricetta
      </h2>
      <p className="t-small t-muted">Ogni proposta viene valutata prima di entrare nel ricettario.</p>
      <div className="field">
        <label htmlFor="p-title">Nome della ricetta</label>
        <input id="p-title" className="input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="p-url">Link (facoltativo)</label>
        <input id="p-url" className="input" type="url" inputMode="url" placeholder="https://…" value={url} maxLength={500} aria-invalid={!urlOk} onChange={(e) => setUrl(e.target.value)} />
        {!urlOk && <p className="field__error t-small">Il link deve iniziare con https://</p>}
      </div>
      <div className="field">
        <label htmlFor="p-note">Note (facoltative)</label>
        <textarea id="p-note" className="input" rows={2} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      </div>
      <button type="button" className="btn btn--ink" disabled={busy || title.trim().length < 3 || !urlOk} onClick={() => void submit()}>
        Invia la proposta
      </button>
      {mine && mine.length > 0 && (
        <ul className="t-small t-muted proposals-mine">
          {mine.slice(0, 8).map((p) => (
            <li key={p.id}>
              {p.title} — {PROPOSAL_STATUS[p.status]}
              {p.ownerNote ? `: ${p.ownerNote}` : ''}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Profile() {
  usePageTitle('Profilo');
  const { hash } = useLocation();
  const { status, user, profile } = useAuth();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, status]);
  const signedIn = (status === 'user' || status === 'offline') && user !== null;
  return (
    <div className="page wrap profile">
      <h1 className="sr-only">Profilo</h1>
      {signedIn && profile ? <Identity /> : <GuestIntro />}
      {(signedIn || status !== 'offline') && <ServiceNotice />}
      <div className="profile-cols">
        <div className="profile-col">
          <Collections />
          <Propose />
        </div>
        <div className="profile-col">
          {status === 'user' && <FriendsPreview />}
          {status === 'user' && <PhotoSpace />}
          {!signedIn && <LocalData />}
          <Appearance />
        </div>
        <div className="profile-col">
          <Install />
          {signedIn && <PrivacyAndAccount />}
        </div>
      </div>
    </div>
  );
}

function GuestIntro() {
  const { status } = useAuth();
  return (
    <section className="profile-hero profile-hero--guest" aria-labelledby="h-account">
      <Mascot name="seppia" size={132} className="profile-hero__mascot" />
      <div className="profile-hero__text">
        
        <h2 id="h-account" className="profile-hero__name">
          {status === 'offline' ? 'Il server non risponde' : 'Accedi al tuo profilo'}
        </h2>
        {status === 'loading' && <p className="t-muted">Caricamento…</p>}
        {status === 'unconfigured' && <p className="t-muted">L'accesso non è ancora attivo. Ricette, estrazione e spesa funzionano anche senza account.</p>}
        {status === 'offline' && <p className="t-muted">Non è possibile verificare l'accesso. Le ricette restano consultabili.</p>}
        {status === 'guest' && (
          <>
            <p className="t-muted">L'account serve per il diario, gli amici e la sincronizzazione. Senza accesso, preferiti e spesa restano su questo dispositivo.</p>
            <SignInButton next="/profilo" className="btn btn--primary btn--lg" />
          </>
        )}
      </div>
    </section>
  );
}

const joinedLabel = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
};

/** Copia negli appunti con un riscontro breve; se il browser non lo permette, lo dice. */
export function CopyButton({ text, label, done = 'Copiato', className = 'btn btn--ghost' }: { text: string; label: string; done?: string; className?: string }) {
  const toast = useToast();
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        void (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('clipboard')))
          .then(() => {
            setOk(true);
            setTimeout(() => setOk(false), 1800);
          })
          .catch(() => toast.show('Copia non riuscita.', { tone: 'error' }));
      }}
    >
      {ok ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} <span aria-live="polite">{ok ? done : label}</span>
    </button>
  );
}

/** Chi sono in cucina: avatar, nome, username, e i miei numeri (solo cose mie). */
function Identity() {
  const { status, user, profile, role, updateProfile } = useAuth();
  const { sets } = useCollections();
  const { entries, status: diaryStatus } = useDiary({ fresh: true });
  const unread = useUnread();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  if (!profile || !user) return null;
  const joined = joinedLabel(profile.joinedAt);
  const ready = diaryStatus === 'ready';
  // Ricordi: i miei e quelli condivisi che ho accettato (gli inviti in attesa non ci sono). Foto: solo le mie.
  const stats: Array<[one: string, many: string, n: number | null, to: string]> = [
    ['Ricordo', 'Ricordi', ready ? entries.length : null, '/diario'],
    ['Foto', 'Foto', ready ? entries.reduce((n, e) => n + e.photos.filter((p) => p.mine).length, 0) : null, '/diario'],
    ['Preferita', 'Preferite', sets.favorite.size, '/ricette?raccolta=favorite'],
    ['Da provare', 'Da provare', sets.to_try.size, '/ricette?raccolta=to_try'],
    ['Cucinata', 'Cucinate', sets.cooked.size, '/ricette?raccolta=cooked'],
  ];
  return (
    <section className="profile-hero" aria-labelledby="h-account">
      <div className="profile-hero__id">
        <Avatar name={profile.avatar} size={112} className="profile-hero__avatar" />
        <div className="profile-hero__text">
          <h2 id="h-account" className="profile-hero__name">
            {profile.displayName || user.name || 'Senza nome'}
          </h2>
          {profile.username ? (
            <p className="profile-hero__handle">
              <span className="t-data">@{profile.username}</span>
              <CopyButton text={profile.username} label="Copia" className="link-btn profile-hero__copy" />
            </p>
          ) : (
            <p className="t-small">
              <Link to="/benvenuto?next=/profilo">Scegli il tuo username</Link>
            </p>
          )}
          <p className="t-small t-muted">
            {joined ? `Account creato a ${joined}` : 'Account personale'}
            {role ? ` · Ruolo: ${ROLE_LABELS[role]}` : ''}
          </p>
          <p className="t-small t-muted profile-hero__email">
            {user.email} <span className="t-faint">· visibile solo a te</span>
          </p>
          {status === 'offline' && <p className="t-small">Il server non risponde: i dati potrebbero non essere aggiornati.</p>}
          {__DEMO__ && (
            <p className="t-small t-muted">
              Persona di prova della demo. <Link to="/demo">Cambia persona o gestisci i dati</Link>
            </p>
          )}
          <div className="row-actions profile-hero__actions">
            {status === 'user' && profile.username && (
              <button type="button" className="btn btn--ink" onClick={() => setEditing(true)}>
                <Pencil size={16} aria-hidden="true" /> Modifica profilo
              </button>
            )}
            {status === 'user' && (
              <Link to="/notifiche" className="btn btn--ghost">
                <Bell size={16} aria-hidden="true" /> Notifiche{unread > 0 ? ` (${unread})` : ''}
              </Link>
            )}
            {role === 'owner' && (
              <Link to="/admin" className="btn btn--ghost">
                Pannello del ricettario
              </Link>
            )}
          </div>
        </div>
      </div>
      {status === 'user' && (
        <dl className="profile-stats" aria-label="I tuoi numeri">
          {stats.map(([one, many, n, to]) => (
            <div key={many} className="profile-stat">
              <dd className="profile-stat__n">{n ?? '–'}</dd>
              <dt className="profile-stat__l">
                <Link to={to}>{n === null ? many : plural(n, one, many)}</Link>
              </dt>
            </div>
          ))}
          <FriendCountStat />
        </dl>
      )}
      {ready && status === 'user' && (entries.length === 0 ? (
        <p className="profile-hero__nudge t-small">
          Il diario è vuoto. <Link to="/diario/nuova">Nuovo ricordo</Link>
        </p>
      ) : (
        <DiaryPreview entries={entries} />
      ))}
      {editing && profile.username && (
        <Sheet open onClose={() => setEditing(false)} title="Modifica profilo">
          <ProfileForm
            initial={{ displayName: profile.displayName, username: profile.username, avatar: profile.avatar }}
            submitLabel="Salva"
            onSubmit={async (draft) => {
              await updateProfile(draft);
              setEditing(false);
              toast.show('Profilo aggiornato.');
            }}
            secondary={
              <button type="button" className="btn btn--ghost btn--lg" onClick={() => setEditing(false)}>
                Annulla
              </button>
            }
          />
          <p className="t-small t-muted">Cambiando username, i vecchi link al tuo profilo smettono di funzionare. Le amicizie restano.</p>
        </Sheet>
      )}
    </section>
  );
}

/** Gli ultimi ricordi, miei e condivisi con me: gli stessi che apre il Diario, nello stesso ordine. */
function DiaryPreview({ entries }: { entries: DiaryEntry[] }) {
  const { byId } = useCatalog();
  return (
    <section className="profile-hero__nudge profile-diary" aria-labelledby="h-last">
      <div className="profile-diary__head">
        <h3 id="h-last" className="t-small">
          Ultimi ricordi
        </h3>
        <Link to="/diario" className="t-small">
          Apri il diario
        </Link>
      </div>
      <ul className="profile-diary__list" role="list">
        {entries.slice(0, 3).map((e) => (
          <li key={e.id}>
            <Link to={`/diario/${e.id}`} className="profile-diary__item">
              {e.photos[0] ? <PrivatePhoto photo={e.photos[0]} alt="" className="profile-diary__photo" sizes="56px" /> : <span className="profile-diary__photo profile-diary__photo--none t-data">#{pad3(e.number)}</span>}
              <span className="profile-diary__text">
                <span className="profile-diary__title">{entryTitle(e, byId)}</span>
                <span className="t-small t-muted">{e.mine ? formatDiaryDate(e) : e.owner ? `Condiviso da ${e.owner.displayName}` : 'Condiviso con te'}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Gli amici si leggono una volta per pagina: il numero in alto e l'anteprima in basso usano la stessa risposta. */
let friendsOnce: { backend: unknown; promise: Promise<FriendsOverview> } | null = null;
function useFriendsOverview(): FriendsOverview | null {
  const { backend, status, user } = useAuth();
  const [data, setData] = useState<FriendsOverview | null>(null);
  useEffect(() => {
    if (!backend || status !== 'user') return;
    let alive = true;
    if (!friendsOnce || friendsOnce.backend !== backend) {
      const promise = backend.friends();
      friendsOnce = { backend, promise };
      // La risposta vale per questa apertura della pagina: alla prossima si richiede.
      const forget = () => {
        if (friendsOnce?.promise === promise) friendsOnce = null;
      };
      promise.then(() => setTimeout(forget, 2000), forget);
    }
    friendsOnce.promise.then((f) => alive && setData(f)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [backend, status, user?.id]);
  return data;
}

function FriendCountStat() {
  const f = useFriendsOverview();
  return (
    <div className="profile-stat">
      <dd className="profile-stat__n">{f ? f.friends.length : '–'}</dd>
      <dt className="profile-stat__l">
        <Link to="/amici">{f ? plural(f.friends.length, 'Amico', 'Amici') : 'Amici'}</Link>
      </dt>
    </div>
  );
}

function FriendsPreview() {
  const f = useFriendsOverview();
  const { profile } = useAuth();
  return (
    <section className="band" aria-labelledby="h-friends">
      <h2 id="h-friends" className="t-h3">
        <Users size={18} aria-hidden="true" /> Amici
      </h2>
      {f === null ? (
        <p className="t-small t-muted">Caricamento…</p>
      ) : (
        <>
          {f.received.length > 0 && (
            <p className="callout t-small">
              <Link to="/amici">{f.received.length === 1 ? `${f.received[0]!.displayName} ti ha chiesto l'amicizia` : `${f.received.length} richieste di amicizia da vedere`}</Link>
            </p>
          )}
          {f.friends.length === 0 ? (
            <p className="t-small t-muted">Nessun amico.</p>
          ) : (
            <ul className="people-list people-list--compact" role="list">
              {f.friends.slice(0, 4).map((p) => (
                <li key={p.username}>
                  <PersonLine person={p} size={36} />
                </li>
              ))}
            </ul>
          )}
          {f.friends.length > 4 && <p className="t-small t-muted">e {f.friends.length - 4 === 1 ? 'un’altra persona' : `altre ${f.friends.length - 4} persone`}</p>}
        </>
      )}
      <div className="row-actions">
        <Link to="/amici" className="btn btn--ink">
          {f && f.friends.length > 0 ? 'Tutti gli amici' : 'Aggiungi amico'} <ArrowRight size={16} aria-hidden="true" />
        </Link>
        {profile?.username && <CopyButton text={appUrl(`/amici?u=${profile.username}`)} label="Copia il mio link" done="Link copiato" />}
      </div>
    </section>
  );
}

const mb = (n: number) => `${(n / 1_000_000).toLocaleString('it-IT', { maximumFractionDigits: n < 10_000_000 ? 1 : 0 })} MB`;

/** Lo spazio delle mie foto: quanto uso e quanto posso usare. Solo dove il server lo dice. */
function PhotoSpace() {
  const { backend } = useAuth();
  const [info, setInfo] = useState<StorageInfo | null>(null);
  useEffect(() => {
    let alive = true;
    backend
      ?.storage?.()
      .then((s) => alive && setInfo(s))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [backend]);
  const mine = info?.mine;
  if (!backend?.storage || !mine) return null;
  const pct = mine.limitBytes > 0 ? Math.min(100, Math.round((mine.usedBytes / mine.limitBytes) * 100)) : 0;
  return (
    <section className="band" aria-labelledby="h-space">
      <h2 id="h-space" className="t-h3">
        <Images size={18} aria-hidden="true" /> Le tue foto
      </h2>
      <p className="t-small">
        {mine.count === 0 ? 'Nessuna foto caricata.' : `${mine.count} foto, ${mb(mine.usedBytes)} su ${mb(mine.limitBytes)}.`}
      </p>
      <div className="meter" role="img" aria-label={`Spazio usato: ${pct}%`}>
        <span className={`meter__fill ${pct >= 85 ? 'is-high' : ''}`} style={{ width: `${Math.max(pct, mine.count ? 2 : 0)}%` }} />
      </div>
      <p className="t-small t-muted">Per liberare spazio, elimina le foto che non ti servono.</p>
    </section>
  );
}

/** I miei dati: scaricarli, uscire, eliminare tutto. */
function PrivacyAndAccount() {
  const { status, backend, signOut, signOutEverywhere, deleteAccount } = useAuth();
  const { entries } = useDiary();
  const toast = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const online = status === 'user';
  const photos = entries.reduce((n, e) => n + e.photos.length, 0);

  const exportData = async () => {
    if (!backend) return;
    setBusy('dati');
    try {
      downloadJson(`pastata-i-miei-dati-${dayStamp()}.json`, await backend.exportMyData());
      toast.show('Dati scaricati.');
    } catch {
      toast.show('Esportazione non riuscita: controlla la connessione.', { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };
  const exportPhotos = async () => {
    if (!backend) return;
    setBusy('Preparo…');
    try {
      const n = await downloadMyPhotos(backend, setBusy);
      toast.show(n ? `${plural(n, 'Scaricata', 'Scaricate')} ${n} foto. Conserva l’archivio in un posto privato.` : 'Nessuna foto da scaricare.');
    } catch {
      toast.show('Download interrotto: controlla la connessione e riprova.', { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="band" id="privacy" aria-labelledby="h-privacy">
      <h2 id="h-privacy" className="t-h3">
        Privacy e account
      </h2>
      <p className="t-small t-muted">
        Diario e foto sono visibili solo a te e a chi inviti nei singoli ricordi. <Link to="/privacy">Informativa</Link>
      </p>
      {online && (
        <div className="profile-actions">
          <button type="button" className="btn btn--ghost" disabled={busy !== null} onClick={() => void exportData()}>
            <Download size={18} aria-hidden="true" /> Scarica i miei dati
          </button>
          {photos > 0 && (
            <button type="button" className="btn btn--ghost" disabled={busy !== null} onClick={() => void exportPhotos()}>
              <Images size={18} aria-hidden="true" /> {busy && busy !== 'dati' ? busy : 'Scarica le foto'}
            </button>
          )}
        </div>
      )}
      <div className="profile-actions">
        <button type="button" className="btn btn--ink" onClick={() => void signOut().then(() => toast.show('Uscita effettuata. I tuoi dati sono stati rimossi da questo dispositivo.'), () => toast.show('Uscita non riuscita: controlla la connessione.', { tone: 'error' }))}>
          <LogOut size={18} aria-hidden="true" /> Esci
        </button>
      </div>
      <div className="row-actions">
        {online && backend?.signOutEverywhere && (
          <button
            type="button"
            className="link-btn"
            onClick={() =>
              void signOutEverywhere().then(
                () => toast.show('Uscita effettuata da tutti i dispositivi.'),
                () => toast.show('Non riuscito: controlla la connessione.', { tone: 'error' }),
              )
            }
          >
            Esci da tutti i dispositivi
          </button>
        )}
        {online && backend?.deleteAccount && (
          <button type="button" className="link-btn link-btn--danger" onClick={() => setConfirmDelete(true)}>
            Elimina il mio account
          </button>
        )}
      </div>
      <Confirm
        open={confirmDelete}
        title="Eliminare il tuo account?"
        body={
          <>
            <p>
              Spariscono per sempre <strong>il tuo diario, le tue foto, le tue amicizie</strong>, le raccolte e la lista della spesa. Non si può annullare.
            </p>
            <p>I ricordi che hai scritto tu e condiviso con altri spariscono anche dal loro diario. Dai ricordi degli altri escono le foto e i voti che avevi aggiunto tu.</p>
            <p className="t-small t-muted">Se vuoi tenerne una copia, prima scarica i tuoi dati e le foto.</p>
          </>
        }
        confirmLabel="Elimina account"
        danger
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          void deleteAccount().then(
            () => toast.show('Account eliminato.'),
            (e: unknown) => toast.show(e instanceof BackendError && e.message && e.code !== 'unavailable' ? e.message : 'Non riuscito: controlla la connessione.', { tone: 'error' }),
          );
        }}
      />
    </section>
  );
}

function Collections() {
  const { sets, synced, localPending, migrateLocal } = useCollections();
  const { byId } = useCatalog();
  const lists: Array<[keyof typeof sets, string]> = [
    ['favorite', 'Preferite'],
    ['to_try', 'Da provare'],
    ['cooked', 'Già cucinate'],
  ];
  return (
    <section className="band" aria-labelledby="h-col">
      <h2 id="h-col" className="t-h3">
        Raccolte
      </h2>
      <p className="t-small t-muted">{synced ? 'Sincronizzate con il tuo account.' : 'Salvate solo su questo dispositivo.'}</p>
      <div className="collections">
        {lists.map(([k, l]) => (
          <div key={k}>
            <h3 className="t-small t-data">
              {l} · {sets[k].size}
            </h3>
            {sets[k].size === 0 ? (
              <p className="t-small t-faint">Vuota.</p>
            ) : (
              <ul className="plain-list t-small">
                {[...sets[k]].map((id) => {
                  const r = byId.get(id);
                  return r ? (
                    <li key={id}>
                      <Link to={`/ricette/${r.slug}`}>{r.title}</Link>
                    </li>
                  ) : null;
                })}
              </ul>
            )}
          </div>
        ))}
      </div>
      <p className="t-small">
        <Link to="/ricette?raccolta=favorite">Mostra solo le preferite</Link>
      </p>
      {localPending > 0 && (
        <div className="callout">
          <p className="t-small">Su questo dispositivo {plural(localPending, 'c’è', 'ci sono')} {counted(localPending, 'ricetta salvata', 'ricette salvate')} prima dell'accesso.</p>
          <button type="button" className="btn btn--ink" onClick={() => void migrateLocal()}>
            Aggiungi al mio account
          </button>
        </div>
      )}
    </section>
  );
}

function Appearance() {
  const pref = useStore(themeStore);
  const opts: Array<[ThemePref, string, React.ReactNode]> = [
    ['system', 'Automatico', <Monitor key="m" size={16} aria-hidden="true" />],
    ['light', 'Chiaro', <Sun key="s" size={16} aria-hidden="true" />],
    ['dark', 'Scuro', <Moon key="d" size={16} aria-hidden="true" />],
  ];
  return (
    <section className="band" aria-labelledby="h-theme">
      <h2 id="h-theme" className="t-h3">
        Aspetto
      </h2>
      <div className="seg-row" role="radiogroup" aria-labelledby="h-theme">
        {opts.map(([k, l, icon]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={pref === k}
            className={`seg ${pref === k ? 'is-on' : ''}`}
            onClick={() => {
              themeStore.set(k);
              applyTheme(k);
            }}
          >
            {icon} {l}
          </button>
        ))}
      </div>
    </section>
  );
}

function Install() {
  const { state, install, ios } = useInstall();
  return (
    <section className="band" aria-labelledby="h-install">
      <h2 id="h-install" className="t-h3">
        <Smartphone size={18} aria-hidden="true" /> Installa l'app
      </h2>
      {state === 'installed' ? (
        <p className="t-muted">L'app è già installata.</p>
      ) : state === 'available' ? (
        <button type="button" className="btn btn--ink" onClick={() => void install()}>
          Installa PASTATA?!
        </button>
      ) : ios ? (
        <ol className="steps-plain t-small">
          <li>Apri questa pagina in Safari.</li>
          <li>Tocca il pulsante Condividi (il quadrato con la freccia).</li>
          <li>Scegli “Aggiungi alla schermata Home”.</li>
        </ol>
      ) : (
        <ol className="steps-plain t-small">
          <li>Apri il menu del browser (i tre puntini).</li>
          <li>Scegli “Installa app” o “Aggiungi a schermata Home”.</li>
          <li>Conferma.</li>
        </ol>
      )}
      <p className="t-small t-faint">Le ricette restano consultabili anche offline. Diario, foto e amici richiedono la connessione.</p>
    </section>
  );
}

/** Si vede solo quando il server non risponde davvero: con tutto a posto non c'è niente da dire. */
function ServiceNotice() {
  const { sync } = useCatalog();
  const { status } = useAuth();
  // Per chi non è entrato lo dice già l'intestazione della pagina.
  if (status === 'unconfigured' || status === 'loading' || (sync !== 'unavailable' && status !== 'offline')) return null;
  return (
    <div className="callout profile-notice" role="status">
      <p className="t-small">Il server non risponde. Le ricette restano consultabili; diario, foto e amici tornano disponibili appena il collegamento riprende.</p>
    </div>
  );
}

function LocalData() {
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const exportLocal = () => {
    downloadJson('pastata-dati-dispositivo.json', { format: 'pastata-locale', exportedAt: new Date().toISOString(), collections: localCollections.get(), shopping: shoppingStore.get(), pantry: pantryStore.get() });
  };
  return (
    <section className="band" aria-labelledby="h-local">
      <h2 id="h-local" className="t-h3">
        Dati su questo dispositivo
      </h2>
      <p className="t-small t-muted">Raccolte, lista della spesa e dispensa sono salvate solo su questo dispositivo. <Link to="/privacy">Privacy</Link></p>
      <div className="row-actions">
        <button type="button" className="btn btn--ghost" onClick={exportLocal}>
          <Download size={18} aria-hidden="true" /> Esporta
        </button>
        <button type="button" className="link-btn link-btn--danger" onClick={() => setConfirm(true)}>
          Cancella i dati da questo dispositivo
        </button>
      </div>
      <Confirm
        open={confirm}
        title="Cancellare i dati da questo dispositivo?"
        body={<p>Raccolte, lista della spesa e dispensa verranno rimosse da questo dispositivo.</p>}
        confirmLabel="Cancella"
        danger
        onClose={() => setConfirm(false)}
        onConfirm={() => {
          localCollections.clear();
          shoppingStore.clear();
          pantryStore.clear();
          setConfirm(false);
          toast.show('Dati cancellati da questo dispositivo.');
        }}
      />
    </section>
  );
}
