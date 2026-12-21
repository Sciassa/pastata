import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useCatalog } from '@/state/catalog';
import { useAuth } from '@/state/auth';
import { useDiary } from '@/state/diary';
import { firstPastata } from '@/domain/diary';
import { readDedication, readProfile } from '@/domain/settings';
import { Wordmark, Mascot, BigNumber } from '@/components/Brand';
import { SignInButton } from '@/components/Gate';
import { Swoosh } from '@/components/Swoosh';
import { usePageTitle } from '@/lib/usePageTitle';
import { useInstall } from '@/lib/install';
import { BackendError, type GiftStatus } from '@/lib/backend';

/**
 * Pagina di apertura del regalo. Chi conosce solo questo indirizzo non vede nulla di privato: la dedica personalizzata
 * la legge solo chi ha un ruolo nel ricettario (lo decide il server), agli altri appare il testo predefinito.
 * Nella versione vera, finché c'è un codice regalo non usato, qui si "scarta": accesso con Google, codice della
 * cartolina, e la gestione del ricettario passa a chi lo riscatta, insieme al ricordo della Pastata #001 (condiviso)
 * e all'amicizia con chi lo ha regalato. Nient'altro passa. Aprire la pagina non consuma nulla: si riscatta solo
 * scrivendo il codice. Il codice non è mai nella pagina né nell'indirizzo.
 */
export default function Gift() {
  usePageTitle('Regalo', { noindex: true });
  const { recipes, settings, ready, reload } = useCatalog();
  const { status, backend, refreshRole } = useAuth();
  const { reload: reloadDiary } = useDiary();
  const navigate = useNavigate();
  const [taps, setTaps] = useState(0);
  const [gift, setGift] = useState<GiftStatus | null>(null);
  const [giftFailed, setGiftFailed] = useState(false);
  const [justOpened, setJustOpened] = useState(false);
  useEffect(() => {
    if (!backend?.gift || status === 'loading') return;
    let alive = true;
    backend.gift
      .status()
      .then((g) => alive && setGift(g))
      .catch(() => alive && setGiftFailed(true));
    return () => {
      alive = false;
    };
  }, [backend, status]);
  const onRedeemed = useCallback(async () => {
    setJustOpened(true);
    setGift((g) => (g ? { ...g, available: false, redeemed: true, mine: true } : g));
    // Ruolo nuovo e contenuti riservati (la dedica vera) arrivano subito, senza ricaricare la pagina.
    await refreshRole();
    reload();
    // Con il regalo arriva un ricordo condiviso: il diario si rilegge.
    void reloadDiary();
  }, [refreshRole, reload, reloadDiary]);
  const toUnwrap = Boolean(gift?.available && !gift.mine) && !justOpened;
  // Finché il server non ha detto se il regalo è da scartare, lo spazio dei pulsanti resta riservato: niente salti.
  const giftPending = Boolean(backend?.gift) && gift === null && !giftFailed;
  const owner = readProfile(settings.profile).ownerName;
  const ded = readDedication(settings.dedication);
  const n = ready ? recipes.length : null;
  const text = ded.text.replace('{n}', n === null ? '…' : String(n));

  const open = () => {
    const go = () => navigate('/');
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) doc.startViewTransition(go);
    else go();
  };

  return (
    <div className="gift">
      <Swoosh className="gift__swoosh" />
      <div className="gift__inner">
        <p className="gift__edition kicker">Edizione 001 — 22.12.2026</p>
        <h1 className="gift__mark">
          <Wordmark height={64} className="gift__wordmark" />
          <span className="gift__owner">DI {owner.toUpperCase()}.</span>
        </h1>
        <div className="gift__dedication">
          {text.split('\n').map((l, i) => (
            <p key={i}>{l}</p>
          ))}
          <p className="gift__xmas">Buon Natale.</p>
          {ded.signature && <p className="gift__sign t-muted">— {ded.signature}</p>}
        </div>

        {giftPending ? (
          <div className="gift__actions gift__actions--live" aria-busy="true" />
        ) : toUnwrap ? (
          <Unwrap onRedeemed={onRedeemed} onPeek={open} memory={gift?.memory === true} />
        ) : (
          <div className={`gift__actions${backend?.gift ? ' gift__actions--live' : ''}`}>
            {(justOpened || gift?.mine) && (
              <p className="gift__yours" role="status">
                {justOpened ? 'Scartato. Questo ricettario adesso è tuo.' : 'Questo ricettario è tuo.'}
              </p>
            )}
            {justOpened && (
              <p className="t-small t-muted gift__after">
                {gift?.memory ? 'Nel tuo diario trovi la Pastata #001, condivisa con chi te l’ha regalata: siete già amici in cucina. ' : 'Tu e chi te l’ha regalato siete già amici in cucina. '}
                Il resto del suo diario resta suo, e il tuo è tutto da scrivere.
              </p>
            )}
            <button type="button" className="btn btn--primary btn--xl gift__open" onClick={open}>
              Apri il ricettario
            </button>
            {(justOpened || gift?.mine) && <InstallHint />}
          </div>
        )}

        {/* Finché il regalo è da scartare c'è un solo invito ad accedere: quello del percorso «scarta». */}
        {!toUnwrap && !giftPending && <FirstPastata status={status} />}

        <div className="gift__duo">
          <button type="button" className="gift__mascot" aria-label="La seppia" onClick={() => setTaps((t) => t + 1)}>
            <Mascot name="seppia" size={120} className={taps % 2 ? 'gift__tap' : undefined} />
          </button>
          <Mascot name="scimmia" size={112} className="gift__monkey" />
        </div>
        <p className="gift__egg t-data" aria-live="polite">
          {taps >= 3 ? 'Smash Bros: Seppia imbattuto, due ore di fila.' : ''}
        </p>
      </div>
    </div>
  );
}

