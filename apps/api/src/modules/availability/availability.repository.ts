import {
  BookingStatus,
  VenueStatus,
  type PublicVenueCourtDto,
  type PublicVenueDetailDto,
  type PublicVenueOperatingHourDto,
  type PublicVenuePhotoDto,
  type SportType,
} from '@canchi/shared';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';
import type { OperatingHourRecord } from '../pricing/operating-hours.repository';
import type { PricingRuleRecord } from '../pricing/pricing-rules.repository';

export interface ActiveBookingWindowRecord {
  courtId: string;
  startsAt: Date;
  endsAt: Date;
}

export interface VenueAvailabilitySourceData {
  venue: {
    id: string;
    depositPercent: number;
  };
  operatingHours: OperatingHourRecord | null;
  courts: PublicVenueCourtDto[];
  pricingRules: PricingRuleRecord[];
}

export interface SitemapVenueRecord {
  slug: string;
  updatedAt: Date;
}

export interface AvailabilityRepository {
  findApprovedVenueDetailBySlug(slug: string): Promise<PublicVenueDetailDto | null>;
  listApprovedVenueSlugs(): Promise<SitemapVenueRecord[]>;
  findApprovedVenueForAvailability(
    venueId: string,
    dayOfWeek: number,
  ): Promise<VenueAvailabilitySourceData | null>;
  findBlockingBookings(
    courtIds: string[],
    windowStart: Date,
    windowEnd: Date,
    now: Date,
  ): Promise<ActiveBookingWindowRecord[]>;
}

const BLOCKING_BOOKING_STATUSES: BookingStatus[] = [
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.COMPLETED,
];

function isBookingBlocking(status: BookingStatus, expiresAt: Date | null, now: Date): boolean {
  if (BLOCKING_BOOKING_STATUSES.includes(status)) {
    return true;
  }
  if (status === BookingStatus.PENDING_PAYMENT) {
    return expiresAt === null || expiresAt.getTime() > now.getTime();
  }
  return false;
}

