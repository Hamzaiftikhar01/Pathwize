import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { Role, Season, StudiesTrack } from '../../shared/types.ts';
import { api, setFirebaseBearerToken, setSessionBearerToken } from './api.ts';
import { auth, googleAuthProvider } from './firebase.ts';

export interface MeUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

export interface MeProfile {
  userId: string;
  fullName: string;
  schemeId: string;
  intakeSeason: Season;
  intakeYear: number;
  preMedical: boolean;
  studiesTrack: StudiesTrack;
  programCode: string;
  programName: string;
  schemeCode: string;
  schemeVersion: number;
}

export interface MeData {
  user: MeUser;
  profile: MeProfile | null;
  needsOnboarding: boolean;
}

interface AuthContextValue {
  me: MeData | null;
  isLoading: boolean;
  refetchMe: () => Promise<void>;
  signInWithGoogle: () => Promise<MeData | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [firebaseReady, setFirebaseReady] = useState(false);

  useEffect(() => {
    if (!auth) {
      setFirebaseReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const token = await fbUser.getIdToken();
          setFirebaseBearerToken(token);
        } catch {
          setFirebaseBearerToken(null);
        }
      } else {
        setFirebaseBearerToken(null);
      }
      setFirebaseReady(true);
    });
    return () => unsub();
  }, []);

  const {
    data: me,
    isLoading,
    refetch,
  } = useQuery<MeData | null>({
    queryKey: ['me'],
    enabled: firebaseReady,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      try {
        const res = await api.get<{ data: MeData | null }>('/auth/session');
        return res.data.data;
      } catch {
        return null;
      }
    },
  });

  const refetchMe = useCallback(async () => {
    const res = await api.get<{ data: MeData | null }>('/auth/session');
    queryClient.setQueryData(['me'], res.data.data);
  }, [queryClient]);

  const signInWithGoogle = useCallback(async (): Promise<MeData | null> => {
    if (!auth) {
      throw new Error('Google Sign-In is not configured in this environment.');
    }
    const cred = await signInWithPopup(auth, googleAuthProvider);
    const token = await cred.user.getIdToken();
    setFirebaseBearerToken(token);
    const res = await api.get<{ data: MeData }>('/me');
    queryClient.setQueryData(['me'], res.data.data);
    return res.data.data;
  }, [queryClient]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore
    }
    if (auth) {
      try {
        await signOut(auth);
      } catch {
        // ignore
      }
    }
    setFirebaseBearerToken(null);
    setSessionBearerToken(null);
    queryClient.clear();
    queryClient.setQueryData(['me'], null);
  }, [queryClient]);

  return (
    <AuthContext.Provider
      value={{
        me: me ?? null,
        isLoading: !firebaseReady || isLoading,
        refetchMe,
        signInWithGoogle,
        logout,
      }}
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
