import { randomUUID } from 'node:crypto';
import {
  BookingStatus,
  OpenMatchParticipantStatus,
  OpenMatchStatus,
  VenueStatus,
  type ListOpenMatchesQuery,
  type SkillLevel,
  type SportType,
} from '@canchi/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';
import { AppError } from '../../shared/errors/app-error';

export interface BookingForOpenMatchRecord {
  id: string;
  code: string;
  playerId: string | null;
  playerFullName: string | null;
  status: BookingStatus;
  startsAt: Date;
  endsAt: Date;
  totalPriceCents: number;
  venueId: string;
  venueName: string;
  venueSlug: string;
  venueAddress: string;
  venueCity: string;
  venueProvince: string;
  venueStatus: VenueStatus;
  courtId: string;
  courtName: string;
  sport: SportType;
  existingOpenMatchId: string | null;
}

export interface OpenMatchParticipantRecord {
  id: string;
  userId: string;
  displayName: string;
  isHost: boolean;
  shareAmountCents: number;
  paidShareCents: number;
  status: OpenMatchParticipantStatus;
  joinedAt: Date;
}

export interface OpenMatchWithDetailsRecord {
  id: string;
  bookingId: string;
  bookingCode: string;
  venueId: string;
  venueName: string;
  venueSlug: string;
  venueAddress: string;
  venueCity: string;
  venueProvince: string;
  courtId: string;
  courtName: string;
  sport: SportType;
  startsAt: Date;
  endsAt: Date;
  hostUserId: string;
  hostDisplayName: string;
  skillLevel: SkillLevel;
  title: string | null;
  notes: string | null;
  maxPlayers: number;
  totalBookingPriceCents: number;
  pricePerPlayerCents: number;
  status: OpenMatchStatus;
  createdAt: Date;
  participants: OpenMatchParticipantRecord[];
}

export interface CreateOpenMatchRepoInput {
  bookingId: string;
  hostUserId: string;
  skillLevel: SkillLevel;
  title: string | null;
  notes: string | null;
  maxPlayers: number;
  pricePerPlayerCents: number;
}

export interface JoinMatchRepoInput {
  matchId: string;
  userId: string;
  payShareNow: boolean;
  now: Date;
}

export interface JoinMatchRepoResult {
  match: OpenMatchWithDetailsRecord;
  participant: OpenMatchParticipantRecord;
}

export interface LeaveMatchRepoResult {
  matchId: string;
  status: OpenMatchStatus;
  spotsRemaining: number;
}

export interface OpenMatchesRepository {
  findBookingForOpenMatch(bookingId: string): Promise<BookingForOpenMatchRecord | null>;
  createOpenMatchWithHost(input: CreateOpenMatchRepoInput): Promise<OpenMatchWithDetailsRecord>;
  listOpenMatches(
    query: ListOpenMatchesQuery,
    now: Date,
  ): Promise<{ items: OpenMatchWithDetailsRecord[]; total: number }>;
  findById(matchId: string): Promise<OpenMatchWithDetailsRecord | null>;
  joinMatchAtomic(input: JoinMatchRepoInput): Promise<JoinMatchRepoResult>;
  leaveMatchAtomic(matchId: string, userId: string, now: Date): Promise<LeaveMatchRepoResult>;
}

const MATCH_DETAILS_INCLUDE = {
  host: { select: { id: true, fullName: true } },
  booking: {
    select: {
      code: true,
      startsAt: true,
      endsAt: true,
      totalPriceCents: true,
      status: true,
      court: {
        select: {
          id: true,
          name: true,
          sport: true,
          venue: {
            select: {
              id: true,
              name: true,
              slug: true,
              address: true,
              city: true,
              province: true,
              status: true,
            },
          },
        },
      },
    },
  },
  participants: {
    where: { status: OpenMatchParticipantStatus.JOINED },
    orderBy: { joinedAt: 'asc' as const },
    include: {
      user: { select: { id: true, fullName: true } },
    },
  },
};

