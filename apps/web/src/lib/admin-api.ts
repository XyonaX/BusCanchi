import type {
  AdminAuditLogItemDto,
  AdminVenueModerationDto,
  PaginatedResponse,
  UpdateVenueModerationStatusInput,
  VenueModerationResultDto,
  VenueStatus,
} from '@canchi/shared';
import { ApiError, apiClient, getAccessToken, refreshAccessToken } from './api-client';

async function fetchPaginatedWithAuth<T>(
  path: string,
  signal?: AbortSignal,
  retried = false,
): Promise<PaginatedResponse<T>> {
  const token = getAccessToken();
  const headers: HeadersInit = { Accept: 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`/api/v1${path}`, {
    method: 'GET',
    credentials: 'include',
    headers,
    signal,
  });

  if (response.status === 401 && !retried) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      return fetchPaginatedWithAuth<T>(path, signal, true);
    }
  }

  if (!response.ok) {
    let code = 'http_error';
    let message = `HTTP ${response.status} error`;
    try {
      const payload = (await response.json()) as { error?: { code?: string; message?: string } };
      code = payload.error?.code ?? code;
      message = payload.error?.message ?? message;
    } catch {
      // ignore non-JSON body
    }
    throw new ApiError(message, response.status, code);
  }

  return (await response.json()) as PaginatedResponse<T>;
}

export interface ListAdminVenuesParams {
  status?: VenueStatus;
  q?: string;
  page?: number;
  limit?: number;
}

export interface ListAdminAuditLogsParams {
  entityType?: string;
  action?: string;
  venueId?: string;
  page?: number;
  limit?: number;
}

export const adminApi = {
  listVenues(
    params: ListAdminVenuesParams = {},
    signal?: AbortSignal,
  ): Promise<PaginatedResponse<AdminVenueModerationDto>> {
    const search = new URLSearchParams();
    if (params.status) search.set('status', params.status);
    if (params.q?.trim()) search.set('q', params.q.trim());
    search.set('page', String(params.page ?? 1));
    search.set('limit', String(params.limit ?? 15));

    return fetchPaginatedWithAuth<AdminVenueModerationDto>(
      `/admin/venues?${search.toString()}`,
      signal,
    );
  },

  updateVenueStatus(
    venueId: string,
    input: UpdateVenueModerationStatusInput,
  ): Promise<VenueModerationResultDto> {
    return apiClient.patch<VenueModerationResultDto>(
      `/admin/venues/${encodeURIComponent(venueId)}/status`,
      input,
    );
  },

  listAuditLogs(
    params: ListAdminAuditLogsParams = {},
    signal?: AbortSignal,
  ): Promise<PaginatedResponse<AdminAuditLogItemDto>> {
    const search = new URLSearchParams();
    if (params.entityType) search.set('entityType', params.entityType);
    if (params.action) search.set('action', params.action);
    if (params.venueId) search.set('venueId', params.venueId);
    search.set('page', String(params.page ?? 1));
    search.set('limit', String(params.limit ?? 20));

    return fetchPaginatedWithAuth<AdminAuditLogItemDto>(
      `/admin/audit-logs?${search.toString()}`,
      signal,
    );
  },
};
