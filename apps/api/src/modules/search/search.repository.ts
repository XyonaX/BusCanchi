import {
  SearchVenuesSort,
  VenueStatus,
  type SearchVenuesQuery,
  type SportType,
  type SurfaceType,
} from '@canchi/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import { getPrismaReadClient } from '../../config/prisma';

export interface SearchVenueRow {
  id: string;
  slug: string;
  name: string;
  province: string;
  city: string;
  neighborhood: string | null;
  address: string;
  latitude: number;
  longitude: number;
  distanceMeters: number | null;
  primaryPhotoUrl: string | null;
  sports: SportType[];
  surfaces: SurfaceType[];
  hasIndoor: boolean;
  hasLighting: boolean;
  minPriceCents: number;
  maxPriceCents: number;
  depositPercent: number;
  activeCourtsCount: number;
  amenities: string[];
  nextAvailableSlots: string[];
}

export interface SearchVenuesResult {
  items: SearchVenueRow[];
  total: number;
}

export interface SearchRepository {
  searchVenues(
    query: SearchVenuesQuery,
    effectiveSort: SearchVenuesSort,
  ): Promise<SearchVenuesResult>;
}

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

interface RawSearchRow {
  id: string;
  slug: string;
  name: string;
  province: string;
  city: string;
  neighborhood: string | null;
  address: string;
  latitude: number;
  longitude: number;
  distanceMeters: number | null;
  primaryPhotoKey: string | null;
  sports: SportType[];
  surfaces: SurfaceType[];
  hasIndoor: boolean;
  hasLighting: boolean;
  minPriceCents: number;
  maxPriceCents: number;
  depositPercent: number;
  activeCourtsCount: bigint | number;
  amenities: string[];
}

function buildOrderBySql(sort: SearchVenuesSort, hasCoords: boolean): Prisma.Sql {
  switch (sort) {
    case SearchVenuesSort.DISTANCE:
      if (hasCoords) {
        return Prisma.sql`"distanceMeters" ASC NULLS LAST, "minPriceCents" ASC, v."name" ASC`;
      }
      return Prisma.sql`"minPriceCents" ASC, v."name" ASC`;
    case SearchVenuesSort.PRICE_DESC:
      return Prisma.sql`"minPriceCents" DESC, v."name" ASC`;
    case SearchVenuesSort.RELEVANCE:
      return hasCoords
        ? Prisma.sql`"distanceMeters" ASC NULLS LAST, "minPriceCents" ASC, v."name" ASC`
        : Prisma.sql`v."name" ASC, "minPriceCents" ASC`;
    case SearchVenuesSort.PRICE_ASC:
    default:
      return Prisma.sql`"minPriceCents" ASC, v."name" ASC`;
  }
}