function mapMatchRow(row: {
  id: string;
  bookingId: string;
  hostUserId: string;
  skillLevel: string;
  title: string | null;
  notes: string | null;
  maxPlayers: number;
  pricePerPlayerCents: number;
  status: string;
  createdAt: Date;
  host: { id: string; fullName: string };
  booking: {
    code: string;
    startsAt: Date;
    endsAt: Date;
    totalPriceCents: number;
    court: {
      id: string;
      name: string;
      sport: string;
      venue: {
        id: string;
        name: string;
        slug: string;
        address: string;
        city: string;
        province: string;
      };
    };
  };
  participants: Array<{
    id: string;
    userId: string;
    isHost: boolean;
    shareAmountCents: number;
    paidShareCents: number;
    status: string;
    joinedAt: Date;
    user: { id: string; fullName: string };
  }>;
}): OpenMatchWithDetailsRecord {
  return {
    id: row.id,
    bookingId: row.bookingId,
    bookingCode: row.booking.code,
    venueId: row.booking.court.venue.id,
    venueName: row.booking.court.venue.name,
    venueSlug: row.booking.court.venue.slug,
    venueAddress: row.booking.court.venue.address,
    venueCity: row.booking.court.venue.city,
    venueProvince: row.booking.court.venue.province,
    courtId: row.booking.court.id,
    courtName: row.booking.court.name,
    sport: row.booking.court.sport as SportType,
    startsAt: row.booking.startsAt,
    endsAt: row.booking.endsAt,
    hostUserId: row.hostUserId,
    hostDisplayName: row.host.fullName,
    skillLevel: row.skillLevel as SkillLevel,
    title: row.title,
    notes: row.notes,
    maxPlayers: row.maxPlayers,
    totalBookingPriceCents: row.booking.totalPriceCents,
    pricePerPlayerCents: row.pricePerPlayerCents,
    status: row.status as OpenMatchStatus,
    createdAt: row.createdAt,
    participants: row.participants.map((p) => ({
      id: p.id,
      userId: p.userId,
      displayName: p.user.fullName,
      isHost: p.isHost,
      shareAmountCents: p.shareAmountCents,
      paidShareCents: p.paidShareCents,
      status: p.status as OpenMatchParticipantStatus,
      joinedAt: p.joinedAt,
    })),
  };
}