function FirstPastata({ status }: { status: ReturnType<typeof useAuth>['status'] }) {
  const { entries } = useDiary();
  const { role, seppia } = useAuth();
  if (status === 'user') {
    // Solo chi ha fatto o ricevuto il regalo ha questa pastata nel diario; il n. 1 di chiunque altro è un'altra storia.
    const first = firstPastata(entries, { seppia, hasRole: role !== null });
    return first ? (
      <Link to={`/diario/${first.id}`} className="gift__first">
        <BigNumber text="#001" size="sm" /> <span>La prima pastata</span>
      </Link>
    ) : null;
  }
  if (status === 'guest')
    return (
      <div className="gift__first gift__first--locked">
        <p className="t-small t-muted">La foto della Pastata #001 sta nel diario privato di chi c'era.</p>
        <SignInButton next="/regalo" className="btn btn--outline" />
      </div>
    );
  return null;
}

/** Raggruppa il codice mentre si scrive: maiuscole, gruppi di cinque. Spazi e trattini non contano per il server. */
function formatCode(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 28);
  const test = s.startsWith('TEST') && s.length > 4;
  const body = test ? s.slice(4) : s;
  const groups = body.match(/.{1,5}/g) ?? [];
  return (test ? 'TEST-' : '') + groups.join('-');
}

