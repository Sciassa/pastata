import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getBackend, type Backend, type Profile, type Role, type SessionUser } from '@/lib/backend';
import { startUnread, stopUnread } from './notifications';
import { adoptDeviceAccount, clearPersonalData } from './privacy';
import { flushPersonalSync, startPersonalSync, stopPersonalSync } from './sync';

/**
 * `user`: ha fatto l'accesso, quindi ha un account personale completo (diario, raccolte, amici). Non esistono più
 * account «non invitati»: il ruolo nel ricettario (`role`) è un'altra cosa e non c'entra con i dati personali.
 */
export type AuthStatus = 'loading' | 'guest' | 'user' | 'unconfigured' | 'offline';

type Permission = 'diary' | 'propose' | 'editRecipes' | 'deleteRecipes' | 'manageAccess' | 'settings' | 'seppia';

interface AuthValue {
  status: AuthStatus;
  user: SessionUser | null;
  /** Ruolo nel ricettario: serve solo per pannello, catalogo, impostazioni, dedica e storia. Mai per i dati personali. */
  role: Role | null;
  /** Il mio profilo; `username` è null finché non rispondo a «Come ti chiamiamo in cucina?». */
  profile: Profile | null;
  /** È la persona che ha ricevuto il regalo: l'unica che scrive «Le ricette di Seppia». Lo dice il server, non il ruolo. */
  seppia: boolean;
  backend: Backend | null;
  signIn: (next?: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Esce da tutti i dispositivi (dove il server lo permette) e pulisce questo. */
  signOutEverywhere: () => Promise<void>;
  /** Elimina l'account e pulisce questo dispositivo. */
  deleteAccount: () => Promise<void>;
  refreshRole: () => Promise<void>;
  updateProfile: (patch: Partial<Pick<Profile, 'username' | 'displayName' | 'avatar'>>) => Promise<Profile>;
  can: (what: Permission) => boolean;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [seppia, setSeppia] = useState(false);
  const [status, setStatus] = useState<AuthStatus>('loading');
  /** Ogni risoluzione ha un numero: se nel frattempo ne è partita un'altra (cambio di account), la vecchia si butta. */
  const turn = useRef(0);
  /** L'account i cui dati sono a schermo in questo momento. */
  const shown = useRef<string | null>(null);

  const resolve = useCallback(async (b: Backend, u: SessionUser | null, opts: { unread?: number; fresh?: boolean } = {}) => {
    const mine = ++turn.current;
    // L'account a schermo sta cambiando: niente di chi c'era prima deve restare visibile mentre arriva il nuovo.
    if (shown.current !== null && shown.current !== (u?.id ?? null)) {
      shown.current = null;
      setStatus('loading');
      setUser(null);
      setRole(null);
      setProfile(null);
      setSeppia(false);
    }
    // Prima di mostrare qualsiasi cosa: se su questo dispositivo ci sono dati di un altro account, spariscono.
    await adoptDeviceAccount(u?.id ?? null);
    if (mine !== turn.current) return;
    shown.current = u?.id ?? null;
    setUser(u);
    if (!u) {
      stopPersonalSync();
      stopUnread();
      setRole(null);
      setProfile(null);
      setSeppia(false);
      setStatus(b.kind === 'none' ? 'unconfigured' : 'guest');
      return;
    }
    try {
      // Un eventuale invito a un ruolo nel ricettario, legato all'email verificata, si accetta qui; non concede mai altro.
      const r = opts.fresh ? await b.myRole() : await b.claimInvite();
      const [p, s, unread] = await Promise.all([b.profile(), b.isSeppia().catch(() => false), opts.unread ?? b.unreadCount().catch(() => 0)]);
      if (mine !== turn.current) return;
      setRole(r);
      setProfile(p);
      setSeppia(s);
      setStatus('user');
      startUnread(b, unread);
      startPersonalSync(b, u.id);
    } catch {
      if (mine !== turn.current) return;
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
      off = b.onAuthChange((u) => {
        void resolve(b, u);
      });
      try {
        // Il numero dei non letti viaggia con il profilo: chiederlo per primo evita una seconda richiesta all'avvio.
        const unread = await b.unreadCount();
        const u = await b.getUser();
        // Versione vera: il server dice se l'accesso è configurato (segreti di Google presenti).
        if (!u && b.configured && !(await b.configured())) {
          setStatus('unconfigured');
          return;
        }
        if (alive) await resolve(b, u, { unread });
      } catch {
        setStatus('offline');
      }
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

  /** Dopo l'uscita (comunque sia avvenuta): via ogni dato personale dal dispositivo e dallo stato dell'app. */
  const leave = useCallback(async () => {
    turn.current++;
    shown.current = null;
    stopPersonalSync();
    stopUnread();
    await clearPersonalData();
    await adoptDeviceAccount(null);
    setUser(null);
    setRole(null);
    setProfile(null);
    setSeppia(false);
    setStatus('guest');
  }, []);

  const signOut = useCallback(async () => {
    const b = backend ?? (await getBackend());
    // Le ultime modifiche alla lista della spesa partono prima di chiudere la sessione.
    await flushPersonalSync().catch(() => undefined);
    await b.signOut();
    await leave();
  }, [backend, leave]);

  const signOutEverywhere = useCallback(async () => {
    const b = backend ?? (await getBackend());
    await flushPersonalSync().catch(() => undefined);
    if (b.signOutEverywhere) await b.signOutEverywhere();
    else await b.signOut();
    await leave();
  }, [backend, leave]);

  const deleteAccount = useCallback(async () => {
    const b = backend ?? (await getBackend());
    if (!b.deleteAccount) throw new Error('Non disponibile');
    // Niente salvataggi in volo verso un account che sta per sparire.
    stopPersonalSync();
    await b.deleteAccount();
    await leave();
  }, [backend, leave]);

  const refreshRole = useCallback(async () => {
    if (!backend) return;
    if (user) await resolve(backend, user, { fresh: true });
    else {
      // Da «il server non risponde»: si riparte da capo.
      try {
        await resolve(backend, await backend.getUser());
      } catch {
        setStatus('offline');
      }
    }
  }, [backend, user, resolve]);

  const updateProfile = useCallback<AuthValue['updateProfile']>(
    async (patch) => {
      const b = backend ?? (await getBackend());
      const next = await b.updateProfile(patch);
      setProfile(next);
      return next;
    },
    [backend],
  );

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user,
      role,
      profile,
      seppia,
      backend,
      signIn,
      signOut,
      signOutEverywhere,
      deleteAccount,
      refreshRole,
      updateProfile,
      can: (what) => {
        // Le ricette di Seppia: vale solo l'identità di chi ha riscattato il regalo, qualunque ruolo abbia.
        if (what === 'seppia') return seppia;
        // Diario e proposte sono di chiunque abbia un account.
        if (what === 'diary' || what === 'propose') return status === 'user';
        // Catalogo, pannello e impostazioni: solo chi gestisce il ricettario (lo impone il server).
        return role === 'owner';
      },
    }),
    [status, user, role, profile, seppia, backend, signIn, signOut, signOutEverywhere, deleteAccount, refreshRole, updateProfile],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth fuori da AuthProvider');
  return v;
}

/** Ruoli nel ricettario, senza genere: dicono che cosa si fa, non chi si è. */
export const ROLE_LABELS: Record<Role, string> = {
  member: 'Di casa',
  collaborator: 'Collaborazione',
  owner: 'Gestione',
};