export class PrismaOpenMatchesRepository implements OpenMatchesRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient = getPrismaClient()) {
    this.prisma = prisma;
  }

  async findBookingForOpenMatch(bookingId: string): Promise<BookingForOpenMatchRecord | null> {
    const row = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        player: { select: { fullName: true } },
        openMatch: { select: { id: true } },
        court: {
          include: {
            venue: {
              select: {
                id: true,
                name: true,
                slug: true,
                address: true,
                city: true,
                province: true,
                status: true,
              },
            },
          },
        },
      },
    });

    if (!row) return null;

    return {
      id: row.id,
      code: row.code,
      playerId: row.playerId,
      playerFullName: row.player?.fullName ?? null,
      status: row.status as BookingStatus,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      totalPriceCents: row.totalPriceCents,
      venueId: row.court.venue.id,
      venueName: row.court.venue.name,
      venueSlug: row.court.venue.slug,
      venueAddress: row.court.venue.address,
      venueCity: row.court.venue.city,
      venueProvince: row.court.venue.province,
      venueStatus: row.court.venue.status as VenueStatus,
      courtId: row.court.id,
      courtName: row.court.name,
      sport: row.court.sport as SportType,
      existingOpenMatchId: row.openMatch?.id ?? null,
    };
  }

  async createOpenMatchWithHost(
    input: CreateOpenMatchRepoInput,
  ): Promise<OpenMatchWithDetailsRecord> {
    const created = await this.prisma.$transaction(async (tx) => {
      const match = await tx.openMatch.create({
        data: {
          bookingId: input.bookingId,
          hostUserId: input.hostUserId,
          skillLevel: input.skillLevel,
          title: input.title,
          notes: input.notes,
          maxPlayers: input.maxPlayers,
          pricePerPlayerCents: input.pricePerPlayerCents,
          status: OpenMatchStatus.OPEN,
        },
      });

      await tx.openMatchParticipant.create({
        data: {
          openMatchId: match.id,
          userId: input.hostUserId,
          isHost: true,
          shareAmountCents: input.pricePerPlayerCents,
          paidShareCents: input.pricePerPlayerCents,
          status: OpenMatchParticipantStatus.JOINED,
        },
      });

      return tx.openMatch.findUniqueOrThrow({
        where: { id: match.id },
        include: MATCH_DETAILS_INCLUDE,
      });
    });

    return mapMatchRow(created);
  }

  async listOpenMatches(
    query: ListOpenMatchesQuery,
    now: Date,
  ): Promise<{ items: OpenMatchWithDetailsRecord[]; total: number }> {
    const startsAtFilter: Prisma.DateTimeFilter = { gt: now };
    if (query.date) {
      const dayStart = new Date(`${query.date}T00:00:00-03:00`);
      const dayEnd = new Date(dayStart.getTime() + 86_400_000);
      startsAtFilter.gte = dayStart.getTime() > now.getTime() ? dayStart : now;
      startsAtFilter.lt = dayEnd;
    }

    const venueFilter: Prisma.VenueWhereInput = {
      status: VenueStatus.APPROVED,
      ...(query.province ? { province: { equals: query.province, mode: 'insensitive' } } : {}),
      ...(query.city ? { city: { equals: query.city, mode: 'insensitive' } } : {}),
    };

    const where: Prisma.OpenMatchWhereInput = {
      status: query.onlyAvailable
        ? OpenMatchStatus.OPEN
        : { in: [OpenMatchStatus.OPEN, OpenMatchStatus.FULL] },
      ...(query.skillLevel ? { skillLevel: query.skillLevel } : {}),
      booking: {
        status: BookingStatus.CONFIRMED,
        startsAt: startsAtFilter,
        court: {
          ...(query.sport ? { sport: query.sport } : {}),
          venue: venueFilter,
        },
      },
    };

    const [total, rows] = await Promise.all([
      this.prisma.openMatch.count({ where }),
      this.prisma.openMatch.findMany({
        where,
        include: MATCH_DETAILS_INCLUDE,
        orderBy: { booking: { startsAt: 'asc' } },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return { items: rows.map(mapMatchRow), total };
  }

  async findById(matchId: string): Promise<OpenMatchWithDetailsRecord | null> {
    const row = await this.prisma.openMatch.findUnique({
      where: { id: matchId },
      include: MATCH_DETAILS_INCLUDE,
    });
    return row ? mapMatchRow(row) : null;
  }

  async joinMatchAtomic(input: JoinMatchRepoInput): Promise<JoinMatchRepoResult> {
    return this.prisma.$transaction(async (tx) => {
      // Lock OpenMatch row to prevent oversubscription under concurrent join requests
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          status: string;
          maxPlayers: number;
          pricePerPlayerCents: number;
          bookingId: string;
        }>
      >(Prisma.sql`
        SELECT "id", "status", "maxPlayers", "pricePerPlayerCents", "bookingId"
        FROM "OpenMatch"
        WHERE "id" = ${input.matchId}::uuid
        FOR UPDATE
      `);

      const matchRow = locked[0];
      if (!matchRow) {
        throw AppError.notFound('Open match not found', 'open_match_not_found');
      }

      const booking = await tx.booking.findUnique({
        where: { id: matchRow.bookingId },
        select: { status: true, startsAt: true },
      });
      if (!booking || booking.status !== BookingStatus.CONFIRMED) {
        throw AppError.conflict(
          'Associated booking is no longer active',
          undefined,
          'match_unavailable',
        );
      }
      if (booking.startsAt.getTime() <= input.now.getTime()) {
        throw AppError.conflict(
          'This open match has already started',
          undefined,
          'match_already_started',
        );
      }

      const joinedParticipants = await tx.openMatchParticipant.findMany({
        where: { openMatchId: input.matchId, status: OpenMatchParticipantStatus.JOINED },
        select: { userId: true },
      });

      if (joinedParticipants.some((p) => p.userId === input.userId)) {
        throw AppError.conflict('You have already joined this match', undefined, 'already_joined');
      }

      if (
        matchRow.status !== OpenMatchStatus.OPEN ||
        joinedParticipants.length >= matchRow.maxPlayers
      ) {
        throw AppError.conflict(
          'This open match has no available spots left',
          undefined,
          'match_full',
        );
      }

      const paidShareCents = input.payShareNow ? matchRow.pricePerPlayerCents : 0;
      const upserted = await tx.openMatchParticipant.upsert({
        where: {
          openMatchId_userId: {
            openMatchId: input.matchId,
            userId: input.userId,
          },
        },
        create: {
          openMatchId: input.matchId,
          userId: input.userId,
          isHost: false,
          shareAmountCents: matchRow.pricePerPlayerCents,
          paidShareCents,
          status: OpenMatchParticipantStatus.JOINED,
          joinedAt: input.now,
        },
        update: {
          shareAmountCents: matchRow.pricePerPlayerCents,
          paidShareCents,
          status: OpenMatchParticipantStatus.JOINED,
          joinedAt: input.now,
        },
        include: {
          user: { select: { id: true, fullName: true } },
        },
      });

      const nextCount = joinedParticipants.length + 1;
      if (nextCount >= matchRow.maxPlayers) {
        await tx.openMatch.update({
          where: { id: input.matchId },
          data: { status: OpenMatchStatus.FULL },
        });
      }

      const fullMatch = await tx.openMatch.findUniqueOrThrow({
        where: { id: input.matchId },
        include: MATCH_DETAILS_INCLUDE,
      });

      return {
        match: mapMatchRow(fullMatch),
        participant: {
          id: upserted.id,
          userId: upserted.userId,
          displayName: upserted.user.fullName,
          isHost: upserted.isHost,
          shareAmountCents: upserted.shareAmountCents,
          paidShareCents: upserted.paidShareCents,
          status: upserted.status as OpenMatchParticipantStatus,
          joinedAt: upserted.joinedAt,
        },
      };
    });
  }

  async leaveMatchAtomic(
    matchId: string,
    userId: string,
    now: Date,
  ): Promise<LeaveMatchRepoResult> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; hostUserId: string; status: string; maxPlayers: number }>
      >(Prisma.sql`
        SELECT "id", "hostUserId", "status", "maxPlayers"
        FROM "OpenMatch"
        WHERE "id" = ${matchId}::uuid
        FOR UPDATE
      `);

      const matchRow = locked[0];
      if (!matchRow) {
        throw AppError.notFound('Open match not found', 'open_match_not_found');
      }

      if (matchRow.hostUserId === userId) {
        await tx.openMatch.update({
          where: { id: matchId },
          data: { status: OpenMatchStatus.CANCELLED },
        });
        return { matchId, status: OpenMatchStatus.CANCELLED, spotsRemaining: 0 };
      }

      const existing = await tx.openMatchParticipant.findUnique({
        where: { openMatchId_userId: { openMatchId: matchId, userId } },
      });
      if (!existing || existing.status !== OpenMatchParticipantStatus.JOINED) {
        throw AppError.notFound(
          'You are not a participant in this open match',
          'participant_not_found',
        );
      }

      await tx.openMatchParticipant.update({
        where: { id: existing.id },
        data: { status: OpenMatchParticipantStatus.LEFT, updatedAt: now },
      });

      const joinedCount = await tx.openMatchParticipant.count({
        where: { openMatchId: matchId, status: OpenMatchParticipantStatus.JOINED },
      });

      let nextStatus = matchRow.status as OpenMatchStatus;
      if (matchRow.status === OpenMatchStatus.FULL && joinedCount < matchRow.maxPlayers) {
        nextStatus = OpenMatchStatus.OPEN;
        await tx.openMatch.update({
          where: { id: matchId },
          data: { status: OpenMatchStatus.OPEN },
        });
      }

      return {
        matchId,
        status: nextStatus,
        spotsRemaining: Math.max(0, matchRow.maxPlayers - joinedCount),
      };
    });
  }
}

