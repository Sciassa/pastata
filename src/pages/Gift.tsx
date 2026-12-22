import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useCatalog } from '@/state/catalog';
import { useAuth } from '@/state/auth';
import { useToast } from '@/state/toast';
import { Wordmark } from '@/components/Brand';
import { Avatar } from '@/components/Avatar';
import { SignInButton } from '@/components/Gate';
import { ErrorState, Loading } from '@/components/States';
import { captureGiftCode, deliverGiftCode } from '@/lib/gift-link';
import { usePageTitle } from '@/lib/usePageTitle';
import { BackendError, type GiftStatus } from '@/lib/backend';

/**
 * La pagina aperta dal QR: chi conferma con il proprio account prende la gestione del ricettario. Aprirla non consuma
 * nulla. Il codice non si vede e non si scrive: lo legge src/lib/gift-link.ts e lo custodisce il server fino alla conferma.
 */
export default function Gift() {
  usePageTitle('Gestione del ricettario', { noindex: true });
  const { reload } = useCatalog();
  const { status, user, profile, backend, refreshRole, signIn } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [gift, setGift] = useState<GiftStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<{ message: string; final: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!backend?.gift) return;
    setFailed(false);
    try {
      await deliverGiftCode(backend.gift.hold);
      setGift(await backend.gift.status());
    } catch (e) {
      if (e instanceof BackendError && e.code === 'invalid') setError({ message: e.message, final: true });
      else setFailed(true);
    }
  }, [backend]);

  useEffect(() => {
    if (status !== 'loading') void load();
  }, [load, status]);

  // Un secondo QR inquadrato con la pagina già aperta cambia solo ciò che segue «#».
  useEffect(() => {
    const again = () => {
      if (!captureGiftCode()) return;
      setGift(null);
      setError(null);
      void load();
    };
    window.addEventListener('hashchange', again);
    return () => window.removeEventListener('hashchange', again);
  }, [load]);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await backend!.gift!.redeem();
    } catch (e) {
      const known = e instanceof BackendError && e.message;
      setError({ message: known ? e.message : 'Operazione non riuscita. Controlla la connessione e riprova.', final: e instanceof BackendError && ['wrong', 'used', 'revoked', 'expired', 'missing'].includes(String(e.detail.reason)) });
      setBusy(false);
      return;
    }
    await refreshRole();
    void reload();
    toast.show('Ora puoi gestire il ricettario.');
    navigate('/', { replace: true });
  };

  if (backend && !backend.gift) return <Navigate to="/" replace />;
  // Chi ha già confermato e inquadra di nuovo il QR non ha altro da fare qui. (Mentre si conferma ci pensa `confirm`.)
  if (gift?.mine && !busy) return <Navigate to="/" replace />;

  const home = (
    <Link to="/" className="btn btn--outline btn--block">
      Vai alla home
    </Link>
  );
  if (failed || status === 'offline')
    return (
      <Frame>
        <ErrorState title="Il server non risponde" action={<button type="button" className="btn btn--ink" onClick={() => void refreshRole().then(load)}>Riprova</button>}>
          <p>Controlla la connessione.</p>
        </ErrorState>
      </Frame>
    );
  if (error?.final)
    return (
      <Frame>
        <h1 className="t-h2">QR non valido</h1>
        <p role="alert">{error.message}</p>
        {home}
      </Frame>
    );
  if (status === 'loading' || !gift) return <Loading />;
  if (!gift.available || !gift.pending)
    return (
      <Frame>
        <h1 className="t-h2">{gift.available ? 'Gestione del ricettario' : 'QR non valido'}</h1>
        <p>{gift.available ? 'Per continuare, inquadra di nuovo il QR.' : 'Questo QR è già stato usato o non è più attivo.'}</p>
        {home}
      </Frame>
    );
  if (status !== 'user')
    return (
      <Frame>
        <h1 className="t-h2">Gestione del ricettario</h1>
        <p>Accedi con l’account con cui vuoi gestire le ricette di PASTATA?!</p>
        <SignInButton next="/regalo" className="btn btn--ink btn--block" />
      </Frame>
    );
  return (
    <Frame>
      <h1 className="t-h2">Gestione del ricettario</h1>
      <p>Con questo account potrai gestire le ricette di PASTATA?!</p>
      <div className="transfer__account">
        <Avatar name={profile?.avatar} size={44} />
        <span>
          <strong>{profile?.displayName || user?.name}</strong>
          <span className="t-small t-muted">{user?.email}</span>
        </span>
      </div>
      {error && (
        <p className="field__error" role="alert">
          {error.message}
        </p>
      )}
      <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => void confirm()}>
        Conferma
      </button>
      <button type="button" className="link-btn" disabled={busy} onClick={() => void signIn('/regalo').catch(() => toast.show('Accesso non avviato. Controlla la connessione.', { tone: 'error' }))}>
        Cambia account
      </button>
    </Frame>
  );
}

const Frame = ({ children }: { children: ReactNode }) => (
  <div className="transfer">
    <div className="transfer__inner">
      <Wordmark height={26} />
      {children}
    </div>
  </div>
);
