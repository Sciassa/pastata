import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Download, LogOut, RotateCcw, Upload, UserRound } from 'lucide-react';
import { useAuth, ROLE_LABELS } from '@/state/auth';
import { useCatalog } from '@/state/catalog';
import { useToast } from '@/state/toast';
import { usePageTitle } from '@/lib/usePageTitle';
import { safeNext } from '@/lib/env';
import { Mascot } from '@/components/Brand';
import { EmptyState } from '@/components/States';
import type { DemoPersonaId } from '@/lib/backend/demo';

const mb = (n: number) => (n / 1024 / 1024).toLocaleString('it-IT', { maximumFractionDigits: 1 });

/** Pagina della versione demo: scelta della persona di prova e gestione dei dati salvati nel browser. */
export default function DemoPage() {
  usePageTitle('Versione demo', { noindex: true });
  const { backend, status, signOut } = useAuth();
  const { reload } = useCatalog();
  const toast = useToast();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const fileRef = useRef<HTMLInputElement>(null);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [pending, setPending] = useState<File | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const demo = backend?.demo;
  const current = status === 'user' ? demo?.current() : null;

  useEffect(() => {
    void demo?.usage().then(setUsage).catch(() => setUsage(null));
  }, [demo, busy]);

  if (!demo)
    return (
      <div className="page wrap">
        <EmptyState title="Questa non è la versione demo" pose="seppia">
          <p>La gestione dei dati di prova esiste solo nella demo.</p>
        </EmptyState>
      </div>
    );

  const enter = async (id: DemoPersonaId) => {
    await demo.signInAs(id);
    await reload();
    const next = params.get('next');
    toast.show(`Sei entrato come ${demo.personas.find((p) => p.id === id)!.name} (persona di prova).`);
    if (next) nav(safeNext(next));
  };
  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    try {
      await what();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Operazione non riuscita.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const doExport = () =>
    run(async () => {
      const blob = await demo.exportAll();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `pastata-demo-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast.show('File della demo scaricato.');
    });
  const doImport = () =>
    run(async () => {
      if (!pending) return;
      const r = await demo.importAll(pending);
      setPending(null);
      toast.show(`Importate ${r.entries} pastate e ${r.photos} foto.`);
      window.location.reload();
    });
  const doReset = () =>
    run(async () => {
      await demo.reset();
      setConfirmReset(false);
      window.location.reload();
    });

  return (
    <article className="page wrap demo-page">
      <header className="page-head">
        <p className="kicker kicker--red">Versione demo</p>
        <h1 className="t-h1">Prova PASTATA?! senza account</h1>
        <div className="prose t-muted">
          <p>Qui non c'è il login con Google: si entra con una persona di prova. Ruoli e nomi valgono solo in questa demo.</p>
          <p>Ogni persona ha il suo diario e le sue raccolte. Per provare amicizie e ricordi condivisi, entra con una persona, invita un'altra e poi cambia persona.</p>
          <p>
            Diario, foto e modifiche alle ricette restano <strong>in questo browser, su questo dispositivo</strong>. Non passano da nessun server e non finiscono mai nella versione
            vera. Il browser può cancellarli (per esempio se svuoti i dati di navigazione): non è un archivio permanente.
          </p>
        </div>
      </header>

      <section aria-labelledby="who-title" className="demo-block">
        <h2 id="who-title" className="kicker">
          Entra come
        </h2>
        <ul className="persona-list" role="list">
          {demo.personas.map((p, i) => (
            <li key={p.id} className={`persona ${current?.id === p.id ? 'is-on' : ''}`}>
              {p.id === 'ospite' ? (
                <span className="persona__mascot persona__mascot--icon" aria-hidden="true">
                  <UserRound size={32} strokeWidth={1.8} />
                </span>
              ) : (
                <Mascot name={p.id === 'seppia' ? 'seppia' : 'scimmia'} size={64} className="persona__mascot" />
              )}
              <div className="persona__text">
                <p className="persona__name">
                  {p.name} <span className="pill pill--quiet">{p.role ? ROLE_LABELS[p.role] : 'Account personale'}</span>{' '}
                  <span className="t-small t-muted">@{p.username}</span>
                </p>
                <p className="t-small t-muted">{p.blurb}</p>
              </div>
              {current?.id === p.id ? (
                <span className="persona__now">Sei tu</span>
              ) : (
                <button type="button" className={`btn ${i === 0 ? 'btn--primary' : 'btn--outline'}`} onClick={() => void enter(p.id)}>
                  Prova come {p.name}
                </button>
              )}
            </li>
          ))}
        </ul>
        {current && (
          <button type="button" className="btn btn--ghost" onClick={() => void signOut().then(() => toast.show('Sei uscito dalla demo. I dati restano salvati.'))}>
            <LogOut size={18} aria-hidden="true" /> Esci dalla persona di prova
          </button>
        )}
      </section>

      <section aria-labelledby="data-title" className="demo-block">
        <h2 id="data-title" className="kicker">
          I dati della demo
        </h2>
        <p className="t-small t-muted">
          {usage && usage.quota > 0 ? `Spazio usato da questo sito: ${mb(usage.usage)} MB su circa ${mb(usage.quota)} MB disponibili.` : 'Il browser non dice quanto spazio è disponibile.'}
        </p>
        <div className="demo-actions">
          <div className="callout">
            <h3 className="t-h3">Scarica una copia</h3>
            <p className="t-small t-muted">Un file con i diari delle persone di prova, foto, ricette modificate e impostazioni. Persone e ruoli di prova non sono inclusi.</p>
            <button type="button" className="btn btn--outline" disabled={busy} onClick={() => void doExport()}>
              <Download size={18} aria-hidden="true" /> Scarica
            </button>
          </div>
          <div className="callout">
            <h3 className="t-h3">Ricarica da un file</h3>
            <p className="t-small t-muted">Sostituisce i dati di questa demo con quelli di un file scaricato prima. Solo file della demo.</p>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => setPending(e.target.files?.[0] ?? null)} />
            {pending ? (
              <div className="confirm" role="alert">
                <p className="t-small">
                  Sostituire i dati attuali con <strong>{pending.name}</strong>? Quelli di adesso si perdono.
                </p>
                <div className="row-actions">
                  <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void doImport()}>
                    Sì, sostituisci
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={() => setPending(null)}>
                    Annulla
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="btn btn--outline" disabled={busy} onClick={() => fileRef.current?.click()}>
                <Upload size={18} aria-hidden="true" /> Scegli il file
              </button>
            )}
          </div>
          <div className="callout">
            <h3 className="t-h3">Azzera la demo</h3>
            <p className="t-small t-muted">Cancella da questo browser tutto ciò che la demo ha salvato: pastate, foto, modifiche, persona scelta.</p>
            {confirmReset ? (
              <div className="confirm" role="alert">
                <p className="t-small">Sicuro? Non si può annullare.</p>
                <div className="row-actions">
                  <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void doReset()}>
                    Sì, cancella tutto
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={() => setConfirmReset(false)}>
                    Annulla
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="btn btn--outline" disabled={busy} onClick={() => setConfirmReset(true)}>
                <RotateCcw size={18} aria-hidden="true" /> Azzera
              </button>
            )}
          </div>
        </div>
      </section>
    </article>
  );
}
