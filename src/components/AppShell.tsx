import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { BookOpen, Dices, House, Images, Menu, Search, ShoppingCart, UserRound, WifiOff } from 'lucide-react';
import { Mascot, Wordmark } from './Brand';
import { Sheet } from './Sheet';
import { useAuth } from '@/state/auth';
import { useUnread } from '@/state/notifications';
import { Avatar } from './Avatar';
import { useCatalog } from '@/state/catalog';
import { UpdatePrompt } from './UpdatePrompt';
import { DemoBanner } from './DemoBanner';

const ICON = { size: 24, strokeWidth: 1.9, 'aria-hidden': true } as const;

const NAV = [
  { to: '/', label: 'Home', icon: <House {...ICON} />, end: true },
  { to: '/ricette', label: 'Ricette', icon: <BookOpen {...ICON} /> },
  { to: '/estrai', label: 'Estrai', icon: <Dices {...ICON} /> },
  { to: '/diario', label: 'Diario', icon: <Images {...ICON} /> },
  { to: '/spesa', label: 'Lista', icon: <ShoppingCart {...ICON} /> },
];

/** Pagine secondarie: nel menu su mobile, nella barra su desktop (le prime) o nel menu. */
const MORE = [
  { to: '/la-nostra-storia', label: 'La nostra storia' },
  { to: '/in-casa', label: 'Cosa abbiamo in casa?' },
  { to: '/guida', label: 'Guida alla pastata' },
  { to: '/ricette?raccolta=favorite', label: 'Preferite' },
  { to: '/hall-of-fame', label: 'Hall of Fame' },
  { to: '/profilo', label: 'Profilo e impostazioni' },
];
/** Solo per chi ha fatto l'accesso: stanno nel menu e nel profilo, non nella navigazione principale. */
const PERSONAL = [
  { to: '/amici', label: 'Amici' },
  { to: '/notifiche', label: 'Notifiche' },
];

/** Pagine che non si interrompono per chiedere «come ti chiamiamo»: prima si scarta il regalo, poi ci si presenta. */
const NO_ONBOARDING = ['/regalo', '/auth/callback', '/privacy', '/benvenuto', '/demo'];

function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/** Segno delle notifiche non lette: un numero piccolo, con il testo per chi usa uno screen reader. */
function UnreadBadge({ n, className = '' }: { n: number; className?: string }) {
  if (n <= 0) return null;
  return (
    <span className={`unread-badge ${className}`}>
      <span aria-hidden="true">{n > 9 ? '9+' : n}</span>
      <span className="sr-only">{n === 1 ? ', 1 notifica da leggere' : `, ${n} notifiche da leggere`}</span>
    </span>
  );
}

function AccountButton() {
  const { status, profile } = useAuth();
  const unread = useUnread();
  if (status === 'user') {
    return (
      <Link to={unread > 0 ? '/notifiche' : '/profilo'} className="account-btn" aria-label={unread > 0 ? 'Notifiche' : 'Profilo e impostazioni'}>
        <Avatar name={profile?.avatar} size={36} />
        <UnreadBadge n={unread} />
      </Link>
    );
  }
  return (
    <Link to="/profilo" className="account-btn account-btn--guest" aria-label="Profilo, accesso e impostazioni">
      <UserRound size={22} strokeWidth={1.9} aria-hidden="true" />
    </Link>
  );
}

function HeaderSearch() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = q.trim();
    navigate(t ? `/ricette?q=${encodeURIComponent(t)}` : '/ricette', { state: { focusSearch: !t } });
    setQ('');
  };
  return (
    <form className="topsearch" role="search" onSubmit={submit}>
      <Search size={18} strokeWidth={2} aria-hidden="true" className="topsearch__icon" />
      <input
        type="search"
        className="topsearch__input"
        placeholder="Pastata o ingrediente"
        aria-label="Cerca nelle ricette"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        enterKeyHint="search"
      />
    </form>
  );
}

