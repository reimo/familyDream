import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthResponse, Body, ChildSettings, Family, User } from '@familydream/schemas';
import { api, session } from './api';

type Status = 'loading' | 'signedOut' | 'signedIn';
interface AuthState {
  status: Status;
  user: User | null;
  family: Family | null;
  /** child's settings (visible features etc.); null for parents */
  settings: ChildSettings | null;
  isParent: boolean;
  signInParent: (email: string, password: string) => Promise<void>;
  signInPin: (familyCode: string, userId: string, pin: string) => Promise<void>;
  /** create a family + first parent and sign in; sets `justSignedUp` so the app shows family setup */
  signUp: (input: Body<'signup'>) => Promise<void>;
  justSignedUp: boolean;
  finishSetup: () => void;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<void>;
}
const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [family, setFamily] = useState<Family | null>(null);
  const [settings, setSettings] = useState<ChildSettings | null>(null);
  const [justSignedUp, setJustSignedUp] = useState(false);

  const clear = useCallback(() => {
    setUser(null); setFamily(null); setSettings(null); setJustSignedUp(false); setStatus('signedOut'); qc.clear();
  }, [qc]);

  const refreshMe = useCallback(async () => {
    try {
      const me = await api.call('me');
      setUser(me.user); setFamily(me.family); setSettings(me.settings); setStatus('signedIn');
    } catch {
      await session.save(null, null);
      clear();
    }
  }, [clear]);

  useEffect(() => {
    session.onSignedOut = clear;
    session.load().then(() => (session.accessToken ? refreshMe() : setStatus('signedOut')));
  }, [clear, refreshMe]);

  const accept = useCallback(async (r: AuthResponse) => {
    await session.save(r.accessToken, r.refreshToken);
    qc.clear();
    await refreshMe();
  }, [qc, refreshMe]);

  const value = useMemo<AuthState>(() => ({
    status, user, family, settings, isParent: user?.role === 'PARENT',
    signInParent: async (email, password) => accept(await api.call('login', { body: { email, password } })),
    signInPin: async (familyCode, userId, pin) => accept(await api.call('pinLogin', { body: { familyCode, userId, pin } })),
    signUp: async (input) => {
      const r = await api.call('signup', { body: input });
      setJustSignedUp(true);
      await accept(r);
    },
    justSignedUp,
    finishSetup: () => setJustSignedUp(false),
    signOut: async () => {
      const rt = session.refreshToken;
      if (rt) await api.call('logout', { body: { refreshToken: rt } }).catch(() => {});
      await session.save(null, null);
      clear();
    },
    refreshMe,
  }), [status, user, family, settings, justSignedUp, accept, clear, refreshMe]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}

/** true if the signed-in member may see a game feature (parents see all) */
export function useFeature(f: ChildSettings['visibleFeatures'][number]): boolean {
  const { isParent, settings } = useAuth();
  return isParent || !settings || settings.visibleFeatures.includes(f);
}
