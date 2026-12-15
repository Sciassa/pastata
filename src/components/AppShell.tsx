import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { BookOpen, House, NotebookPen, ShoppingBasket, UserRound, WifiOff } from 'lucide-react';
import { Wordmark } from './Brand';
import { useAuth } from '@/state/auth';
import { useCatalog } from '@/state/catalog';
import { UpdatePrompt } from './UpdatePrompt';

function DrawIcon() {
  // "?!" a punti: l'icona dell'estrazione.
  const dots = [
    [1, 0], [2, 0], [0, 1], [3, 1], [3, 2], [2, 3], [1, 4], [1, 6],
    [5, 0], [5, 1], [5, 2], [5, 3], [5, 4], [5, 6],
  ];
  return (
    <svg viewBox="0 0 6 7" width="22" height="22" aria-hidden="true">
      {dots.map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x! + 0.5} cy={y! + 0.5} r={0.42} fill="currentColor" />
      ))}
    </svg>
  );
}

const NAV = [
  { to: '/', label: 'Inizio', icon: <House size={22} strokeWidth={1.75} aria-hidden="true" />, end: true },
  { to: '/ricette', label: 'Ricette', icon: <BookOpen size={22} strokeWidth={1.75} aria-hidden="true" /> },
  { to: '/estrai', label: 'Estrai', icon: <DrawIcon />, accent: true },
  { to: '/spesa', label: 'Spesa', icon: <ShoppingBasket size={22} strokeWidth={1.75} aria-hidden="true" /> },
  { to: '/diario', label: 'Diario', icon: <NotebookPen size={22} strokeWidth={1.75} aria-hidden="true" /> },
];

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

function AccountButton() {
  const { status, user } = useAuth();
  const initials = (user?.name ?? user?.email ?? '?')
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]!.toUpperCase())
    .join('');
  if (status === 'member' || status === 'outsider') {
    return (
      <Link to="/profilo" className="account-btn" aria-label="Profilo e impostazioni">
        <span className="account-btn__avatar" aria-hidden="true">
          {initials}
        </span>
      </Link>
    );
  }
  return (
    <Link to="/profilo" className="account-btn account-btn--guest" aria-label="Profilo, accesso e impostazioni">
      <UserRound size={20} strokeWidth={1.75} aria-hidden="true" />
    </Link>
  );
}

export function AppShell() {
  const online = useOnline();
  const { sync } = useCatalog();
  const { pathname } = useLocation();
  const immersive = pathname.endsWith('/cucina') || pathname === '/regalo';

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className={`shell ${immersive ? 'shell--immersive' : ''}`}>
      <a className="skip-link" href="#main">
        Vai al contenuto
      </a>
      {!immersive && (
        <header className="topbar">
          <div className="topbar__inner">
            <Link to="/" className="topbar__brand" aria-label="PASTATA?! — inizio">
              <Wordmark height={18} label={false} />
            </Link>
            <nav className="topnav" aria-label="Principale">
              {NAV.map((n) => (
                <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `topnav__link ${n.accent ? 'topnav__link--accent' : ''} ${isActive ? 'is-active' : ''}`}>
                  {n.label}
                </NavLink>
              ))}
              <NavLink to="/in-casa" className={({ isActive }) => `topnav__link ${isActive ? 'is-active' : ''}`}>
                In casa
              </NavLink>
            </nav>
            <div className="topbar__end">
              {!online && (
                <span className="pill pill--quiet" role="status">
                  <WifiOff size={14} aria-hidden="true" /> Offline
                </span>
              )}
              <AccountButton />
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
        <Outlet />
      </main>
      {!immersive && (
        <nav className="bottomnav" aria-label="Principale">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `bottomnav__item ${n.accent ? 'bottomnav__item--accent' : ''} ${isActive ? 'is-active' : ''}`}>
              <span className="bottomnav__icon">{n.icon}</span>
              <span className="bottomnav__label">{n.label}</span>
            </NavLink>
          ))}
        </nav>
      )}
      <UpdatePrompt />
    </div>
  );
}
