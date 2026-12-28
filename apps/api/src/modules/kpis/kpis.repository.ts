import {
  PlatformRole,
  VenueRole,
  type BookingSource,
  type BookingStatus,
  type PaymentMethod,
  type PaymentStatus,
  type SportType,
} from '@canchi/shared';
import type { PrismaClient } from '@prisma/client';
import { getPrismaReadClient } from '../../config/prisma';
import { AppError } from '../../shared/errors/app-error';
import {
  isoDateToUtcDate,
  parseHourlyBreakdown,
  utcDateToIsoDate,
  type VenueDailyStatRecord,
} from './kpis-metrics';

export interface KpiOperatingHourRecord {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  closesNextDay: boolean;
  isClosed: boolean;
}

export interface KpiCourtRecord {
  id: string;
  name: string;
  venueId: string;
  venueName: string;
  sport: SportType;
  slotDurationMin: number;
  operatingHours: KpiOperatingHourRecord[];
}

export interface KpiBookingRecord {
  id: string;
  courtId: string;
  source: BookingSource;
  status: BookingStatus;
  startsAt: Date;
  endsAt: Date;
  totalPriceCents: number;
  paidOnlineCents: number;
  paidAtClubCents: number;
}

export interface KpiPaymentRecord {
  bookingId: string;
  method: PaymentMethod;
  amountCents: number;
  isRefund: boolean;
  status: PaymentStatus;
}

export interface KpisDataset {
  courts: KpiCourtRecord[];
  bookings: KpiBookingRecord[];
  payments: KpiPaymentRecord[];
}

export interface KpisRepository {
  resolveAuthorizedVenueIds(
    userId: string,
    platformRole: PlatformRole,
    organizationId?: string,
    venueId?: string,
  ): Promise<string[]>;
  listVenueNames(venueIds: string[]): Promise<Array<{ id: string; name: string }>>;
  loadCourts(venueIds: string[], sport?: SportType): Promise<KpiCourtRecord[]>;
  loadDailyStats(
    venueIds: string[],
    fromDate: string,
    toDate: string,
    sport?: SportType,
  ): Promise<VenueDailyStatRecord[]>;
  loadKpisDataset(
    venueIds: string[],
    windowStart: Date,
    windowEnd: Date,
    sport?: SportType,
  ): Promise<KpisDataset>;
}

const MANAGER_ROLES: VenueRole[] = [VenueRole.OWNER, VenueRole.MANAGER];

