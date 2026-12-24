'use client';

import type {
  AuthSessionDto,
  LoginInput,
  PublicUserDto,
  RegisterInput,
  ResendVerificationInput,
  VenueRole,
} from '@canchi/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  authApi,
  clearAccessToken,
  refreshAccessToken,
  setAccessToken,
  setOnUnauthorized,
} from './api-client';

export type AuthStatus = 'hydrating' | 'authenticated' | 'unauthenticated';

export interface UserVenueMembership {
  venueId: string;
  venueName: string;
  role: VenueRole;
}

export interface AuthContextValue {
  user: PublicUserDto | null;
  status: AuthStatus;
  isAuthenticated: boolean;
  isHydrating: boolean;
  venues: readonly UserVenueMembership[];
  login: (input: LoginInput) => Promise<AuthSessionDto>;
  register: (input: RegisterInput) => Promise<{ user: PublicUserDto; verificationRequired: true }>;
  logout: () => Promise<void>;
  resendVerification: (input: ResendVerificationInput) => Promise<{ sent: true; message: string }>;
  refreshSession: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  children: ReactNode;
  initialUser?: PublicUserDto | null;
  initialVenues?: readonly UserVenueMembership[];
  /** Allows disabling automatic silent refresh on mount in isolated tests. */
  skipInitialHydration?: boolean;
}

export function AuthProvider({
  children,
  initialUser = null,
  initialVenues = [],
  skipInitialHydration = false,
}: AuthProviderProps) {
  const [user, setUser] = useState<PublicUserDto | null>(initialUser);
  const [venues, setVenues] = useState<readonly UserVenueMembership[]>(initialVenues);
  const [status, setStatus] = useState<AuthStatus>(
    initialUser ? 'authenticated' : skipInitialHydration ? 'unauthenticated' : 'hydrating',
  );

  const clearSessionState = useCallback(() => {
    clearAccessToken();
    setUser(null);
    setVenues([]);
    setStatus('unauthenticated');
  }, []);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    const nextToken = await refreshAccessToken();
    if (!nextToken) {
      clearSessionState();
      return false;
    }

    try {
      const { user: meUser } = await authApi.me();
      setUser(meUser);
      setStatus('authenticated');
      return true;
    } catch {
      clearSessionState();
      return false;
    }
  }, [clearSessionState]);

  useEffect(() => {
    setOnUnauthorized(clearSessionState);
    return () => {
      setOnUnauthorized(null);
    };
  }, [clearSessionState]);

  const isMountedRef = useRef(true);
  const hydrationInFlightRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (skipInitialHydration || initialUser) {
      return;
    }

    // Share one hydration promise across React Strict Mode mount/remount cycles
    // so the rotating refresh_token cookie is never consumed twice on F5/reload.
    if (!hydrationInFlightRef.current) {
      hydrationInFlightRef.current = (async () => {
        const nextToken = await refreshAccessToken();

        if (!nextToken) {
          if (!isMountedRef.current) return;
          setUser(null);
          setVenues([]);
          setStatus('unauthenticated');
          return;
        }

        try {
          const { user: meUser } = await authApi.me();
          if (!isMountedRef.current) return;
          setUser(meUser);
          setStatus('authenticated');
        } catch {
          if (!isMountedRef.current) return;
          clearAccessToken();
          setUser(null);
          setVenues([]);
          setStatus('unauthenticated');
        }
      })();
    }
  }, [initialUser, skipInitialHydration]);

  const login = useCallback(async (input: LoginInput): Promise<AuthSessionDto> => {
    const session = await authApi.login(input);
    setAccessToken(session.accessToken);
    setUser(session.user);
    setStatus('authenticated');
    return session;
  }, []);

  const register = useCallback(
    async (input: RegisterInput): Promise<{ user: PublicUserDto; verificationRequired: true }> => {
      return authApi.register(input);
    },
    [],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await authApi.logout();
    } finally {
      clearSessionState();
    }
  }, [clearSessionState]);

  const resendVerification = useCallback(
    async (input: ResendVerificationInput): Promise<{ sent: true; message: string }> => {
      return authApi.resendVerification(input);
    },
    [],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      isAuthenticated: status === 'authenticated' && user !== null,
      isHydrating: status === 'hydrating',
      venues,
      login,
      register,
      logout,
      resendVerification,
      refreshSession,
    }),
    [user, status, venues, login, register, logout, resendVerification, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

/**
 * Optional auth hook for shared layout components that may render in isolated
 * unit tests without an AuthProvider wrapper.
 */
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