export class PrismaAvailabilityRepository implements AvailabilityRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  async findApprovedVenueDetailBySlug(slug: string): Promise<PublicVenueDetailDto | null> {
    const venue = await this.client.venue.findFirst({
      where: {
        slug,
        status: VenueStatus.APPROVED,
      },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        province: true,
        city: true,
        neighborhood: true,
        address: true,
        whatsappPhone: true,
        latitude: true,
        longitude: true,
        amenities: true,
        depositPercent: true,
        cancelNoticeHours: true,
        photos: {
          orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          select: {
            id: true,
            thumbKey: true,
            cardKey: true,
            fullKey: true,
            altText: true,
            sortOrder: true,
            isPrimary: true,
          },
        },
        operatingHours: {
          orderBy: { dayOfWeek: 'asc' },
          select: {
            dayOfWeek: true,
            openTime: true,
            closeTime: true,
            closesNextDay: true,
            isClosed: true,
          },
        },
        courts: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            sport: true,
            surface: true,
            isIndoor: true,
            hasLighting: true,
            slotDurationMin: true,
            basePriceCents: true,
          },
        },
      },
    });

    if (!venue) {
      return null;
    }

    const sports = [...new Set(venue.courts.map((c) => c.sport))];
    const prices = venue.courts.map((c) => c.basePriceCents);

    return {
      id: venue.id,
      slug: venue.slug,
      name: venue.name,
      description: venue.description,
      province: venue.province,
      city: venue.city,
      neighborhood: venue.neighborhood,
      address: venue.address,
      whatsappPhone: venue.whatsappPhone,
      latitude: Number(venue.latitude),
      longitude: Number(venue.longitude),
      amenities: venue.amenities ?? [],
      depositPercent: venue.depositPercent,
      cancelNoticeHours: venue.cancelNoticeHours,
      photos: venue.photos.map((photo) => ({
        id: photo.id,
        thumbUrl: photo.thumbKey,
        cardUrl: photo.cardKey,
        fullUrl: photo.fullKey,
        altText: photo.altText,
        sortOrder: photo.sortOrder,
        isPrimary: photo.isPrimary,
      })),
      operatingHours: venue.operatingHours.map((hour) => ({
        dayOfWeek: hour.dayOfWeek,
        openTime: hour.openTime,
        closeTime: hour.closeTime,
        closesNextDay: hour.closesNextDay,
        isClosed: hour.isClosed,
      })),
      courts: venue.courts.map((court) => ({
        id: court.id,
        name: court.name,
        sport: court.sport,
        surface: court.surface,
        isIndoor: court.isIndoor,
        hasLighting: court.hasLighting,
        slotDurationMin: court.slotDurationMin,
        basePriceCents: court.basePriceCents,
      })),
      sports,
      minPriceCents: prices.length > 0 ? Math.min(...prices) : null,
      maxPriceCents: prices.length > 0 ? Math.max(...prices) : null,
    };
  }

  async listApprovedVenueSlugs(): Promise<SitemapVenueRecord[]> {
    return this.client.venue.findMany({
      where: {
        status: VenueStatus.APPROVED,
      },
      select: {
        slug: true,
        updatedAt: true,
      },
      orderBy: {
        updatedAt: 'desc',
      },
    });
  }

  async findApprovedVenueForAvailability(
    venueId: string,
    dayOfWeek: number,
  ): Promise<VenueAvailabilitySourceData | null> {
    const nextDay = (dayOfWeek + 1) % 7;

    const venue = await this.client.venue.findFirst({
      where: {
        id: venueId,
        status: VenueStatus.APPROVED,
      },
      select: {
        id: true,
        depositPercent: true,
        operatingHours: {
          where: { dayOfWeek },
          take: 1,
          select: {
            id: true,
            venueId: true,
            dayOfWeek: true,
            openTime: true,
            closeTime: true,
            closesNextDay: true,
            isClosed: true,
          },
        },
        courts: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            sport: true,
            surface: true,
            isIndoor: true,
            hasLighting: true,
            slotDurationMin: true,
            basePriceCents: true,
            pricingRules: {
              where: {
                isActive: true,
                dayOfWeek: { in: [dayOfWeek, nextDay] },
              },
              orderBy: [{ dayOfWeek: 'asc' }, { priority: 'desc' }, { startTime: 'asc' }],
              select: {
                id: true,
                courtId: true,
                name: true,
                dayOfWeek: true,
                startTime: true,
                endTime: true,
                priceCents: true,
                priority: true,
                isActive: true,
                createdAt: true,
                updatedAt: true,
              },
            },
          },
        },
      },
    });

    if (!venue) {
      return null;
    }

    const courts: PublicVenueCourtDto[] = venue.courts.map(
      ({ pricingRules: _rules, ...court }) => ({
        ...court,
      }),
    );
    const pricingRules: PricingRuleRecord[] = venue.courts.flatMap((court) => court.pricingRules);

    return {
      venue: {
        id: venue.id,
        depositPercent: venue.depositPercent,
      },
      operatingHours: venue.operatingHours[0] ?? null,
      courts,
      pricingRules,
    };
  }

  async findBlockingBookings(
    courtIds: string[],
    windowStart: Date,
    windowEnd: Date,
    now: Date,
  ): Promise<ActiveBookingWindowRecord[]> {
    if (courtIds.length === 0) {
      return [];
    }

    return this.client.booking.findMany({
      where: {
        courtId: { in: courtIds },
        startsAt: { lt: windowEnd },
        endsAt: { gt: windowStart },
        OR: [
          { status: { in: BLOCKING_BOOKING_STATUSES } },
          {
            status: BookingStatus.PENDING_PAYMENT,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
        ],
      },
      select: {
        courtId: true,
        startsAt: true,
        endsAt: true,
      },
    });
  }
}

export interface InMemoryAvailabilityCourt extends PublicVenueCourtDto {
  isActive: boolean;
}

export interface InMemoryAvailabilityVenue {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  province: string;
  city: string;
  neighborhood: string | null;
  address: string;
  whatsappPhone: string | null;
  latitude: number;
  longitude: number;
  amenities: string[];
  depositPercent: number;
  cancelNoticeHours: number;
  status: VenueStatus;
  updatedAt?: Date;
  photos: PublicVenuePhotoDto[];
  operatingHours: OperatingHourRecord[];
  courts: InMemoryAvailabilityCourt[];
}

export interface InMemoryAvailabilityBooking {
  id: string;
  courtId: string;
  startsAt: Date;
  endsAt: Date;
  status: BookingStatus;
  expiresAt: Date | null;
  // Optional private fields to assert they never leak in API responses
  playerId?: string | null;
  guestName?: string | null;
  guestPhone?: string | null;
  notes?: string | null;
}

export class InMemoryAvailabilityRepository implements AvailabilityRepository {
  private readonly venues = new Map<string, InMemoryAvailabilityVenue>();
  private readonly pricingRules: PricingRuleRecord[] = [];
  private readonly bookings: InMemoryAvailabilityBooking[] = [];

  venueDetailCalls = 0;
  availabilityQueryCalls = 0;
  blockingBookingsCalls = 0;

  seedVenue(venue: InMemoryAvailabilityVenue): void {
    this.venues.set(venue.id, venue);
  }

  seedPricingRule(rule: PricingRuleRecord): void {
    this.pricingRules.push(rule);
  }