export class PrismaKpisRepository implements KpisRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaReadClient();
  }

  async resolveAuthorizedVenueIds(
    userId: string,
    platformRole: PlatformRole,
    organizationId?: string,
    venueId?: string,
  ): Promise<string[]> {
    if (venueId) {
      const venue = await this.client.venue.findUnique({
        where: { id: venueId },
        select: {
          id: true,
          organizationId: true,
          organization: { select: { ownerId: true } },
        },
      });
      if (!venue) {
        throw AppError.notFound('Venue not found', 'venue_not_found');
      }
      if (organizationId && venue.organizationId !== organizationId) {
        throw AppError.notFound('Venue not found in organization', 'venue_not_found');
      }
      if (platformRole === PlatformRole.PLATFORM_ADMIN || venue.organization.ownerId === userId) {
        return [venue.id];
      }

      const member = await this.client.venueMember.findFirst({
        where: {
          userId,
          role: { in: MANAGER_ROLES },
          OR: [
            { venueId: venue.id },
            { organizationId: venue.organizationId, role: VenueRole.OWNER },
          ],
        },
        select: { id: true },
      });
      if (!member) {
        throw AppError.forbidden(
          'Insufficient venue permissions for KPIs',
          'insufficient_venue_role',
        );
      }
      return [venue.id];
    }

    if (platformRole === PlatformRole.PLATFORM_ADMIN) {
      const venues = await this.client.venue.findMany({
        where: organizationId ? { organizationId } : undefined,
        select: { id: true },
      });
      return venues.map((v) => v.id);
    }

    const venues = await this.client.venue.findMany({
      where: {
        ...(organizationId ? { organizationId } : {}),
        OR: [
          { organization: { ownerId: userId } },
          { members: { some: { userId, role: { in: MANAGER_ROLES } } } },
          {
            organization: {
              members: { some: { userId, venueId: null, role: { in: MANAGER_ROLES } } },
            },
          },
        ],
      },
      select: { id: true },
    });

    if (venues.length === 0) {
      throw AppError.forbidden('No authorized venues found for KPIs', 'insufficient_venue_role');
    }

    return venues.map((v) => v.id);
  }

  async listVenueNames(venueIds: string[]): Promise<Array<{ id: string; name: string }>> {
    if (venueIds.length === 0) return [];
    return this.client.venue.findMany({
      where: { id: { in: venueIds } },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  async loadCourts(venueIds: string[], sport?: SportType): Promise<KpiCourtRecord[]> {
    if (venueIds.length === 0) return [];

    const courtRows = await this.client.court.findMany({
      where: {
        venueId: { in: venueIds },
        isActive: true,
        ...(sport ? { sport } : {}),
      },
      select: {
        id: true,
        name: true,
        venueId: true,
        sport: true,
        slotDurationMin: true,
        venue: {
          select: {
            name: true,
            operatingHours: {
              select: {
                dayOfWeek: true,
                openTime: true,
                closeTime: true,
                closesNextDay: true,
                isClosed: true,
              },
            },
          },
        },
      },
    });

    return courtRows.map((c) => ({
      id: c.id,
      name: c.name,
      venueId: c.venueId,
      venueName: c.venue.name,
      sport: c.sport,
      slotDurationMin: c.slotDurationMin,
      operatingHours: c.venue.operatingHours,
    }));
  }

  async loadDailyStats(
    venueIds: string[],
    fromDate: string,
    toDate: string,
    sport?: SportType,
  ): Promise<VenueDailyStatRecord[]> {
    if (venueIds.length === 0 || fromDate > toDate) return [];

    const rows = await this.client.venueDailyStats.findMany({
      where: {
        venueId: { in: venueIds },
        ...(sport ? { sport } : {}),
        statDate: {
          gte: isoDateToUtcDate(fromDate),
          lte: isoDateToUtcDate(toDate),
        },
      },
      select: {
        id: true,
        venueId: true,
        courtId: true,
        sport: true,
        statDate: true,
        dayOfWeek: true,
        bookedSlotMinutes: true,
        availableSlotMinutes: true,
        totalBookings: true,
        confirmedBookings: true,
        cancelledBookings: true,
        noShowBookings: true,
        confirmedRevenueCents: true,
        collectedOnlineCents: true,
        collectedAtClubCents: true,
        pendingBalanceCents: true,
        mercadoPagoCents: true,
        cashCents: true,
        transferCents: true,
        cardCents: true,
        hourlyBreakdown: true,
      },
    });

    return rows.map((row) => ({
      id: row.id,
      venueId: row.venueId,
      courtId: row.courtId,
      sport: row.sport,
      statDate: utcDateToIsoDate(row.statDate),
      dayOfWeek: row.dayOfWeek,
      bookedSlotMinutes: row.bookedSlotMinutes,
      availableSlotMinutes: row.availableSlotMinutes,
      totalBookings: row.totalBookings,
      confirmedBookings: row.confirmedBookings,
      cancelledBookings: row.cancelledBookings,
      noShowBookings: row.noShowBookings,
      confirmedRevenueCents: Number(row.confirmedRevenueCents),
      collectedOnlineCents: Number(row.collectedOnlineCents),
      collectedAtClubCents: Number(row.collectedAtClubCents),
      pendingBalanceCents: Number(row.pendingBalanceCents),
      mercadoPagoCents: Number(row.mercadoPagoCents),
      cashCents: Number(row.cashCents),
      transferCents: Number(row.transferCents),
      cardCents: Number(row.cardCents),
      hourlyBreakdown: parseHourlyBreakdown(row.hourlyBreakdown),
    }));
  }

  async loadKpisDataset(
    venueIds: string[],
    windowStart: Date,
    windowEnd: Date,
    sport?: SportType,
  ): Promise<KpisDataset> {
    if (venueIds.length === 0) {
      return { courts: [], bookings: [], payments: [] };
    }

    const courts = await this.loadCourts(venueIds, sport);
    const courtIds = courts.map((c) => c.id);
    if (courtIds.length === 0) {
      return { courts: [], bookings: [], payments: [] };
    }

    const bookings = await this.client.booking.findMany({
      where: {
        courtId: { in: courtIds },
        startsAt: { lt: windowEnd },
        endsAt: { gt: windowStart },
      },
      select: {
        id: true,
        courtId: true,
        source: true,
        status: true,
        startsAt: true,
        endsAt: true,
        totalPriceCents: true,
        paidOnlineCents: true,
        paidAtClubCents: true,
      },
    });

    const bookingIds = bookings.map((b) => b.id);
    const payments =
      bookingIds.length === 0
        ? []
        : await this.client.payment.findMany({
            where: {
              bookingId: { in: bookingIds },
              status: 'APPROVED',
              isRefund: false,
            },
            select: {
              bookingId: true,
              method: true,
              amountCents: true,
              isRefund: true,
              status: true,
            },
          });

    return { courts, bookings, payments };
  }
}

export interface InMemoryKpiVenueMeta {
  id: string;
  organizationId: string;
  ownerId: string;
  name: string;
  managerUserIds?: string[];
}

export class InMemoryKpisRepository implements KpisRepository {
  private readonly venues = new Map<string, InMemoryKpiVenueMeta>();
  private readonly courts: KpiCourtRecord[] = [];
  private readonly bookings: KpiBookingRecord[] = [];
  private readonly payments: KpiPaymentRecord[] = [];
  private readonly dailyStats = new Map<string, VenueDailyStatRecord>();

  datasetLoadCalls = 0;
  dailyStatsLoadCalls = 0;

  seedVenue(venue: InMemoryKpiVenueMeta): void {
    this.venues.set(venue.id, venue);
  }

  seedCourt(court: KpiCourtRecord): void {
    this.courts.push(court);
  }

  seedBooking(booking: KpiBookingRecord): void {
    this.bookings.push(booking);
  }

  seedPayment(payment: KpiPaymentRecord): void {
    this.payments.push(payment);
  }

  seedDailyStat(stat: VenueDailyStatRecord): void {
    this.dailyStats.set(`${stat.courtId}:${stat.statDate}`, stat);
  }

  async resolveAuthorizedVenueIds(
    userId: string,
    platformRole: PlatformRole,
    organizationId?: string,
    venueId?: string,
  ): Promise<string[]> {
    if (venueId) {
      const venue = this.venues.get(venueId);
      if (!venue || (organizationId && venue.organizationId !== organizationId)) {
        throw AppError.notFound('Venue not found', 'venue_not_found');
      }
      const isAuthorized =
        platformRole === PlatformRole.PLATFORM_ADMIN ||
        venue.ownerId === userId ||
        Boolean(venue.managerUserIds?.includes(userId));
      if (!isAuthorized) {
        throw AppError.forbidden(
          'Insufficient venue permissions for KPIs',
          'insufficient_venue_role',
        );
      }
      return [venue.id];
    }

    const matching = [...this.venues.values()].filter((venue) => {
      if (organizationId && venue.organizationId !== organizationId) return false;
      if (platformRole === PlatformRole.PLATFORM_ADMIN) return true;
      return venue.ownerId === userId || Boolean(venue.managerUserIds?.includes(userId));
    });

    if (matching.length === 0 && platformRole !== PlatformRole.PLATFORM_ADMIN) {
      throw AppError.forbidden('No authorized venues found for KPIs', 'insufficient_venue_role');
    }

    return matching.map((v) => v.id);
  }

  async listVenueNames(venueIds: string[]): Promise<Array<{ id: string; name: string }>> {
    const venueSet = new Set(venueIds);
    return [...this.venues.values()]
      .filter((v) => venueSet.has(v.id))
      .map((v) => ({ id: v.id, name: v.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async loadCourts(venueIds: string[], sport?: SportType): Promise<KpiCourtRecord[]> {
    const venueSet = new Set(venueIds);
    return this.courts.filter((c) => venueSet.has(c.venueId) && (!sport || c.sport === sport));
  }

  async loadDailyStats(
    venueIds: string[],
    fromDate: string,
    toDate: string,
    sport?: SportType,
  ): Promise<VenueDailyStatRecord[]> {
    this.dailyStatsLoadCalls += 1;
    if (venueIds.length === 0 || fromDate > toDate) return [];
    const venueSet = new Set(venueIds);
    return [...this.dailyStats.values()].filter(
      (s) =>
        venueSet.has(s.venueId) &&
        (!sport || s.sport === sport) &&
        s.statDate >= fromDate &&
        s.statDate <= toDate,
    );
  }

  async loadKpisDataset(
    venueIds: string[],
    windowStart: Date,
    windowEnd: Date,
    sport?: SportType,
  ): Promise<KpisDataset> {
    this.datasetLoadCalls += 1;
    const courts = await this.loadCourts(venueIds, sport);
    const courtSet = new Set(courts.map((c) => c.id));
    const bookings = this.bookings.filter(
      (b) =>
        courtSet.has(b.courtId) &&
        b.startsAt.getTime() < windowEnd.getTime() &&
        b.endsAt.getTime() > windowStart.getTime(),
    );
    const bookingSet = new Set(bookings.map((b) => b.id));
    const payments = this.payments.filter(
      (p) => bookingSet.has(p.bookingId) && p.status === 'APPROVED' && !p.isRefund,
    );
    return { courts, bookings, payments };
  }
}