function Unwrap({ onRedeemed, onPeek, memory }: { onRedeemed: () => Promise<void>; onPeek: () => void; memory: boolean }) {
  /** Che cosa passa di mano con il regalo: detto prima, con parole semplici. */
  const what = (
    <p className="t-small t-muted">
      Con il regalo ricevi la gestione del ricettario{memory ? ', il ricordo della Pastata #001 condiviso con chi te lo regala,' : ''} e diventate amici in cucina. Nient'altro di suo passa a te: il suo diario resta suo, il tuo
      sarà solo tuo.
    </p>
  );
  const { status, user, backend, signOut } = useAuth();
  const [params] = useSearchParams();
  const signedIn = status === 'user';
  const [open, setOpen] = useState(params.get('scarta') === '1');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!backend?.gift || busy) return;
    setBusy(true);
    setError(null);
    try {
      await backend.gift.redeem(code);
      await onRedeemed();
    } catch (err) {
      if (err instanceof BackendError && err.code !== 'unavailable' && err.code !== 'unknown') {
        const left = err.detail.attemptsLeft;
        const wait = err.detail.retryAfterSec;
        let msg = err.message;
        if (typeof left === 'number' && left <= 2) msg += left === 0 ? ' Era l’ultimo tentativo per ora.' : ` Ti ${left === 1 ? 'resta 1 tentativo' : `restano ${left} tentativi`}.`;
        if (err.code === 'rate_limited' && typeof wait === 'number') msg = `Troppi tentativi. Riprova tra ${Math.max(1, Math.ceil(wait / 60))} minuti.`;
        if (err.code === 'auth') msg = 'L’accesso è scaduto: entra di nuovo con Google e riprova.';
        setError(msg);
      } else {
        setError('Non riesco a contattare il server. Controlla la connessione e riprova: il codice non è stato usato.');
      }
    } finally {
      setBusy(false);
    }
  };

  if (!open)
    return (
      <div className="gift__actions gift__actions--live">
        <button type="button" className="btn btn--primary btn--xl gift__open" onClick={() => setOpen(true)}>
          Scarta il regalo
        </button>
        <button type="button" className="link-btn" onClick={onPeek}>
          Prima do un’occhiata al ricettario
        </button>
      </div>
    );
  if (status === 'loading') return <p className="gift__unwrap t-small t-muted">Un momento…</p>;
  if (!signedIn)
    return (
      <div className="gift__unwrap">
        <p>
          <strong>Primo passo: entra con Google.</strong>
        </p>
        <p className="t-small t-muted">Il ricettario si lega al tuo account e diventa tuo. Poi ti chiedo il codice che trovi sulla cartolina. Se hai già un account, usa quello.</p>
        {what}
        {status === 'unconfigured' || status === 'offline' ? (
          <p className="t-small" role="alert">
            In questo momento l’accesso non è disponibile. Riprova tra poco.
          </p>
        ) : (
          <SignInButton next="/regalo?scarta=1" className="btn btn--ink btn--block" />
        )}
      </div>
    );
  return (
    <form className="gift__unwrap" onSubmit={(e) => void submit(e)} noValidate>
      <label htmlFor="gift-code">
        <strong>Scrivi il codice della cartolina</strong>
      </label>
      <input
        id="gift-code"
        className="input gift__code"
        value={code}
        onChange={(e) => {
          setCode(formatCode(e.target.value));
          setError(null);
        }}
        placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        aria-describedby="gift-code-help"
        aria-invalid={error ? true : undefined}
        required
      />
      <p id="gift-code-help" className="t-small t-muted">
        Maiuscole o minuscole è uguale, i trattini si mettono da soli. Sei dentro come {user?.email}.{' '}
        <button type="button" className="link-btn" onClick={() => void signOut()}>
          Cambia account
        </button>
      </p>
      {what}
      {error && (
        <p className="gift__error t-small" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn--primary btn--xl gift__open" disabled={busy || code.replace(/[^A-Z0-9]/g, '').length < 20}>
        {busy ? 'Un momento…' : 'Scarta'}
      </button>
    </form>
  );
}

/** Dopo aver scartato: come mettere PASTATA?! sulla schermata Home. Nessuno store, è il browser a installarla. */
function InstallHint() {
  const { state, install, ios } = useInstall();
  if (state === 'installed') return null;
  return (
    <div className="gift__unwrap gift__install">
      <p>
        <strong>Mettila sulla schermata Home</strong>
      </p>
      {state === 'available' ? (
        <button type="button" className="btn btn--outline" onClick={() => void install()}>
          Installa PASTATA?!
        </button>
      ) : ios ? (
        <ol className="steps-plain t-small">
          <li>Apri questa pagina in Safari.</li>
          <li>Tocca Condividi (il quadrato con la freccia).</li>
          <li>Scegli “Aggiungi alla schermata Home”.</li>
        </ol>
      ) : (
        <ol className="steps-plain t-small">
          <li>Apri il menu del browser (i tre puntini in alto).</li>
          <li>Scegli “Installa app” o “Aggiungi a schermata Home”.</li>
          <li>Conferma: si apre a schermo intero, come un’app.</li>
        </ol>
      )}
    </div>
  );
}