export class InMemoryOpenMatchesRepository implements OpenMatchesRepository {
  public readonly bookings = new Map<string, BookingForOpenMatchRecord>();
  public readonly users = new Map<string, { id: string; fullName: string }>();
  public readonly matches = new Map<string, OpenMatchWithDetailsRecord>();

  seedBooking(booking: BookingForOpenMatchRecord): void {
    this.bookings.set(booking.id, booking);
  }

  registerUser(userId: string, fullName: string): void {
    this.users.set(userId, { id: userId, fullName });
  }

  private cloneMatch(m: OpenMatchWithDetailsRecord): OpenMatchWithDetailsRecord {
    return {
      ...m,
      participants: m.participants
        .filter((p) => p.status === OpenMatchParticipantStatus.JOINED)
        .map((p) => ({ ...p })),
    };
  }

  async findBookingForOpenMatch(bookingId: string): Promise<BookingForOpenMatchRecord | null> {
    const b = this.bookings.get(bookingId);
    return b ? { ...b } : null;
  }

  async createOpenMatchWithHost(
    input: CreateOpenMatchRepoInput,
  ): Promise<OpenMatchWithDetailsRecord> {
    const booking = this.bookings.get(input.bookingId)!;
    const hostUser = this.users.get(input.hostUserId) ?? {
      id: input.hostUserId,
      fullName: booking.playerFullName ?? 'Jugador',
    };
    const now = new Date();
    const matchId = randomUUID();

    const record: OpenMatchWithDetailsRecord = {
      id: matchId,
      bookingId: booking.id,
      bookingCode: booking.code,
      venueId: booking.venueId,
      venueName: booking.venueName,
      venueSlug: booking.venueSlug,
      venueAddress: booking.venueAddress,
      venueCity: booking.venueCity,
      venueProvince: booking.venueProvince,
      courtId: booking.courtId,
      courtName: booking.courtName,
      sport: booking.sport,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      hostUserId: input.hostUserId,
      hostDisplayName: hostUser.fullName,
      skillLevel: input.skillLevel,
      title: input.title,
      notes: input.notes,
      maxPlayers: input.maxPlayers,
      totalBookingPriceCents: booking.totalPriceCents,
      pricePerPlayerCents: input.pricePerPlayerCents,
      status: OpenMatchStatus.OPEN,
      createdAt: now,
      participants: [
        {
          id: randomUUID(),
          userId: input.hostUserId,
          displayName: hostUser.fullName,
          isHost: true,
          shareAmountCents: input.pricePerPlayerCents,
          paidShareCents: input.pricePerPlayerCents,
          status: OpenMatchParticipantStatus.JOINED,
          joinedAt: now,
        },
      ],
    };

    booking.existingOpenMatchId = matchId;
    this.matches.set(matchId, record);
    return this.cloneMatch(record);
  }

