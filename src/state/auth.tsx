import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getBackend, type Backend, type Role, type SessionUser } from '@/lib/backend';
import { clearPersonalCaches } from './privacy';

export type AuthStatus = 'loading' | 'guest' | 'outsider' | 'member' | 'unconfigured' | 'offline';

interface AuthValue {
  status: AuthStatus;
  user: SessionUser | null;
  role: Role | null;
  /** È la persona che ha ricevuto il regalo: l'unica che scrive «Le ricette di Seppia». Lo dice il server, non il ruolo. */
  seppia: boolean;
  backend: Backend | null;
  signIn: (next?: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshRole: () => Promise<void>;
  can: (what: 'diary' | 'editDiary' | 'propose' | 'editRecipes' | 'deleteRecipes' | 'manageAccess' | 'settings' | 'seppia') => boolean;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [seppia, setSeppia] = useState(false);
  const [status, setStatus] = useState<AuthStatus>('loading');

  const resolve = useCallback(async (b: Backend, u: SessionUser | null) => {
    setUser(u);
    if (!u) {
      setRole(null);
      setSeppia(false);
      setStatus(b.kind === 'none' ? 'unconfigured' : 'guest');
      return;
    }
    try {
      // Accetta un eventuale invito associato all'email verificata; non concede mai ruoli non previsti.
      const r = (await b.claimInvite()) ?? (await b.myRole());
      setRole(r);
      setSeppia(await b.isSeppia().catch(() => false));
      setStatus(r ? 'member' : 'outsider');
    } catch {
      setRole(null);
      setSeppia(false);
      setStatus('offline');
    }
  }, []);

  useEffect(() => {
    let off = () => {};
    let alive = true;
    void getBackend().then(async (b) => {
      if (!alive) return;
      setBackend(b);
      if (b.kind === 'none') {
        setStatus('unconfigured');
        return;
      }
      try {
        const u = await b.getUser();
        // Versione vera: il server dice se l'accesso è configurato (segreti di Google presenti).
        if (!u && b.configured && !(await b.configured())) {
          setStatus('unconfigured');
          return;
        }
        await resolve(b, u);
      } catch {
        setStatus('offline');
      }
      off = b.onAuthChange((u) => {
        void resolve(b, u);
      });
    });
    return () => {
      alive = false;
      off();
    };
  }, [resolve]);

  const signIn = useCallback(
    async (next = '/') => {
      const b = backend ?? (await getBackend());
      await b.signInWithGoogle(next);
    },
    [backend],
  );

  const signOut = useCallback(async () => {
    const b = backend ?? (await getBackend());
    await b.signOut();
    await clearPersonalCaches();
    setUser(null);
    setRole(null);
    setSeppia(false);
    setStatus('guest');
  }, [backend]);

  const refreshRole = useCallback(async () => {
    if (backend && user) await resolve(backend, user);
  }, [backend, user, resolve]);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user,
      role,
      seppia,
      backend,
      signIn,
      signOut,
      refreshRole,
      can: (what) => {
        // Le ricette di Seppia: vale solo l'identità di chi ha riscattato il regalo, qualunque ruolo abbia.
        if (what === 'seppia') return seppia;
        if (!role) return false;
        if (what === 'diary' || what === 'propose') return true;
        // Il collaboratore corregge il diario di tutti; il catalogo ufficiale è solo dell'owner (lo impone il server).
        if (what === 'editDiary') return role === 'collaborator' || role === 'owner';
        return role === 'owner';
      },
    }),
    [status, user, role, seppia, backend, signIn, signOut, refreshRole],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth fuori da AuthProvider');
  return v;
}

export const ROLE_LABELS: Record<Role, string> = {
  member: 'Membro',
  collaborator: 'Collaboratore',
  owner: 'Proprietario',
};