  replacePricingRulesForCourt(courtId: string, rules: PricingRuleRecord[]): void {
    for (let i = this.pricingRules.length - 1; i >= 0; i -= 1) {
      if (this.pricingRules[i]!.courtId === courtId) {
        this.pricingRules.splice(i, 1);
      }
    }
    this.pricingRules.push(...rules);
  }

  replaceOperatingHoursForVenue(venueId: string, hours: OperatingHourRecord[]): void {
    const venue = this.venues.get(venueId);
    if (venue) {
      venue.operatingHours = [...hours];
    }
  }

  seedBooking(booking: InMemoryAvailabilityBooking): void {
    this.bookings.push(booking);
  }

  resetCounters(): void {
    this.venueDetailCalls = 0;
    this.availabilityQueryCalls = 0;
    this.blockingBookingsCalls = 0;
  }

  async findApprovedVenueDetailBySlug(slug: string): Promise<PublicVenueDetailDto | null> {
    this.venueDetailCalls += 1;

    for (const venue of this.venues.values()) {
      if (venue.slug === slug && venue.status === VenueStatus.APPROVED) {
        const activeCourts = venue.courts
          .filter((c) => c.isActive)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(({ isActive: _isActive, ...court }) => ({ ...court }));
        const sports: SportType[] = [...new Set(activeCourts.map((c) => c.sport))];
        const prices = activeCourts.map((c) => c.basePriceCents);
        const operatingHours: PublicVenueOperatingHourDto[] = [...venue.operatingHours]
          .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
          .map((h) => ({
            dayOfWeek: h.dayOfWeek,
            openTime: h.openTime,
            closeTime: h.closeTime,
            closesNextDay: h.closesNextDay,
            isClosed: h.isClosed,
          }));
        const photos = [...venue.photos].sort(
          (a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder,
        );

        return {
          id: venue.id,
          slug: venue.slug,
          name: venue.name,
          description: venue.description,
          province: venue.province,
          city: venue.city,
          neighborhood: venue.neighborhood,
          address: venue.address,
          whatsappPhone: venue.whatsappPhone,
          latitude: venue.latitude,
          longitude: venue.longitude,
          amenities: [...venue.amenities],
          depositPercent: venue.depositPercent,
          cancelNoticeHours: venue.cancelNoticeHours,
          photos,
          operatingHours,
          courts: activeCourts,
          sports,
          minPriceCents: prices.length > 0 ? Math.min(...prices) : null,
          maxPriceCents: prices.length > 0 ? Math.max(...prices) : null,
        };
      }
    }

    return null;
  }

  async listApprovedVenueSlugs(): Promise<SitemapVenueRecord[]> {
    return [...this.venues.values()]
      .filter((venue) => venue.status === VenueStatus.APPROVED)
      .map((venue) => ({
        slug: venue.slug,
        updatedAt: venue.updatedAt ?? new Date(0),
      }))
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async findApprovedVenueForAvailability(
    venueId: string,
    dayOfWeek: number,
  ): Promise<VenueAvailabilitySourceData | null> {
    this.availabilityQueryCalls += 1;
    const venue = this.venues.get(venueId);
    if (!venue || venue.status !== VenueStatus.APPROVED) {
      return null;
    }

    const nextDay = (dayOfWeek + 1) % 7;
    const activeCourts = venue.courts
      .filter((c) => c.isActive)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ isActive: _isActive, ...court }) => ({ ...court }));
    const activeCourtIds = new Set(activeCourts.map((c) => c.id));
    const rules = this.pricingRules.filter(
      (r) =>
        r.isActive &&
        activeCourtIds.has(r.courtId) &&
        (r.dayOfWeek === dayOfWeek || r.dayOfWeek === nextDay),
    );
    const operatingHours = venue.operatingHours.find((h) => h.dayOfWeek === dayOfWeek) ?? null;

    return {
      venue: {
        id: venue.id,
        depositPercent: venue.depositPercent,
      },
      operatingHours,
      courts: activeCourts,
      pricingRules: rules,
    };
  }

  async findBlockingBookings(
    courtIds: string[],
    windowStart: Date,
    windowEnd: Date,
    now: Date,
  ): Promise<ActiveBookingWindowRecord[]> {
    this.blockingBookingsCalls += 1;
    if (courtIds.length === 0) {
      return [];
    }

    const idSet = new Set(courtIds);
    const startMs = windowStart.getTime();
    const endMs = windowEnd.getTime();

    return this.bookings
      .filter((booking) => {
        if (!idSet.has(booking.courtId)) return false;
        if (!isBookingBlocking(booking.status, booking.expiresAt, now)) return false;
        return booking.startsAt.getTime() < endMs && booking.endsAt.getTime() > startMs;
      })
      .map((booking) => ({
        courtId: booking.courtId,
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
      }));
  }
}
