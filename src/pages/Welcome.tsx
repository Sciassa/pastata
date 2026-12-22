import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '@/state/auth';
import { useToast } from '@/state/toast';
import { ProfileForm } from '@/components/ProfileForm';
import { Wordmark } from '@/components/Brand';
import { Avatar } from '@/components/Avatar';
import { Loading } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';
import { safeNext } from '@/lib/env';
import { suggestUsername } from '@/domain/social';

/**
 * Il benvenuto: una sola schermata, dopo il primo accesso. Finché non c'è uno username nessuno può trovarti,
 * quindi si passa da qui prima di tutto il resto (tranne la conferma del QR, che viene prima).
 */
export default function Welcome() {
  usePageTitle('Crea il tuo profilo', { noindex: true });
  const { status, user, profile, updateProfile, signOut } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const next = safeNext(params.get('next') ?? '/');
  const target = next.startsWith('/benvenuto') ? '/' : next;

  if (status === 'loading') return <Loading label="Caricamento" />;
  if (status !== 'user' || !profile) return <Navigate to={status === 'guest' ? `/profilo` : target} replace />;
  // Chi si è già presentato non rifà il benvenuto: il profilo si modifica dalla sua pagina.
  if (profile.username) return <Navigate to={target} replace />;

  const name = profile.displayName || user?.name || '';
  return (
    <div className="welcome">
      <div className="welcome__inner">
        <div className="welcome__intro">
          <Wordmark height={26} />
          <h1 className="welcome__title">Crea il tuo profilo</h1>
          
          <div className="welcome__art" aria-hidden="true">
            <Avatar name="seppia" size={84} />
            <Avatar name="pastata" size={112} />
            <Avatar name="scimmia" size={84} />
          </div>
        </div>
        <div className="welcome__card">
          <ProfileForm
            initial={{ displayName: name, username: suggestUsername(name), avatar: profile.avatar }}
            submitLabel="Continua"
            onSubmit={async (draft) => {
              await updateProfile(draft);
              toast.show('Profilo creato.');
              navigate(target, { replace: true });
            }}
            secondary={
              <button type="button" className="link-btn" onClick={() => void signOut().then(() => navigate('/', { replace: true }))}>
                Esci
              </button>
            }
          />
          <p className="t-small t-muted welcome__note">La tua email non è visibile agli altri.</p>
        </div>
      </div>
    </div>
  );
}