export function AppShell() {
  const online = useOnline();
  const { sync } = useCatalog();
  const { pathname, search } = useLocation();
  const { status, user, profile } = useAuth();
  const unread = useUnread();
  const [menu, setMenu] = useState(false);
  const immersive = pathname.endsWith('/cucina') || pathname === '/regalo' || pathname === '/benvenuto';
  // Chi ha fatto l'accesso ma non ha ancora un nome in cucina passa prima da lì, da qualunque pagina arrivi.
  const mustIntroduce = status === 'user' && profile !== null && profile.username === null && !NO_ONBOARDING.includes(pathname);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    setMenu(false);
  }, [pathname]);

  return (
    <div className={`shell ${immersive ? 'shell--immersive' : ''}`}>
      <a className="skip-link" href="#main">
        Vai al contenuto
      </a>
      {__DEMO__ && !immersive && <DemoBanner />}
      {!immersive && (
        <header className="topbar">
          <div className="topbar__inner">
            <Link to="/" className="topbar__brand" aria-label="PASTATA?! — home">
              <Mascot name="seppia" size={44} priority className="topbar__mascot" />
              <Wordmark height={20} label={false} />
            </Link>
            <nav className="topnav" aria-label="Principale">
              {NAV.map((n) => (
                <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `topnav__link ${isActive ? 'is-active' : ''}`}>
                  {n.label}
                </NavLink>
              ))}
              <NavLink to="/la-nostra-storia" className={({ isActive }) => `topnav__link ${isActive ? 'is-active' : ''}`}>
                Storia
              </NavLink>
            </nav>
            <div className="topbar__end">
              {!online && (
                <span className="pill pill--quiet" role="status">
                  <WifiOff size={14} aria-hidden="true" /> Offline
                </span>
              )}
              <HeaderSearch />
              <span className="topbar__rule" aria-hidden="true" />
              <Link to="/ricette" state={{ focusSearch: true }} className="icon-btn topbar__search-btn" aria-label="Cerca nelle ricette">
                <Search size={24} strokeWidth={1.9} aria-hidden="true" />
              </Link>
              <AccountButton />
              <button type="button" className="icon-btn topbar__menu" aria-label="Apri il menu" aria-haspopup="dialog" onClick={() => setMenu(true)}>
                <Menu size={26} strokeWidth={1.9} aria-hidden="true" />
                <UnreadBadge n={unread} className="unread-badge--menu" />
              </button>
            </div>
          </div>
          {online && sync === 'unavailable' && (
            <p className="banner" role="status">
              Il server delle pastate non risponde: ricette, estrazione e spesa funzionano, diario e sincronizzazione no.{' '}
              <Link to="/profilo#stato">Cosa fare</Link>
            </p>
          )}
        </header>
      )}
      <main id="main" className="main" tabIndex={-1}>
        {/* La chiave è l'account: quando cambia, ogni pagina riparte da zero e nulla di chi c'era prima resta a schermo. */}
        {mustIntroduce ? <Navigate to={`/benvenuto?next=${encodeURIComponent(pathname + search)}`} replace /> : <Outlet key={user?.id ?? 'ospite'} />}
      </main>
      {!immersive && (
        <nav className="bottomnav" aria-label="Principale">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `bottomnav__item ${isActive ? 'is-active' : ''}`}>
              <span className="bottomnav__icon">{n.icon}</span>
              <span className="bottomnav__label">{n.label}</span>
            </NavLink>
          ))}
        </nav>
      )}
      <Sheet open={menu} onClose={() => setMenu(false)} title="Menu" size="sm">
        <ul className="menu-list" role="list">
          {[...NAV.slice(1), ...MORE, ...(status === 'user' ? PERSONAL : [])].map((m) => (
            <li key={m.to}>
              <Link to={m.to} className="menu-list__item" onClick={() => setMenu(false)}>
                {m.label}
                {m.to === '/notifiche' && <UnreadBadge n={unread} className="unread-badge--inline" />}
              </Link>
            </li>
          ))}
        </ul>
      </Sheet>
      <UpdatePrompt />
    </div>
  );
}
