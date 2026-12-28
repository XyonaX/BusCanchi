import type {
  AuthSessionDto,
  BookingSummaryDto,
  CancelBookingResultDto,
  CheckoutPreferenceDto,
  CreateBookingHoldInput,
  ForgotPasswordInput,
  LoginInput,
  PublicUserDto,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  UpdateProfileInput,
  VerifyEmailInput,
} from '@canchi/shared';

export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(message: string, status: number, code = 'api_error', details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipAuthRefresh?: boolean;
  /** Internal flag preventing infinite retry loops on 401. */
  _retried?: boolean;
}

type UnauthorizedCallback = () => void;

const API_V1_PREFIX = '/api/v1';

// In-memory JWT storage ONLY (never localStorage, sessionStorage, or document.cookie).
let accessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;
let onUnauthorizedCallback: UnauthorizedCallback | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function clearAccessToken(): void {
  accessToken = null;
}

export function setOnUnauthorized(callback: UnauthorizedCallback | null): void {
  onUnauthorizedCallback = callback;
}

function resolveApiPath(path: string): string {
  if (path.startsWith('/api/')) {
    return path;
  }
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_V1_PREFIX}${normalized}`;
}

function isAuthPublicEndpoint(path: string): boolean {
  const resolved = resolveApiPath(path);
  return (
    resolved === '/api/v1/auth/login' ||
    resolved === '/api/v1/auth/register' ||
    resolved === '/api/v1/auth/refresh' ||
    resolved === '/api/v1/auth/logout' ||
    resolved === '/api/v1/auth/verify-email' ||
    resolved === '/api/v1/auth/resend-verification' ||
    resolved === '/api/v1/auth/forgot-password' ||
    resolved === '/api/v1/auth/reset-password'
  );
}

async function parseJsonSafely(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export async function parseApiResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) {
    return undefined as T;
  }

  const payload = await parseJsonSafely(response);

  if (!response.ok) {
    const errBody = (payload as ApiErrorPayload | undefined)?.error;
    const message = errBody?.message ?? `HTTP ${response.status} error`;
    const code = errBody?.code ?? 'http_error';
    throw new ApiError(message, response.status, code, errBody?.details);
  }

  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as { data: T }).data;
  }

  return payload as T;
}

async function performRefreshRequest(): Promise<string | null> {
  try {
    const response = await fetch(`${API_V1_PREFIX}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      clearAccessToken();
      return null;
    }

    const data = await parseApiResponse<{ accessToken: string; expiresIn: number }>(response);
    if (!data?.accessToken) {
      clearAccessToken();
      return null;
    }

    setAccessToken(data.accessToken);
    return data.accessToken;
  } catch {
    clearAccessToken();
    return null;
  }
}

/**
 * Shared single-flight refresh queue. Concurrent 401 responses await the exact
 * same POST /api/v1/auth/refresh promise instead of triggering token reuse detection.
 */
export function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = performRefreshRequest().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

function buildRequestInit(options: ApiRequestOptions, token: string | null): RequestInit {
  const { body, headers, skipAuthRefresh: _skip, _retried: _retried, ...rest } = options;
  const mergedHeaders = new Headers(headers);

  if (!mergedHeaders.has('Accept')) {
    mergedHeaders.set('Accept', 'application/json');
  }

  let serializedBody: BodyInit | undefined;
  if (body !== undefined) {
    if (
      typeof body === 'string' ||
      body instanceof FormData ||
      body instanceof URLSearchParams ||
      body instanceof Blob
    ) {
      serializedBody = body;
    } else {
      if (!mergedHeaders.has('Content-Type')) {
        mergedHeaders.set('Content-Type', 'application/json');
      }
      serializedBody = JSON.stringify(body);
    }
  }

  if (token && !mergedHeaders.has('Authorization')) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }

  return {
    ...rest,
    credentials: 'include',
    headers: mergedHeaders,
    body: serializedBody,
  };
}

export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const url = resolveApiPath(path);
  const requestInit = buildRequestInit(options, accessToken);
  const response = await fetch(url, requestInit);

  const canRefresh =
    response.status === 401 &&
    !options.skipAuthRefresh &&
    !options._retried &&
    !isAuthPublicEndpoint(url);

  if (canRefresh) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      return apiFetch<T>(path, {
        ...options,
        _retried: true,
      });
    }

    clearAccessToken();
    onUnauthorizedCallback?.();
    return parseApiResponse<T>(response);
  }

  return parseApiResponse<T>(response);
}

