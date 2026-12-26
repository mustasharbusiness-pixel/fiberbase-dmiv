import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, signOut, type User } from 'firebase/auth';
import { auth, googleProvider, testConnection } from '../lib/firebase';
import { ensureUserProfileAndAssets } from '../lib/dmexService';
import type { Profile } from '../types/dmex';

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    void testConnection();
    void getRedirectResult(auth).catch(() => {});

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError(null);
      if (!nextUser) {
        setProfile(null);
        setAuthReady(true);
        return;
      }
      try {
        const ensured = await ensureUserProfileAndAssets(nextUser);
        setProfile(ensured);
      } catch (err) {
        console.error('Failed to load user profile:', err);
        setAuthError('Unable to load your account profile. Please verify your account and try again.');
        setProfile(null);
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : 'Sign-in was cancelled or failed.';
      if (code === 'auth/popup-blocked' || code === 'auth/popup-closed-by-user' || msg.includes('popup')) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirErr) {
          const rMsg = redirErr instanceof Error ? redirErr.message : 'Redirect sign-in failed.';
          setAuthError(rMsg);
        }
      } else {
        setAuthError(msg);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const logOut = async () => {
    setAuthLoading(true);
    try {
      await signOut(auth);
      setProfile(null);
    } finally {
      setAuthLoading(false);
    }
  };

  const refreshProfile = async () => {
    if (!auth.currentUser) return;
    const ensured = await ensureUserProfileAndAssets(auth.currentUser);
    setProfile(ensured);
  };

  return (
    <AuthContext.Provider
      value={{ user, profile, authReady, authLoading, authError, signInWithGoogle, logOut, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
