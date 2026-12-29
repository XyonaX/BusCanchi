import type {
  AgendaBookingDto,
  CancelRecurringSeriesResultDto,
  CourtDto,
  CreateCourtInput,
  CreateManualBookingInput,
  CreateOrganizationInput,
  CreatePricingRuleInput,
  CreateRecurringSeriesInput,
  CreateRecurringSeriesResultDto,
  CreateVenueInput,
  DeleteCourtResultDto,
  InviteVenueMemberInput,
  MercadoPagoOAuthDisconnectDto,
  MercadoPagoOAuthStatusDto,
  MercadoPagoOAuthUrlDto,
  MyVenueDto,
  OperatingHourDto,
  OrganizationDto,
  PricingRuleDto,
  PutOperatingHoursInput,
  RecurringSeriesDto,
  ReleaseBlockResultDto,
  SettleBookingBalanceInput,
  SettleBookingBalanceResultDto,
  UpdateBookingStatusInput,
  UpdateBookingStatusResultDto,
  UpdateCourtInput,
  UpdateVenueInput,
  UpdateVenueMemberRoleInput,
  VenueAgendaDto,
  VenueDto,
  VenueMemberDto,
  VenuePhotoDto,
} from '@canchi/shared';
import {
  ApiError,
  apiClient,
  getAccessToken,
  refreshAccessToken,
  type ApiErrorPayload,
} from './api-client';

export interface UploadVenuePhotoOptions {
  altText?: string;
  onProgress?: (percent: number) => void;
}

function parseXhrPayload<T>(status: number, responseText: string): T {
  let parsed: unknown;
  if (responseText) {
    try {
      parsed = JSON.parse(responseText) as unknown;
    } catch {
      parsed = undefined;
    }
  }

  if (status < 200 || status >= 300) {
    const errBody = (parsed as ApiErrorPayload | undefined)?.error;
    throw new ApiError(
      errBody?.message ?? `HTTP ${status} error`,
      status,
      errBody?.code ?? 'http_error',
      errBody?.details,
    );
  }

  if (parsed && typeof parsed === 'object' && 'data' in parsed) {
    return (parsed as { data: T }).data;
  }

  return parsed as T;
}

function sendPhotoUploadXhr(
  url: string,
  formData: FormData,
  token: string | null,
  onProgress?: (percent: number) => void,
): Promise<{ status: number; responseText: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Accept', 'application/json');
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
          onProgress(percent);
        }
      };
    }

    xhr.onload = () => {
      resolve({ status: xhr.status, responseText: xhr.responseText });
    };

    xhr.onerror = () => {
      reject(new ApiError('Error de red al subir la imagen. Intentá nuevamente.', 0, 'network'));
    };

    xhr.send(formData);
  });
}

