import { useId, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { AVATARS, DISPLAY_NAME_MAX, USERNAME_HELP, USERNAME_MAX, normalizeUsername, usernameProblem, type Avatar as AvatarKey } from '@/domain/social';
import { BackendError, type Profile } from '@/lib/backend';
import { Avatar, avatarLabel } from './Avatar';

export type ProfileDraft = Pick<Profile, 'displayName' | 'avatar'> & { username: string };

/**
 * Nome, username e avatar: lo stesso modulo per il benvenuto e per la modifica del profilo.
 * Le regole dello username sono quelle del server (che decide sempre lui); qui servono solo a rispondere subito.
 */
export function ProfileForm({
  initial,
  submitLabel,
  busyLabel = 'Salvo…',
  onSubmit,
  secondary,
}: {
  initial: ProfileDraft;
  submitLabel: string;
  busyLabel?: string;
  onSubmit: (draft: ProfileDraft) => Promise<void>;
  secondary?: ReactNode;
}) {
  const uid = useId();
  const [displayName, setDisplayName] = useState(initial.displayName.slice(0, DISPLAY_NAME_MAX));
  const [username, setUsername] = useState(initial.username);
  const [avatar, setAvatar] = useState<AvatarKey>(initial.avatar);
  const [busy, setBusy] = useState(false);
  const [taken, setTaken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const clean = normalizeUsername(username);
  const problem = usernameProblem(clean);
  const nameOk = displayName.trim().length > 0;
  const userError = taken === clean ? 'Questo username è già preso: provane un altro.' : touched && problem ? USERNAME_HELP[problem] : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (problem || !nameOk || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ displayName: displayName.trim().slice(0, DISPLAY_NAME_MAX), username: clean, avatar });
    } catch (err) {
      if (err instanceof BackendError && err.code === 'conflict') setTaken(clean);
      else if (err instanceof BackendError && (err.code === 'invalid' || err.code === 'forbidden' || err.code === 'rate_limited') && err.message) setError(err.message);
      else setError('Non salvato: controlla la connessione e riprova.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="profile-form form" onSubmit={(e) => void submit(e)} noValidate>
      <div className="field">
        <label htmlFor={`${uid}-name`}>Il tuo nome</label>
        <input id={`${uid}-name`} className="input" value={displayName} maxLength={DISPLAY_NAME_MAX} autoComplete="nickname" onChange={(e) => setDisplayName(e.target.value)} aria-invalid={touched && !nameOk} />
        <p className="t-small t-muted">È quello che vedono gli amici nei ricordi condivisi.</p>
        {touched && !nameOk && <p className="field__error">Scrivi come vuoi farti chiamare.</p>}
      </div>

      <div className="field">
        <label htmlFor={`${uid}-user`}>Username</label>
        <div className="handle-input">
          <span className="handle-input__at" aria-hidden="true">
            @
          </span>
          <input
            id={`${uid}-user`}
            className="input handle-input__field"
            value={username}
            maxLength={USERNAME_MAX + 1}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            inputMode="text"
            onChange={(e) => {
              setUsername(e.target.value.replace(/\s+/g, '').toLowerCase());
              setError(null);
            }}
            onBlur={() => setTouched(true)}
            aria-invalid={userError !== null}
            aria-describedby={`${uid}-user-help`}
          />
        </div>
        <p id={`${uid}-user-help`} className="t-small t-muted">
          Serve agli amici per trovarti: lettere minuscole, cifre, punto e trattino basso.
        </p>
        {userError && (
          <p className="field__error" role="alert">
            {userError}
          </p>
        )}
      </div>

      <fieldset className="field">
        <legend>Il tuo avatar</legend>
        <div className="avatar-picker" role="radiogroup" aria-label="Il tuo avatar">
          {AVATARS.map((a) => (
            <button key={a} type="button" role="radio" aria-checked={avatar === a} aria-label={avatarLabel(a)} className={`avatar-option ${avatar === a ? 'is-on' : ''}`} onClick={() => setAvatar(a)}>
              <Avatar name={a} size={56} />
              {avatar === a && (
                <span className="avatar-option__check" aria-hidden="true">
                  <Check size={14} strokeWidth={3.5} />
                </span>
              )}
            </button>
          ))}
        </div>
      </fieldset>

      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
      <div className="profile-form__actions">
        <button type="submit" className="btn btn--primary btn--lg" disabled={busy}>
          {busy ? busyLabel : submitLabel}
        </button>
        {secondary}
      </div>
    </form>
  );
}
