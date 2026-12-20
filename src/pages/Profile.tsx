import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Download, LogOut, Monitor, Moon, Smartphone, Sun } from 'lucide-react';
import { useAuth, ROLE_LABELS } from '@/state/auth';
import { useCatalog } from '@/state/catalog';
import { useCollections, localCollections } from '@/state/collections';
import { shoppingStore } from '@/state/shopping';
import { applyTheme, themeStore, type ThemePref } from '@/state/theme';
import { useStore } from '@/state/storage';
import { useToast } from '@/state/toast';
import { useInstall } from '@/lib/install';
import { SignInButton } from '@/components/Gate';
import type { Proposal } from '@/lib/backend';
import { Confirm } from '@/components/Sheet';
import { usePageTitle } from '@/lib/usePageTitle';

const PROPOSAL_STATUS: Record<Proposal['status'], string> = {
  pending: 'inviata',
  reviewing: 'in valutazione',
  accepted: 'accolta',
  rejected: 'non accolta',
};

/** M07: i membri propongono, la proprietaria decide dal pannello (anche il database lo impone). */
function Propose() {
  const { can, backend } = useAuth();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [mine, setMine] = useState<Proposal[] | null>(null);
  const [busy, setBusy] = useState(false);
  const allowed = can('propose');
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
      toast.show('Proposta inviata alla proprietaria.');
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
      <p className="t-small t-muted">Hai visto una pasta da provare? Mandala alla proprietaria: decide lei se entra nel ricettario.</p>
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
        <label htmlFor="p-note">Perché (facoltativo)</label>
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
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  return (
    <div className="page wrap page--narrow profile">
      <header className="page-head">
        <h1 className="t-h1">Profilo</h1>
      </header>
      <Account />
      <Propose />
      <Collections />
      <Appearance />
      <Install />
      <Status />
      <LocalData />
      <section className="band" aria-labelledby="h-about">
        <h2 id="h-about" className="t-h3">
          Su questo ricettario
        </h2>
        <p className="t-small t-muted">
          Ogni ricetta rimanda alla sua fonte originale; testi riscritti, illustrazioni originali dei piatti (disegni, non foto). Le stelle sono valutazioni editoriali, non recensioni. Carattere: Archivo (SIL Open Font License). Mascotte e marchio originali.
        </p>
        <p className="t-small">
          <Link to="/regalo">Pagina del regalo</Link>
        </p>
      </section>
    </div>
  );
}

function Account() {
  const { status, user, role, signOut, backend } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user?.name ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <section className="band" aria-labelledby="h-account">
      <h2 id="h-account" className="t-h3">
        Account
      </h2>
      {status === 'loading' && <p className="t-muted">Controllo…</p>}
      {status === 'unconfigured' && <p className="t-muted">L'accesso non è ancora attivo su questa installazione: ricette, estrazione e spesa funzionano senza account.</p>}
      {status === 'guest' && (
        <>
          <p className="t-muted">Senza account puoi usare tutto il ricettario; preferiti e spesa restano su questo dispositivo. Con l'accesso (solo su invito) si aprono diario, foto e sincronizzazione.</p>
          <SignInButton next="/profilo" />
        </>
      )}
      {(status === 'member' || status === 'outsider' || status === 'offline') && user && (
        <>
          <p>
            <strong>{user.name ?? user.email}</strong>
            <br />
            <span className="t-small t-muted">{user.email}</span>
          </p>
          <p className="t-small">{role ? `Ruolo: ${ROLE_LABELS[role]}` : status === 'outsider' ? 'Account non invitato: nessun accesso alle aree private.' : 'Ruolo non verificato (server non raggiungibile).'}</p>
          {status === 'member' && (
            <form
              className="field-grid"
              onSubmit={(e) => {
                e.preventDefault();
                backend
                  ?.updateMyName(name.trim().slice(0, 60))
                  .then(() => toast.show('Nome aggiornato.'))
                  .catch(() => toast.show('Non salvato.', { tone: 'error' }));
              }}
            >
              <label htmlFor="p-name" className="sr-only">
                Nome visibile
              </label>
              <input id="p-name" className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Nome visibile agli altri" />
              <button type="submit" className="btn btn--ghost" disabled={!name.trim()}>
                Salva nome
              </button>
            </form>
          )}
          {__DEMO__ && (
            <p className="t-small t-muted">
              Persona di prova della demo. <Link to="/demo">Cambia persona o gestisci i dati</Link>
            </p>
          )}
          {role && role !== 'member' && (
            <p>
              <Link to="/admin" className="btn btn--ink">
                Pannello
              </Link>
            </p>
          )}
          <button type="button" className="btn btn--ghost" onClick={() => void signOut().then(() => toast.show('Sei uscito. I dati personali in cache sono stati cancellati.'))}>
            <LogOut size={18} aria-hidden="true" /> Esci
          </button>
          {backend?.deleteAccount && (
            <div className="row-actions">
              {backend.signOutEverywhere && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() =>
                    void backend.signOutEverywhere!()
                      .then(() => signOut().catch(() => undefined))
                      .then(() => toast.show('Sei uscito da tutti i dispositivi.'))
                      .catch(() => toast.show('Non riuscito: controlla la connessione.', { tone: 'error' }))
                  }
                >
                  Esci da tutti i dispositivi
                </button>
              )}
              <button type="button" className="link-btn link-btn--danger" onClick={() => setConfirmDelete(true)}>
                Elimina il mio account
              </button>
              <Link to="/privacy" className="link-btn">
                Privacy
              </Link>
            </div>
          )}
          <Confirm
            open={confirmDelete}
            title="Eliminare il tuo account?"
            body={
              <>
                <p>Cancello il tuo profilo, il ruolo, gli accessi e le tue raccolte. Non si può annullare.</p>
                <p className="t-small t-muted">Le pastate del diario sono ricordi condivisi: restano, senza più il collegamento al tuo account.</p>
              </>
            }
            confirmLabel="Elimina account"
            danger
            onClose={() => setConfirmDelete(false)}
            onConfirm={() => {
              setConfirmDelete(false);
              void backend
                ?.deleteAccount?.()
                .then(() => signOut().catch(() => undefined))
                .then(() => toast.show('Account eliminato.'))
                .catch((e: unknown) => toast.show(e instanceof Error && e.message ? e.message : 'Non riuscito: controlla la connessione.', { tone: 'error' }));
            }}
          />
        </>
      )}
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
        <Link to="/ricette?raccolta=favorite">Filtra il catalogo per preferite</Link>
      </p>
      {localPending > 0 && (
        <div className="callout">
          <p className="t-small">Su questo dispositivo ci sono {localPending} ricette salvate prima dell'accesso.</p>
          <button type="button" className="btn btn--ink" onClick={() => void migrateLocal()}>
            Portale nel mio account
          </button>
        </div>
      )}
    </section>
  );
}