  async listOpenMatches(
    query: ListOpenMatchesQuery,
    now: Date,
  ): Promise<{ items: OpenMatchWithDetailsRecord[]; total: number }> {
    const filtered = [...this.matches.values()]
      .filter((m) => {
        const booking = this.bookings.get(m.bookingId);
        if (!booking || booking.status !== BookingStatus.CONFIRMED) return false;
        if (booking.venueStatus !== VenueStatus.APPROVED) return false;
        if (m.startsAt.getTime() <= now.getTime()) return false;
        if (query.onlyAvailable && m.status !== OpenMatchStatus.OPEN) return false;
        if (
          !query.onlyAvailable &&
          m.status !== OpenMatchStatus.OPEN &&
          m.status !== OpenMatchStatus.FULL
        ) {
          return false;
        }
        if (query.sport && m.sport !== query.sport) return false;
        if (query.skillLevel && m.skillLevel !== query.skillLevel) return false;
        if (query.province && m.venueProvince.toLowerCase() !== query.province.toLowerCase()) {
          return false;
        }
        if (query.city && m.venueCity.toLowerCase() !== query.city.toLowerCase()) return false;
        if (query.date) {
          const dayStart = new Date(`${query.date}T00:00:00-03:00`).getTime();
          const dayEnd = dayStart + 86_400_000;
          const t = m.startsAt.getTime();
          if (t < dayStart || t >= dayEnd) return false;
        }
        return true;
      })
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());