export class PrismaSearchRepository implements SearchRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaReadClient();
  }

  async searchVenues(
    query: SearchVenuesQuery,
    effectiveSort: SearchVenuesSort,
  ): Promise<SearchVenuesResult> {
    const hasCoords = query.lat !== undefined && query.lng !== undefined;
    const radiusMeters = query.radiusKm * 1000;
    const offset = (query.page - 1) * query.limit;

    const venueConditions: Prisma.Sql[] = [
      Prisma.sql`v."status" = ${VenueStatus.APPROVED}::"VenueStatus"`,
    ];
    const courtConditions: Prisma.Sql[] = [Prisma.sql`c."isActive" = true`];

    if (hasCoords) {
      venueConditions.push(
        Prisma.sql`ST_DWithin(v."location", ST_SetSRID(ST_MakePoint(${query.lng!}, ${query.lat!}), 4326)::geography, ${radiusMeters})`,
      );
    }

    if (query.province) {
      venueConditions.push(Prisma.sql`LOWER(v."province") = LOWER(${query.province})`);
    }

    if (query.city) {
      venueConditions.push(Prisma.sql`LOWER(v."city") = LOWER(${query.city})`);
    }

    if (query.q) {
      const pattern = `%${query.q}%`;
      venueConditions.push(
        Prisma.sql`(
          v."name" ILIKE ${pattern}
          OR COALESCE(v."neighborhood", '') ILIKE ${pattern}
          OR v."city" ILIKE ${pattern}
          OR v."province" ILIKE ${pattern}
          OR v."address" ILIKE ${pattern}
        )`,
      );
    }

    if (query.sport) {
      courtConditions.push(Prisma.sql`c."sport" = ${query.sport}::"SportType"`);
    }

    if (query.surface) {
      courtConditions.push(Prisma.sql`c."surface" = ${query.surface}::"SurfaceType"`);
    }

    if (query.isIndoor !== undefined) {
      courtConditions.push(Prisma.sql`c."isIndoor" = ${query.isIndoor}`);
    }

    if (query.hasLighting !== undefined) {
      courtConditions.push(Prisma.sql`c."hasLighting" = ${query.hasLighting}`);
    }

    if (query.minPriceCents !== undefined) {
      courtConditions.push(Prisma.sql`c."basePriceCents" >= ${query.minPriceCents}`);
    }

    if (query.maxPriceCents !== undefined) {
      courtConditions.push(Prisma.sql`c."basePriceCents" <= ${query.maxPriceCents}`);
    }

    const venueWhereSql = Prisma.join(venueConditions, ' AND ');
    const courtWhereSql = Prisma.join(courtConditions, ' AND ');
    const distanceSelectSql = hasCoords
      ? Prisma.sql`ST_Distance(v."location", ST_SetSRID(ST_MakePoint(${query.lng!}, ${query.lat!}), 4326)::geography)`
      : Prisma.sql`NULL::double precision`;
    const orderBySql = buildOrderBySql(effectiveSort, hasCoords);

    const countRows = await this.client.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`
      SELECT COUNT(DISTINCT v."id")::bigint AS "total"
      FROM "Venue" v
      INNER JOIN "Court" c ON c."venueId" = v."id" AND ${courtWhereSql}
      WHERE ${venueWhereSql}
    `);

    const total = Number(countRows[0]?.total ?? 0n);
    if (total === 0) {
      return { items: [], total: 0 };
    }

    const rows = await this.client.$queryRaw<RawSearchRow[]>(Prisma.sql`
      SELECT
        v."id",
        v."slug",
        v."name",
        v."province",
        v."city",
        v."neighborhood",
        v."address",
        v."latitude",
        v."longitude",
        ${distanceSelectSql} AS "distanceMeters",
        (
          SELECT vp."cardKey"
          FROM "VenuePhoto" vp
          WHERE vp."venueId" = v."id"
          ORDER BY vp."isPrimary" DESC, vp."sortOrder" ASC
          LIMIT 1
        ) AS "primaryPhotoKey",
        ARRAY_AGG(DISTINCT c."sport"::text)::text[] AS "sports",
        ARRAY_AGG(DISTINCT c."surface"::text)::text[] AS "surfaces",
        BOOL_OR(c."isIndoor") AS "hasIndoor",
        BOOL_OR(c."hasLighting") AS "hasLighting",
        MIN(c."basePriceCents")::int AS "minPriceCents",
        MAX(c."basePriceCents")::int AS "maxPriceCents",
        v."depositPercent",
        COUNT(DISTINCT c."id")::int AS "activeCourtsCount",
        v."amenities"
      FROM "Venue" v
      INNER JOIN "Court" c ON c."venueId" = v."id" AND ${courtWhereSql}
      WHERE ${venueWhereSql}
      GROUP BY v."id"
      ORDER BY ${orderBySql}
      LIMIT ${query.limit}
      OFFSET ${offset}
    `);

    const items: SearchVenueRow[] = rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      province: row.province,
      city: row.city,
      neighborhood: row.neighborhood,
      address: row.address,
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      distanceMeters: row.distanceMeters !== null ? Math.round(Number(row.distanceMeters)) : null,
      primaryPhotoUrl: row.primaryPhotoKey,
      sports: row.sports,
      surfaces: row.surfaces,
      hasIndoor: Boolean(row.hasIndoor),
      hasLighting: Boolean(row.hasLighting),
      minPriceCents: Number(row.minPriceCents),
      maxPriceCents: Number(row.maxPriceCents),
      depositPercent: Number(row.depositPercent),
      activeCourtsCount: Number(row.activeCourtsCount),
      amenities: row.amenities ?? [],
      nextAvailableSlots: [],
    }));

    return { items, total };
  }
}

export interface InMemorySearchCourt {
  id: string;
  sport: SportType;
  surface: SurfaceType;
  isIndoor: boolean;
  hasLighting: boolean;
  basePriceCents: number;
  isActive: boolean;
}

