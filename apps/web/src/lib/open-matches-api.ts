import {
  ARGENTINA_TIMEZONE,
  OpenMatchStatus,
  SkillLevel,
  type CreateOpenMatchInput,
  type JoinOpenMatchInput,
  type JoinOpenMatchResultDto,
  type LeaveOpenMatchResultDto,
  type ListOpenMatchesQuery,
  type OpenMatchDto,
  type PaginatedResponse,
} from '@canchi/shared';
import type { BadgeVariant } from '@/components/ui';
import { ApiError, apiClient, getAccessToken } from './api-client';

const openMatchDateFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  weekday: 'short',
  day: '2-digit',
  month: 'short',
});

const openMatchTimeFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export const SKILL_LEVEL_LABELS: Record<SkillLevel, string> = {
  [SkillLevel.BEGINNER]: 'Principiante',
  [SkillLevel.INTERMEDIATE]: 'Intermedio',
  [SkillLevel.ADVANCED]: 'Avanzado',
  [SkillLevel.OPEN]: 'Nivel abierto',
};

export const SKILL_LEVEL_OPTIONS: readonly { value: SkillLevel; label: string }[] = [
  { value: SkillLevel.OPEN, label: SKILL_LEVEL_LABELS[SkillLevel.OPEN] },
  { value: SkillLevel.BEGINNER, label: SKILL_LEVEL_LABELS[SkillLevel.BEGINNER] },
  { value: SkillLevel.INTERMEDIATE, label: SKILL_LEVEL_LABELS[SkillLevel.INTERMEDIATE] },
  { value: SkillLevel.ADVANCED, label: SKILL_LEVEL_LABELS[SkillLevel.ADVANCED] },
] as const;

export const OPEN_MATCH_STATUS_META: Record<
  OpenMatchStatus,
  { label: string; variant: BadgeVariant }
> = {
  [OpenMatchStatus.OPEN]: { label: 'Abierto', variant: 'success' },
  [OpenMatchStatus.FULL]: { label: 'Completo', variant: 'info' },
  [OpenMatchStatus.CANCELLED]: { label: 'Cancelado', variant: 'neutral' },
  [OpenMatchStatus.COMPLETED]: { label: 'Finalizado', variant: 'neutral' },
};

export function formatOpenMatchDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '--';
  return openMatchDateFormatter.format(parsed);
}

export function formatOpenMatchTimeRange(startsAtIso: string, endsAtIso: string): string {
  const start = new Date(startsAtIso);
  const end = new Date(endsAtIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '--:--';
  return `${openMatchTimeFormatter.format(start)} – ${openMatchTimeFormatter.format(end)} hs`;
}

/**
 * Fetches paginated open matches preserving top-level `{ data, meta }`.
 * Uses raw `fetch` instead of `apiClient.get` because `apiClient.get` unwraps `.data`.
 */
export async function listOpenMatches(
  query: Partial<ListOpenMatchesQuery> = {},
  signal?: AbortSignal,
): Promise<PaginatedResponse<OpenMatchDto>> {
  const params = new URLSearchParams();
  if (query.sport) params.set('sport', query.sport);
  if (query.skillLevel) params.set('skillLevel', query.skillLevel);
  if (query.province?.trim()) params.set('province', query.province.trim());
  if (query.city?.trim()) params.set('city', query.city.trim());
  if (query.date?.trim()) params.set('date', query.date.trim());
  if (typeof query.onlyAvailable === 'boolean') {
    params.set('onlyAvailable', String(query.onlyAvailable));
  }
  params.set('page', String(query.page ?? 1));
  params.set('limit', String(query.limit ?? 12));

  const token = getAccessToken();
  const headers: HeadersInit = { Accept: 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`/api/v1/open-matches?${params.toString()}`, {
    method: 'GET',
    credentials: 'include',
    headers,
    signal,
  });

  if (!response.ok) {
    let code = 'http_error';
    let message = `HTTP ${response.status} error`;
    let details: unknown;
    try {
      const payload = (await response.json()) as {
        error?: { code?: string; message?: string; details?: unknown };
      };
      code = payload.error?.code ?? code;
      message = payload.error?.message ?? message;
      details = payload.error?.details;
    } catch {
      // ignore non-JSON body
    }
    throw new ApiError(message, response.status, code, details);
  }

  return (await response.json()) as PaginatedResponse<OpenMatchDto>;
}

export function createOpenMatch(
  bookingId: string,
  input: CreateOpenMatchInput,
): Promise<OpenMatchDto> {
  return apiClient.post<OpenMatchDto>(
    `/bookings/${encodeURIComponent(bookingId)}/open-match`,
    input,
  );
}

export function joinOpenMatch(
  matchId: string,
  input: Partial<JoinOpenMatchInput> = { payShareNow: true },
): Promise<JoinOpenMatchResultDto> {
  return apiClient.post<JoinOpenMatchResultDto>(
    `/open-matches/${encodeURIComponent(matchId)}/join`,
    { payShareNow: input.payShareNow ?? true },
  );
}

export function leaveOpenMatch(matchId: string): Promise<LeaveOpenMatchResultDto> {
  return apiClient.delete<LeaveOpenMatchResultDto>(
    `/open-matches/${encodeURIComponent(matchId)}/leave`,
  );
}