    const start = (query.page - 1) * query.limit;
    const paged = filtered.slice(start, start + query.limit).map((m) => this.cloneMatch(m));
    return { items: paged, total: filtered.length };
  }

  async findById(matchId: string): Promise<OpenMatchWithDetailsRecord | null> {
    const m = this.matches.get(matchId);
    return m ? this.cloneMatch(m) : null;
  }

  async joinMatchAtomic(input: JoinMatchRepoInput): Promise<JoinMatchRepoResult> {
    // Synchronous critical section (no awaits) guarantees atomic capacity checks in concurrent unit tests
    const match = this.matches.get(input.matchId);
    if (!match) {
      throw AppError.notFound('Open match not found', 'open_match_not_found');
    }

    const booking = this.bookings.get(match.bookingId);
    if (!booking || booking.status !== BookingStatus.CONFIRMED) {
      throw AppError.conflict(
        'Associated booking is no longer active',
        undefined,
        'match_unavailable',
      );
    }
    if (booking.startsAt.getTime() <= input.now.getTime()) {
      throw AppError.conflict(
        'This open match has already started',
        undefined,
        'match_already_started',
      );
    }

    const joined = match.participants.filter((p) => p.status === OpenMatchParticipantStatus.JOINED);
    if (joined.some((p) => p.userId === input.userId)) {
      throw AppError.conflict('You have already joined this match', undefined, 'already_joined');
    }

    if (match.status !== OpenMatchStatus.OPEN || joined.length >= match.maxPlayers) {
      throw AppError.conflict(
        'This open match has no available spots left',
        undefined,
        'match_full',
      );
    }

    const user = this.users.get(input.userId) ?? { id: input.userId, fullName: 'Jugador' };
    const paidShareCents = input.payShareNow ? match.pricePerPlayerCents : 0;
    const existingLeft = match.participants.find((p) => p.userId === input.userId);
    let participant: OpenMatchParticipantRecord;

    if (existingLeft) {
      existingLeft.status = OpenMatchParticipantStatus.JOINED;
      existingLeft.shareAmountCents = match.pricePerPlayerCents;
      existingLeft.paidShareCents = paidShareCents;
      existingLeft.joinedAt = input.now;
      participant = existingLeft;
    } else {
      participant = {
        id: randomUUID(),
        userId: input.userId,
        displayName: user.fullName,
        isHost: false,
        shareAmountCents: match.pricePerPlayerCents,
        paidShareCents,
        status: OpenMatchParticipantStatus.JOINED,
        joinedAt: input.now,
      };
      match.participants.push(participant);
    }

    if (joined.length + 1 >= match.maxPlayers) {
      match.status = OpenMatchStatus.FULL;
    }

    return {
      match: this.cloneMatch(match),
      participant: { ...participant },
    };
  }

  async leaveMatchAtomic(
    matchId: string,
    userId: string,
    _now: Date,
  ): Promise<LeaveMatchRepoResult> {
    const match = this.matches.get(matchId);
    if (!match) {
      throw AppError.notFound('Open match not found', 'open_match_not_found');
    }

    if (match.hostUserId === userId) {
      match.status = OpenMatchStatus.CANCELLED;
      return { matchId, status: OpenMatchStatus.CANCELLED, spotsRemaining: 0 };
    }

    const participant = match.participants.find(
      (p) => p.userId === userId && p.status === OpenMatchParticipantStatus.JOINED,
    );
    if (!participant) {
      throw AppError.notFound(
        'You are not a participant in this open match',
        'participant_not_found',
      );
    }

    participant.status = OpenMatchParticipantStatus.LEFT;
    const remainingJoined = match.participants.filter(
      (p) => p.status === OpenMatchParticipantStatus.JOINED,
    ).length;

    if (match.status === OpenMatchStatus.FULL && remainingJoined < match.maxPlayers) {
      match.status = OpenMatchStatus.OPEN;
    }

    return {
      matchId,
      status: match.status,
      spotsRemaining: Math.max(0, match.maxPlayers - remainingJoined),
    };
  }
}