export interface InMemorySearchVenue {
  id: string;
  slug: string;
  name: string;
  province: string;
  city: string;
  neighborhood: string | null;
  address: string;
  latitude: number;
  longitude: number;
  primaryPhotoUrl: string | null;
  depositPercent: number;
  status: VenueStatus;
  amenities: string[];
  courts: InMemorySearchCourt[];
  nextAvailableSlots?: string[];
}

export class InMemorySearchRepository implements SearchRepository {
  private readonly venues: InMemorySearchVenue[] = [];

  seed(venue: InMemorySearchVenue): void {
    this.venues.push(venue);
  }

  async searchVenues(
    query: SearchVenuesQuery,
    effectiveSort: SearchVenuesSort,
  ): Promise<SearchVenuesResult> {
    const hasCoords = query.lat !== undefined && query.lng !== undefined;
    const radiusMeters = query.radiusKm * 1000;
    const normalizedQuery = query.q?.toLowerCase();

    const matches: SearchVenueRow[] = [];

    for (const venue of this.venues) {
      if (venue.status !== VenueStatus.APPROVED) continue;

      if (query.province && venue.province.toLowerCase() !== query.province.toLowerCase()) {
        continue;
      }

      if (query.city && venue.city.toLowerCase() !== query.city.toLowerCase()) {
        continue;
      }

      if (normalizedQuery) {
        const haystack = [
          venue.name,
          venue.neighborhood ?? '',
          venue.city,
          venue.province,
          venue.address,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(normalizedQuery)) {
          continue;
        }
      }

      let distanceMeters: number | null = null;
      if (hasCoords) {
        distanceMeters = Math.round(
          haversineDistanceMeters(query.lat!, query.lng!, venue.latitude, venue.longitude),
        );
        if (distanceMeters > radiusMeters) {
          continue;
        }
      }

      const matchingCourts = venue.courts.filter((court) => {
        if (!court.isActive) return false;
        if (query.sport && court.sport !== query.sport) return false;
        if (query.surface && court.surface !== query.surface) return false;
        if (query.isIndoor !== undefined && court.isIndoor !== query.isIndoor) return false;
        if (query.hasLighting !== undefined && court.hasLighting !== query.hasLighting) {
          return false;
        }
        if (query.minPriceCents !== undefined && court.basePriceCents < query.minPriceCents) {
          return false;
        }
        if (query.maxPriceCents !== undefined && court.basePriceCents > query.maxPriceCents) {
          return false;
        }
        return true;
      });

      if (matchingCourts.length === 0) continue;

      const prices = matchingCourts.map((c) => c.basePriceCents);
      matches.push({
        id: venue.id,
        slug: venue.slug,
        name: venue.name,
        province: venue.province,
        city: venue.city,
        neighborhood: venue.neighborhood,
        address: venue.address,
        latitude: venue.latitude,
        longitude: venue.longitude,
        distanceMeters,
        primaryPhotoUrl: venue.primaryPhotoUrl,
        sports: [...new Set(matchingCourts.map((c) => c.sport))],
        surfaces: [...new Set(matchingCourts.map((c) => c.surface))],
        hasIndoor: matchingCourts.some((c) => c.isIndoor),
        hasLighting: matchingCourts.some((c) => c.hasLighting),
        minPriceCents: Math.min(...prices),
        maxPriceCents: Math.max(...prices),
        depositPercent: venue.depositPercent,
        activeCourtsCount: matchingCourts.length,
        amenities: [...venue.amenities],
        nextAvailableSlots: venue.nextAvailableSlots ? [...venue.nextAvailableSlots] : [],
      });
    }

    matches.sort((a, b) => {
      switch (effectiveSort) {
        case SearchVenuesSort.DISTANCE:
          if (hasCoords) {
            return (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity);
          }
          return a.minPriceCents - b.minPriceCents || a.name.localeCompare(b.name);
        case SearchVenuesSort.PRICE_DESC:
          return b.minPriceCents - a.minPriceCents || a.name.localeCompare(b.name);
        case SearchVenuesSort.RELEVANCE:
          return hasCoords
            ? (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity)
            : a.name.localeCompare(b.name);
        case SearchVenuesSort.PRICE_ASC:
        default:
          return a.minPriceCents - b.minPriceCents || a.name.localeCompare(b.name);
      }
    });

    const total = matches.length;
    const start = (query.page - 1) * query.limit;
    const items = matches.slice(start, start + query.limit);

    return { items, total };
  }
}
