import {
  BookingStatus,
  DEFAULT_MAX_PLAYERS_BY_SPORT,
  MAX_ALLOWED_PLAYERS_BY_SPORT,
  type CreateOpenMatchInput,
  type JoinOpenMatchInput,
  type JoinOpenMatchResultDto,
  type LeaveOpenMatchResultDto,
  type ListOpenMatchesQuery,
  type OpenMatchDto,
  type OpenMatchParticipantDto,
  type PaginatedResponse,
} from '@canchi/shared';
import { AppError } from '../../shared/errors/app-error';
import { buildPaginatedResponse } from '../../shared/pagination/pagination';
import type {
  OpenMatchesRepository,
  OpenMatchParticipantRecord,
  OpenMatchWithDetailsRecord,
} from './open-matches.repository';

function toParticipantDto(p: OpenMatchParticipantRecord): OpenMatchParticipantDto {
  return {
    id: p.id,
    userId: p.userId,
    displayName: p.displayName,
    isHost: p.isHost,
    shareAmountCents: p.shareAmountCents,
    paidShareCents: p.paidShareCents,
    status: p.status,
    joinedAt: p.joinedAt.toISOString(),
  };
}

function toOpenMatchDto(record: OpenMatchWithDetailsRecord): OpenMatchDto {
  const participants = record.participants.map(toParticipantDto);
  const currentPlayersCount = participants.length;
  const spotsRemaining = Math.max(0, record.maxPlayers - currentPlayersCount);

  return {
    id: record.id,
    bookingId: record.bookingId,
    bookingCode: record.bookingCode,
    venueId: record.venueId,
    venueName: record.venueName,
    venueSlug: record.venueSlug,
    venueAddress: record.venueAddress,
    venueCity: record.venueCity,
    venueProvince: record.venueProvince,
    courtId: record.courtId,
    courtName: record.courtName,
    sport: record.sport,
    startsAt: record.startsAt.toISOString(),
    endsAt: record.endsAt.toISOString(),
    hostUserId: record.hostUserId,
    hostDisplayName: record.hostDisplayName,
    skillLevel: record.skillLevel,
    title: record.title,
    notes: record.notes,
    maxPlayers: record.maxPlayers,
    currentPlayersCount,
    spotsRemaining,
    totalBookingPriceCents: record.totalBookingPriceCents,
    pricePerPlayerCents: record.pricePerPlayerCents,
    status: record.status,
    participants,
    createdAt: record.createdAt.toISOString(),
  };
}

export class OpenMatchesService {
  private readonly repo: OpenMatchesRepository;
  private readonly nowProvider: () => Date;

  constructor(repo: OpenMatchesRepository, nowProvider: () => Date = () => new Date()) {
    this.repo = repo;
    this.nowProvider = nowProvider;
  }

  async createOpenMatch(
    bookingId: string,
    userId: string,
    input: CreateOpenMatchInput,
  ): Promise<OpenMatchDto> {
    const booking = await this.repo.findBookingForOpenMatch(bookingId);
    if (!booking) {
      throw AppError.notFound('Booking not found', 'booking_not_found');
    }

    if (booking.playerId !== userId) {
      throw AppError.forbidden(
        'Only the booking owner can open spots for this match',
        'booking_forbidden',
      );
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      throw AppError.conflict(
        'Only CONFIRMED bookings can be published as open matches',
        { status: booking.status },
        'booking_not_confirmed',
      );
    }

    const now = this.nowProvider();
    if (booking.startsAt.getTime() <= now.getTime()) {
      throw AppError.badRequest(
        'Cannot open a match for a booking that has already started',
        undefined,
        'booking_already_started',
      );
    }

    if (booking.existingOpenMatchId) {
      throw AppError.conflict(
        'An open match already exists for this booking',
        undefined,
        'open_match_already_exists',
      );
    }

    const maxPlayers = input.maxPlayers ?? DEFAULT_MAX_PLAYERS_BY_SPORT[booking.sport];
    const maxAllowed = MAX_ALLOWED_PLAYERS_BY_SPORT[booking.sport];
    if (maxPlayers > maxAllowed) {
      throw AppError.badRequest(
        `maxPlayers for ${booking.sport} cannot exceed ${maxAllowed}`,
        { sport: booking.sport, maxAllowed },
        'invalid_max_players',
      );
    }

    const pricePerPlayerCents = Math.round(booking.totalPriceCents / maxPlayers);

    const created = await this.repo.createOpenMatchWithHost({
      bookingId: booking.id,
      hostUserId: userId,
      skillLevel: input.skillLevel,
      title: input.title ?? null,
      notes: input.notes ?? null,
      maxPlayers,
      pricePerPlayerCents,
    });

    return toOpenMatchDto(created);
  }

  async listOpenMatches(query: ListOpenMatchesQuery): Promise<PaginatedResponse<OpenMatchDto>> {
    const { items, total } = await this.repo.listOpenMatches(query, this.nowProvider());
    return buildPaginatedResponse(items.map(toOpenMatchDto), total, {
      page: query.page,
      limit: query.limit,
    });
  }

  async joinOpenMatch(
    matchId: string,
    userId: string,
    input: JoinOpenMatchInput,
  ): Promise<JoinOpenMatchResultDto> {
    const result = await this.repo.joinMatchAtomic({
      matchId,
      userId,
      payShareNow: input.payShareNow,
      now: this.nowProvider(),
    });

    return {
      match: toOpenMatchDto(result.match),
      participant: toParticipantDto(result.participant),
      proportionalShareCents: result.match.pricePerPlayerCents,
    };
  }

  async leaveOpenMatch(matchId: string, userId: string): Promise<LeaveOpenMatchResultDto> {
    const result = await this.repo.leaveMatchAtomic(matchId, userId, this.nowProvider());
    return {
      ...result,
      left: true,
    };
  }
}
