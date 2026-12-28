'use client';

import type {
  AuthSessionDto,
  LoginInput,
  MyVenueDto,
  PublicUserDto,
  RegisterInput,
  ResendVerificationInput,
  UpdateProfileInput,
  VenueRole,
  VenueStatus,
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
  getAccessToken,
  refreshAccessToken,
  setAccessToken,
  setOnUnauthorized,
} from './api-client';
import { clearOfflineBookingsCache, getOfflineCacheMeta } from './offline-bookings-cache';
import { notifyServiceWorkerClearUserCaches } from './pwa';

export type AuthStatus = 'hydrating' | 'authenticated' | 'unauthenticated';

export interface UserVenueMembership {
  venueId: string;
  venueName: string;
  role: VenueRole;
  status?: VenueStatus;
  organizationId?: string;
  organizationName?: string;
  slug?: string;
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
  updateProfile: (input: UpdateProfileInput) => Promise<PublicUserDto>;
  refreshSession: () => Promise<boolean>;
  refreshVenues: () => Promise<readonly UserVenueMembership[]>;
}

async function loadMyVenueMemberships(): Promise<readonly UserVenueMembership[]> {
  try {
    const token = getAccessToken();
    const headers: HeadersInit = { Accept: 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch('/api/v1/venues/mine', {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as { data?: MyVenueDto[] };
    const list = Array.isArray(payload?.data) ? payload.data : [];
    return list.map((venue) => ({
      venueId: venue.id,
      venueName: venue.name,
      role: venue.role,
      status: venue.status,
      organizationId: venue.organizationId,
      organizationName: venue.organizationName,
      slug: venue.slug,
    }));
  } catch {
    return [];
  }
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

  const refreshVenues = useCallback(async (): Promise<readonly UserVenueMembership[]> => {
    const memberships = await loadMyVenueMemberships();
    if (isMountedRef.current) {
      setVenues(memberships);
    }
    return memberships;
  }, []);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    const nextToken = await refreshAccessToken();
    if (!nextToken) {
      clearSessionState();
      return false;
    }

    try {
      const [{ user: meUser }, memberships] = await Promise.all([
        authApi.me(),
        loadMyVenueMemberships(),
      ]);
      setUser(meUser);
      setVenues(memberships);
      setStatus('authenticated');
      return true;
    } catch {
      clearSessionState();
      return false;
    }
  }, [clearSessionState]);

  useEffect(() => {
    setOnUnauthorized(() => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        void clearOfflineBookingsCache();
        notifyServiceWorkerClearUserCaches();
      }
      clearSessionState();
    });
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
          const [{ user: meUser }, memberships] = await Promise.all([
            authApi.me(),
            loadMyVenueMemberships(),
          ]);
          if (!isMountedRef.current) return;
          setUser(meUser);
          setVenues(memberships);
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
    const previousOwnerId = getOfflineCacheMeta().ownerUserId;
    if (previousOwnerId && previousOwnerId !== session.user.id) {
      void clearOfflineBookingsCache();
      notifyServiceWorkerClearUserCaches();
    }
    setAccessToken(session.accessToken);
    const memberships = await loadMyVenueMemberships();
    setUser(session.user);
    setVenues(memberships);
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
      void clearOfflineBookingsCache();
      notifyServiceWorkerClearUserCaches();
      clearSessionState();
    }
  }, [clearSessionState]);

  const resendVerification = useCallback(
    async (input: ResendVerificationInput): Promise<{ sent: true; message: string }> => {
      return authApi.resendVerification(input);
    },
    [],
  );

  const updateProfile = useCallback(async (input: UpdateProfileInput): Promise<PublicUserDto> => {
    const { user: updatedUser } = await authApi.updateProfile(input);
    if (isMountedRef.current) {
      setUser(updatedUser);
    }
    return updatedUser;
  }, []);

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
      updateProfile,
      refreshSession,
      refreshVenues,
    }),
    [
      user,
      status,
      venues,
      login,
      register,
      logout,
      resendVerification,
      updateProfile,
      refreshSession,
      refreshVenues,
    ],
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
