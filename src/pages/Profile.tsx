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
import { backendConfigured } from '@/lib/env';
import { SignInButton } from '@/components/Gate';
import { Confirm } from '@/components/Sheet';
import { usePageTitle } from '@/lib/usePageTitle';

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
            {!backendConfigured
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
      {sync === 'unavailable' && (
        <div className="callout">
          <p className="t-small">
            Il database gratuito (Supabase) si mette in pausa dopo circa una settimana senza utilizzo. Il proprietario lo riattiva così: accedi a supabase.com, apri il progetto, premi “Restore project” e attendi qualche minuto. I dati restano dove sono.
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
