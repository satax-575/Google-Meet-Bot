'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { getFirebaseAuth } from './firebase';
import { api } from './api';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Firebase ID tokens expire after 1 hour. Refresh every 55 minutes. */
const TOKEN_REFRESH_INTERVAL_MS = 55 * 60 * 1000;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /** Get a fresh token and push it to the API client. */
  const refreshToken = async (firebaseUser: User) => {
    try {
      const token = await firebaseUser.getIdToken(/* forceRefresh */ true);
      api.setToken(token);
    } catch (err) {
      console.error('[auth] Token refresh failed:', err);
    }
  };

  /** Start a recurring timer that keeps the token fresh. */
  const startRefreshTimer = (firebaseUser: User) => {
    stopRefreshTimer();
    refreshTimerRef.current = setInterval(
      () => refreshToken(firebaseUser),
      TOKEN_REFRESH_INTERVAL_MS
    );
  };

  const stopRefreshTimer = () => {
    if (refreshTimerRef.current) {
      clearInterval(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(getFirebaseAuth(), async (firebaseUser) => {
      setUser(firebaseUser);

      if (firebaseUser) {
        // Always get a fresh token on sign-in / page load
        await refreshToken(firebaseUser);
        startRefreshTimer(firebaseUser);
      } else {
        api.setToken('');
        stopRefreshTimer();
      }

      setLoading(false);
    });

    return () => {
      unsubscribe();
      stopRefreshTimer();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signInWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(getFirebaseAuth(), provider);
  };

  const signOut = async () => {
    stopRefreshTimer();
    api.setToken('');
    await firebaseSignOut(getFirebaseAuth());
  };

  return (
    <AuthContext.Provider value={{ user, loading, signInWithGoogle, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