export const apiClient = {
  get<T>(path: string, options?: Omit<ApiRequestOptions, 'method' | 'body'>): Promise<T> {
    return apiFetch<T>(path, { ...options, method: 'GET' });
  },

  post<T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ): Promise<T> {
    return apiFetch<T>(path, { ...options, method: 'POST', body });
  },

  patch<T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ): Promise<T> {
    return apiFetch<T>(path, { ...options, method: 'PATCH', body });
  },

  put<T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ): Promise<T> {
    return apiFetch<T>(path, { ...options, method: 'PUT', body });
  },

  delete<T>(path: string, options?: Omit<ApiRequestOptions, 'method'>): Promise<T> {
    return apiFetch<T>(path, { ...options, method: 'DELETE' });
  },
};

export const authApi = {
  async login(input: LoginInput): Promise<AuthSessionDto> {
    const session = await apiClient.post<AuthSessionDto>('/auth/login', input, {
      skipAuthRefresh: true,
    });
    setAccessToken(session.accessToken);
    return session;
  },

  register(input: RegisterInput): Promise<{ user: PublicUserDto; verificationRequired: true }> {
    return apiClient.post<{ user: PublicUserDto; verificationRequired: true }>(
      '/auth/register',
      input,
      { skipAuthRefresh: true },
    );
  },

  async refresh(): Promise<{ accessToken: string; expiresIn: number }> {
    const result = await apiClient.post<{ accessToken: string; expiresIn: number }>(
      '/auth/refresh',
      undefined,
      { skipAuthRefresh: true },
    );
    setAccessToken(result.accessToken);
    return result;
  },

  async logout(): Promise<void> {
    try {
      await apiClient.post<void>('/auth/logout', undefined, { skipAuthRefresh: true });
    } finally {
      clearAccessToken();
    }
  },

  me(): Promise<{ user: PublicUserDto }> {
    return apiClient.get<{ user: PublicUserDto }>('/auth/me');
  },

  updateProfile(input: UpdateProfileInput): Promise<{ user: PublicUserDto }> {
    return apiClient.patch<{ user: PublicUserDto }>('/auth/me', input);
  },

  resendVerification(input: ResendVerificationInput): Promise<{ sent: true; message: string }> {
    return apiClient.post<{ sent: true; message: string }>('/auth/resend-verification', input, {
      skipAuthRefresh: true,
    });
  },

  verifyEmail(input: VerifyEmailInput): Promise<{ user: PublicUserDto; verified: true }> {
    return apiClient.post<{ user: PublicUserDto; verified: true }>('/auth/verify-email', input, {
      skipAuthRefresh: true,
    });
  },

  forgotPassword(input: ForgotPasswordInput): Promise<{ sent: true; message: string }> {
    return apiClient.post<{ sent: true; message: string }>('/auth/forgot-password', input, {
      skipAuthRefresh: true,
    });
  },

  resetPassword(input: ResetPasswordInput): Promise<{ reset: true; message: string }> {
    return apiClient.post<{ reset: true; message: string }>('/auth/reset-password', input, {
      skipAuthRefresh: true,
    });
  },
};

export const bookingsApi = {
  createHold(input: CreateBookingHoldInput): Promise<BookingSummaryDto> {
    return apiClient.post<BookingSummaryDto>('/bookings/hold', input);
  },

  getById(bookingId: string, signal?: AbortSignal): Promise<BookingSummaryDto> {
    return apiClient.get<BookingSummaryDto>(`/bookings/${encodeURIComponent(bookingId)}`, {
      signal,
    });
  },

  cancel(bookingId: string, reason?: string): Promise<CancelBookingResultDto> {
    return apiClient.post<CancelBookingResultDto>(
      `/bookings/${encodeURIComponent(bookingId)}/cancel`,
      reason ? { reason } : {},
    );
  },
};

export const paymentsApi = {
  createCheckoutPreference(bookingId: string): Promise<CheckoutPreferenceDto> {
    return apiClient.post<CheckoutPreferenceDto>('/payments/checkout-preference', { bookingId });
  },
};
