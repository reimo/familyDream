import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiRequestError, currencyInfo, type AuthResponse, type Body, type ChildSettings, type Family, type KidProfiles, type User } from '@familydream/schemas';
import { setCurrency } from '@familydream/ui';
import { api, isSignedOutError, session } from './api';
import { disablePush } from './push';
import { tokenStore } from './storage';

/** secret that lets kids on this device skip the family code; kept when someone signs out */
const DEVICE_KEY = 'fd.device';

/** offline = there is a stored session, but the server can't be reached to check it */
type Status = 'loading' | 'offline' | 'signedOut' | 'signedIn';
interface AuthState {
  status: Status;
  user: User | null;
  family: Family | null;
  /** child's settings (visible features etc.); null for parents */
  settings: ChildSettings | null;
  isParent: boolean;
  signInParent: (email: string, password: string) => Promise<void>;
  /** with no family code, this device's remembered family is used */
  signInPin: (familyCode: string | null, userId: string, pin: string) => Promise<void>;
  /** the family remembered on this device, or null when there is none (or a parent removed the device) */
  rememberedFamily: () => Promise<KidProfiles | null>;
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
      setCurrency(currencyInfo(me.family.currency)); // before the state change that renders the screens
      setUser(me.user); setFamily(me.family); setSettings(me.settings); setStatus('signedIn');
    } catch (e) {
      if (!isSignedOutError(e)) return setStatus((s) => (s === 'loading' ? 'offline' : s));
      await session.save(null, null);
      clear();
    }
  }, [clear]);

  useEffect(() => {
    session.onSignedOut = clear;
    session.load().then(() => (session.accessToken ? refreshMe() : setStatus('signedOut')));
  }, [clear, refreshMe]);

  useEffect(() => {
    if (status !== 'offline') return;
    const t = setInterval(() => void refreshMe(), 10_000);
    return () => clearInterval(t);
  }, [status, refreshMe]);

  const accept = useCallback(async (r: AuthResponse) => {
    await session.save(r.accessToken, r.refreshToken);
    qc.clear();
    await refreshMe();
  }, [qc, refreshMe]);

  const value = useMemo<AuthState>(() => ({
    status, user, family, settings, isParent: user?.role === 'PARENT',
    signInParent: async (email, password) => accept(await api.call('login', { body: { email, password } })),
    signInPin: async (familyCode, userId, pin) => {
      const deviceToken = familyCode ? null : await tokenStore.get(DEVICE_KEY);
      const r = await api.call('pinLogin', { body: { ...(familyCode ? { familyCode } : {}), ...(deviceToken ? { deviceToken } : {}), userId, pin } });
      if (r.deviceToken) await tokenStore.set(DEVICE_KEY, r.deviceToken);
      await accept(r);
    },
    rememberedFamily: async () => {
      const deviceToken = await tokenStore.get(DEVICE_KEY);
      if (!deviceToken) return null;
      try {
        return await api.call('deviceProfiles', { body: { deviceToken } });
      } catch (e) {
        // only forget the device when the server says so; a network hiccup shouldn't cost the kids their shortcut
        if (e instanceof ApiRequestError && e.status === 401) await tokenStore.set(DEVICE_KEY, null);
        return null;
      }
    },
    signUp: async (input) => {
      const r = await api.call('signup', { body: input });
      setJustSignedUp(true);
      await accept(r);
    },
    justSignedUp,
    finishSetup: () => setJustSignedUp(false),
    signOut: async () => {
      await disablePush().catch(() => {}); // while still signed in, so the server forgets this device too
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
