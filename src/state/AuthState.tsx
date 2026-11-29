// who is signed in: the session (kept in the browser by supabase), their name, and whether they're the admin.
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { CONSENT_VERSION } from '@/lib/consent';
import { FAKE_BACKEND, supabase } from '@/lib/supabase';

type AuthUser = { id: string; email: string };

type AuthValue = {
  /** false until we know whether someone is signed in (the splash waits for this) */
  ready: boolean;
  user: AuthUser | null;
  displayName: string;
  isAdmin: boolean;
  /** each of these resolves to an error message to show, or null on success */
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string, name: string) => Promise<SignUpResult>;
  signOut: () => Promise<void>;
  setDisplayName: (name: string) => Promise<void>;
};

export type SignUpResult = { error: string | null; needsEmailConfirm?: boolean };

const Ctx = createContext<AuthValue | null>(null);

/** plain-words versions of the errors people can actually hit */
function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login')) return "that email or password doesn't look right";
  if (m.includes('already registered') || m.includes('already been registered')) return 'that email already has an account, try signing in';
  if (m.includes('password') && m.includes('characters')) return 'pick a longer password (at least 8 characters)';
  if (m.includes('rate limit') || m.includes('too many')) return 'too many tries, please wait a minute and try again';
  if (m.includes('email not confirmed')) return 'please confirm your email first, check your inbox';
  if (m.includes('invalid') && m.includes('email')) return "that email doesn't look right";
  if (m.includes('fetch') || m.includes('network')) return "can't reach mochicam right now, check your internet";
  return 'something went wrong, please try again';
}

const FAKE_USER: AuthUser = { id: 'e2e', email: 'e2e@mochicam.test' };
// the test build remembers "signed out" in localStorage so a reload keeps you signed out
const FAKE_OUT = 'mochicam-fake-signed-out';
const fakeSignedOut = () => {
  try {
    return localStorage.getItem(FAKE_OUT) === '1';
  } catch {
    return false;
  }
};
const setFakeSignedOut = (out: boolean) => {
  try {
    if (out) localStorage.setItem(FAKE_OUT, '1');
    else localStorage.removeItem(FAKE_OUT);
  } catch {
    // storage blocked: the fake just won't persist
  }
};

export function AuthProvider({ children }: { children: ReactNode }) {
  // the Playwright build starts out signed in as a fake test user; real builds start signed out until the session loads
  const [ready, setReady] = useState(FAKE_BACKEND);
  const [user, setUser] = useState<AuthUser | null>(FAKE_BACKEND && !fakeSignedOut() ? FAKE_USER : null);
  const [displayName, setName] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (FAKE_BACKEND) return;
    let alive = true;

    /** look up the profile + admin row for whoever the session belongs to */
    const load = async (session: Session | null) => {
      if (!session) {
        if (alive) {
          setUser(null);
          setName('');
          setIsAdmin(false);
        }
        return;
      }
      const id = session.user.id;
      const [profile, admin] = await Promise.all([
        supabase.from('profiles').select('display_name').eq('id', id).maybeSingle(),
        supabase.from('admins').select('user_id').eq('user_id', id).maybeSingle(),
      ]);
      if (!alive) return;
      setUser({ id, email: session.user.email ?? '' });
      setName(profile.data?.display_name ?? '');
      setIsAdmin(!!admin.data);
    };

    supabase.auth
      .getSession()
      .then(({ data }) => load(data.session))
      .catch(() => load(null))
      .finally(() => alive && setReady(true));

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return;
      // never await supabase calls inside this callback itself: do it on the next tick
      setTimeout(() => load(session).catch(() => {}), 0);
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    if (FAKE_BACKEND) {
      if (password === 'wrong-password') return friendly('Invalid login credentials');
      setFakeSignedOut(false);
      setUser({ ...FAKE_USER, email: email.trim() });
      return null;
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return error ? friendly(error.message) : null;
  }, []);

  const signUp = useCallback(async (email: string, password: string, name: string): Promise<SignUpResult> => {
    if (FAKE_BACKEND) {
      setFakeSignedOut(false);
      setName(name.trim());
      setUser({ ...FAKE_USER, email: email.trim() });
      return { error: null };
    }
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      // the database turns this into the profile (display name + which consent text they agreed to)
      options: { data: { display_name: name.trim(), consent_version: CONSENT_VERSION } },
    });
    if (error) return { error: friendly(error.message) };
    // when the project asks people to confirm their email, there's no session until they click the link
    return { error: null, needsEmailConfirm: !data.session };
  }, []);

  const signOut = useCallback(async () => {
    if (FAKE_BACKEND) {
      setFakeSignedOut(true);
      setUser(null);
      setName('');
      return;
    }
    await supabase.auth.signOut();
  }, []);

  const setDisplayName = useCallback(
    async (next: string) => {
      setName(next);
      if (FAKE_BACKEND || !user) return;
      await supabase.from('profiles').update({ display_name: next.slice(0, 40) }).eq('id', user.id);
    },
    [user],
  );

  const value = useMemo(
    () => ({ ready, user, displayName, isAdmin, signIn, signUp, signOut, setDisplayName }),
    [ready, user, displayName, isAdmin, signIn, signUp, signOut, setDisplayName],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