function Appearance() {
  const pref = useStore(themeStore);
  const opts: Array<[ThemePref, string, React.ReactNode]> = [
    ['system', 'Come il telefono', <Monitor key="m" size={16} aria-hidden="true" />],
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
        <Smartphone size={18} aria-hidden="true" /> Sulla schermata Home
      </h2>
      {state === 'installed' ? (
        <p className="t-muted">Stai già usando l'app installata.</p>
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
          <li>Conferma: PASTATA?! si apre a schermo intero, come un'app.</li>
        </ol>
      )}
      <p className="t-small t-faint">Una volta aperto, il ricettario resta consultabile anche senza rete. Diario, foto e sincronizzazione richiedono la connessione.</p>
    </section>
  );
}

function Status() {
  const { sync, recipes } = useCatalog();
  const { status } = useAuth();
  return (
    <section className="band" id="stato" aria-labelledby="h-status">
      <h2 id="h-status" className="t-h3">
        Stato del servizio
      </h2>
      <dl className="status-list t-small">
        <div>
          <dt>Ricettario</dt>
          <dd>{recipes.length} ricette disponibili, anche offline</dd>
        </div>
        <div>
          <dt>Database</dt>
          <dd>
            {status === 'unconfigured'
              ? 'non configurato'
              : sync === 'synced'
                ? 'raggiungibile'
                : sync === 'syncing'
                  ? 'collegamento…'
                  : sync === 'unavailable'
                    ? 'non risponde'
                    : 'in attesa'}
          </dd>
        </div>
        <div>
          <dt>Accesso</dt>
          <dd>{status === 'member' ? 'attivo' : status === 'unconfigured' ? 'non configurato' : status === 'offline' ? 'non verificabile' : 'non effettuato'}</dd>
        </div>
      </dl>
      {sync === 'unavailable' && status !== 'unconfigured' && (
        <div className="callout">
          <p className="t-small">
            Il server non risponde: può essere la connessione, oppure il limite giornaliero del servizio gratuito, che si azzera da solo a mezzanotte (ora UTC). Non c'è niente da riattivare a mano: le ricette restano consultabili e i dati sono al loro posto.
          </p>
        </div>
      )}
    </section>
  );
}

function LocalData() {
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const exportLocal = () => {
    const data = { format: 'pastata-locale', exportedAt: new Date().toISOString(), collections: localCollections.get(), shopping: shoppingStore.get() };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'pastata-dati-dispositivo.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return (
    <section className="band" aria-labelledby="h-local">
      <h2 id="h-local" className="t-h3">
        Dati su questo dispositivo
      </h2>
      <p className="t-small t-muted">Raccolte locali, lista della spesa e preferenze. Nessun tracciamento, nessuna statistica.</p>
      <div className="row-actions">
        <button type="button" className="btn btn--ghost" onClick={exportLocal}>
          <Download size={18} aria-hidden="true" /> Esporta
        </button>
        <button type="button" className="link-btn link-btn--danger" onClick={() => setConfirm(true)}>
          Cancella dati locali
        </button>
      </div>
      <Confirm
        open={confirm}
        title="Cancellare i dati locali?"
        body={<p>Tolgo raccolte non sincronizzate e lista della spesa da questo dispositivo.</p>}
        confirmLabel="Cancella"
        danger
        onClose={() => setConfirm(false)}
        onConfirm={() => {
          localCollections.clear();
          shoppingStore.clear();
          setConfirm(false);
          toast.show('Dati locali cancellati.');
        }}
      />
    </section>
  );
}