export const b2bApi = {
  listMyOrganizations(signal?: AbortSignal): Promise<OrganizationDto[]> {
    return apiClient.get<OrganizationDto[]>('/organizations/mine', { signal });
  },

  createOrganization(input: CreateOrganizationInput): Promise<OrganizationDto> {
    return apiClient.post<OrganizationDto>('/organizations', input);
  },

  listMyVenues(signal?: AbortSignal): Promise<MyVenueDto[]> {
    return apiClient.get<MyVenueDto[]>('/venues/mine', { signal });
  },

  createVenue(input: CreateVenueInput): Promise<VenueDto> {
    return apiClient.post<VenueDto>('/venues', input);
  },

  updateVenue(venueId: string, input: UpdateVenueInput): Promise<VenueDto> {
    return apiClient.patch<VenueDto>(`/venues/${encodeURIComponent(venueId)}`, input);
  },

  listVenueCourts(venueId: string, signal?: AbortSignal): Promise<CourtDto[]> {
    return apiClient.get<CourtDto[]>(`/venues/${encodeURIComponent(venueId)}/courts`, { signal });
  },

  createCourt(venueId: string, input: CreateCourtInput): Promise<CourtDto> {
    return apiClient.post<CourtDto>(`/venues/${encodeURIComponent(venueId)}/courts`, input);
  },

  updateCourt(courtId: string, input: UpdateCourtInput): Promise<CourtDto> {
    return apiClient.patch<CourtDto>(`/courts/${encodeURIComponent(courtId)}`, input);
  },

  deleteCourt(courtId: string): Promise<DeleteCourtResultDto> {
    return apiClient.delete<DeleteCourtResultDto>(`/courts/${encodeURIComponent(courtId)}`);
  },

  listVenuePhotos(venueId: string, signal?: AbortSignal): Promise<VenuePhotoDto[]> {
    return apiClient.get<VenuePhotoDto[]>(`/venues/${encodeURIComponent(venueId)}/photos`, {
      signal,
    });
  },

  async uploadVenuePhoto(
    venueId: string,
    file: File,
    options: UploadVenuePhotoOptions = {},
  ): Promise<VenuePhotoDto> {
    const formData = new FormData();
    formData.append('file', file);
    if (options.altText?.trim()) {
      formData.append('altText', options.altText.trim());
    }

    const endpoint = `/venues/${encodeURIComponent(venueId)}/photos`;

    if (options.onProgress && typeof XMLHttpRequest !== 'undefined') {
      const apiUrl = `/api/v1${endpoint}`;
      let result = await sendPhotoUploadXhr(apiUrl, formData, getAccessToken(), options.onProgress);

      if (result.status === 401) {
        const nextToken = await refreshAccessToken();
        if (nextToken) {
          result = await sendPhotoUploadXhr(apiUrl, formData, nextToken, options.onProgress);
        }
      }

      return parseXhrPayload<VenuePhotoDto>(result.status, result.responseText);
    }

    return apiClient.post<VenuePhotoDto>(endpoint, formData);
  },

  reorderVenuePhotos(venueId: string, photoIds: string[]): Promise<VenuePhotoDto[]> {
    return apiClient.patch<VenuePhotoDto[]>(
      `/venues/${encodeURIComponent(venueId)}/photos/reorder`,
      { photoIds },
    );
  },

  deleteVenuePhoto(venueId: string, photoId: string): Promise<{ deleted: true }> {
    return apiClient.delete<{ deleted: true }>(
      `/venues/${encodeURIComponent(venueId)}/photos/${encodeURIComponent(photoId)}`,
    );
  },

  getVenueHours(venueId: string, signal?: AbortSignal): Promise<OperatingHourDto[]> {
    return apiClient.get<OperatingHourDto[]>(`/venues/${encodeURIComponent(venueId)}/hours`, {
      signal,
    });
  },

  putVenueHours(venueId: string, input: PutOperatingHoursInput): Promise<OperatingHourDto[]> {
    return apiClient.put<OperatingHourDto[]>(`/venues/${encodeURIComponent(venueId)}/hours`, input);
  },

  listCourtPricingRules(courtId: string, signal?: AbortSignal): Promise<PricingRuleDto[]> {
    return apiClient.get<PricingRuleDto[]>(`/courts/${encodeURIComponent(courtId)}/pricing-rules`, {
      signal,
    });
  },

  createCourtPricingRule(courtId: string, input: CreatePricingRuleInput): Promise<PricingRuleDto> {
    return apiClient.post<PricingRuleDto>(
      `/courts/${encodeURIComponent(courtId)}/pricing-rules`,
      input,
    );
  },

  deletePricingRule(ruleId: string): Promise<{ deleted: true; ruleId: string }> {
    return apiClient.delete<{ deleted: true; ruleId: string }>(
      `/pricing-rules/${encodeURIComponent(ruleId)}`,
    );
  },

  getVenueAgenda(
    venueId: string,
    query: { date?: string; from?: string; to?: string; courtId?: string },
    signal?: AbortSignal,
  ): Promise<VenueAgendaDto> {
    const params = new URLSearchParams();
    if (query.date) {
      params.set('date', query.date);
    } else {
      if (query.from) params.set('from', query.from);
      if (query.to) params.set('to', query.to);
    }
    if (query.courtId) {
      params.set('courtId', query.courtId);
    }
    const qs = params.toString();
    return apiClient.get<VenueAgendaDto>(
      `/venues/${encodeURIComponent(venueId)}/agenda${qs ? `?${qs}` : ''}`,
      { signal },
    );
  },

  createManualBooking(venueId: string, input: CreateManualBookingInput): Promise<AgendaBookingDto> {
    return apiClient.post<AgendaBookingDto>(
      `/venues/${encodeURIComponent(venueId)}/bookings/manual`,
      input,
    );
  },

  releaseBlock(venueId: string, bookingId: string): Promise<ReleaseBlockResultDto> {
    return apiClient.delete<ReleaseBlockResultDto>(
      `/venues/${encodeURIComponent(venueId)}/bookings/${encodeURIComponent(bookingId)}/block`,
    );
  },

  updateBookingStatus(
    venueId: string,
    bookingId: string,
    input: UpdateBookingStatusInput,
  ): Promise<UpdateBookingStatusResultDto> {
    return apiClient.patch<UpdateBookingStatusResultDto>(
      `/venues/${encodeURIComponent(venueId)}/bookings/${encodeURIComponent(bookingId)}/status`,
      input,
    );
  },

  settleBookingBalance(
    venueId: string,
    bookingId: string,
    input: SettleBookingBalanceInput,
  ): Promise<SettleBookingBalanceResultDto> {
    return apiClient.post<SettleBookingBalanceResultDto>(
      `/venues/${encodeURIComponent(venueId)}/bookings/${encodeURIComponent(bookingId)}/settle`,
      input,
    );
  },

  listVenueMembers(venueId: string, signal?: AbortSignal): Promise<VenueMemberDto[]> {
    return apiClient.get<VenueMemberDto[]>(`/venues/${encodeURIComponent(venueId)}/members`, {
      signal,
    });
  },

  inviteVenueMember(venueId: string, input: InviteVenueMemberInput): Promise<VenueMemberDto> {
    return apiClient.post<VenueMemberDto>(`/venues/${encodeURIComponent(venueId)}/members`, input);
  },

  updateVenueMemberRole(
    venueId: string,
    memberId: string,
    input: UpdateVenueMemberRoleInput,
  ): Promise<VenueMemberDto> {
    return apiClient.patch<VenueMemberDto>(
      `/venues/${encodeURIComponent(venueId)}/members/${encodeURIComponent(memberId)}`,
      input,
    );
  },

  removeVenueMember(venueId: string, memberId: string): Promise<{ id: string; removed: true }> {
    return apiClient.delete<{ id: string; removed: true }>(
      `/venues/${encodeURIComponent(venueId)}/members/${encodeURIComponent(memberId)}`,
    );
  },

  listRecurringSeries(venueId: string, signal?: AbortSignal): Promise<RecurringSeriesDto[]> {
    return apiClient.get<RecurringSeriesDto[]>(
      `/venues/${encodeURIComponent(venueId)}/recurring-series`,
      { signal },
    );
  },

  createRecurringSeries(
    venueId: string,
    input: CreateRecurringSeriesInput,
  ): Promise<CreateRecurringSeriesResultDto> {
    return apiClient.post<CreateRecurringSeriesResultDto>(
      `/venues/${encodeURIComponent(venueId)}/recurring-series`,
      input,
    );
  },

  cancelRecurringSeries(seriesId: string): Promise<CancelRecurringSeriesResultDto> {
    return apiClient.delete<CancelRecurringSeriesResultDto>(
      `/recurring-series/${encodeURIComponent(seriesId)}`,
    );
  },

  getOrganizationMpOAuthStatus(
    organizationId: string,
    signal?: AbortSignal,
  ): Promise<MercadoPagoOAuthStatusDto> {
    return apiClient.get<MercadoPagoOAuthStatusDto>(
      `/organizations/${encodeURIComponent(organizationId)}/mercadopago/status`,
      { signal },
    );
  },

  createOrganizationMpOAuthUrl(
    organizationId: string,
    returnPath = '/gestion/sedes',
  ): Promise<MercadoPagoOAuthUrlDto> {
    return apiClient.post<MercadoPagoOAuthUrlDto>(
      `/organizations/${encodeURIComponent(organizationId)}/mercadopago/oauth-url`,
      { returnPath },
    );
  },

  disconnectOrganizationMpOAuth(organizationId: string): Promise<MercadoPagoOAuthDisconnectDto> {
    return apiClient.delete<MercadoPagoOAuthDisconnectDto>(
      `/organizations/${encodeURIComponent(organizationId)}/mercadopago`,
    );
  },
};
