import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useCatalog } from '@/state/catalog';
import { useAuth } from '@/state/auth';
import { useDiary } from '@/state/diary';
import { readDedication, readProfile } from '@/domain/settings';
import { Wordmark, Mascot, BigNumber } from '@/components/Brand';
import { SignInButton } from '@/components/Gate';
import { Swoosh } from '@/components/Swoosh';
import { usePageTitle } from '@/lib/usePageTitle';

/**
 * Pagina di apertura del regalo. Non è una misura di sicurezza: qui non c'è nulla di privato.
 * La dedica personalizzata è leggibile solo dai membri (RLS); agli altri appare il testo predefinito.
 */
export default function Gift() {
  usePageTitle('Regalo', { noindex: true });
  const { recipes, settings, ready } = useCatalog();
  const { status } = useAuth();
  const navigate = useNavigate();
  const [taps, setTaps] = useState(0);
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

        <button type="button" className="btn btn--primary btn--xl gift__open" onClick={open}>
          Apri il ricettario
        </button>

        <FirstPastata status={status} />

        <div className="gift__duo">
          <button type="button" className="gift__mascot" aria-label="La seppia" onClick={() => setTaps((t) => t + 1)}>
            <Mascot who="seppia" pose={taps % 2 ? 'cheer' : 'idle'} size={120} />
          </button>
          <Mascot who="scimmia" pose={taps >= 3 ? 'idle' : 'cheer'} size={104} className="gift__monkey" />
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
  if (status === 'member') {
    const first = entries.find((e) => e.number === 1);
    return first ? (
      <Link to={`/diario/${first.id}`} className="gift__first">
        <BigNumber text="#001" size="sm" /> <span>La prima pastata</span>
      </Link>
    ) : null;
  }
  if (status === 'guest')
    return (
      <div className="gift__first gift__first--locked">
        <p className="t-small t-muted">La foto della Pastata #001 è nel diario privato.</p>
        <SignInButton next="/regalo" className="btn btn--outline" />
      </div>
    );
  return null;
}
