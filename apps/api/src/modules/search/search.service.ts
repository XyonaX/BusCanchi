import {
  SearchVenuesSort,
  type PaginatedResponse,
  type SearchVenueCardDto,
  type SearchVenuesQuery,
} from '@canchi/shared';
import { buildPaginatedResponse } from '../../shared/pagination/pagination';
import type { SearchRepository, SearchVenueRow } from './search.repository';

function toSearchVenueCardDto(
  row: SearchVenueRow,
  photoUrlResolver: (keyOrUrl: string | null) => string | null,
): SearchVenueCardDto {
  const distanceKm =
    row.distanceMeters !== null ? Math.round((row.distanceMeters / 1000) * 10) / 10 : null;

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    province: row.province,
    city: row.city,
    neighborhood: row.neighborhood,
    address: row.address,
    latitude: row.latitude,
    longitude: row.longitude,
    distanceMeters: row.distanceMeters,
    distanceKm,
    primaryPhotoUrl: photoUrlResolver(row.primaryPhotoUrl),
    sports: row.sports,
    surfaces: row.surfaces,
    hasIndoor: row.hasIndoor,
    hasLighting: row.hasLighting,
    minPriceCents: row.minPriceCents,
    maxPriceCents: row.maxPriceCents,
    depositPercent: row.depositPercent,
    activeCourtsCount: row.activeCourtsCount,
    amenities: row.amenities,
    nextAvailableSlots: row.nextAvailableSlots,
  };
}

export class SearchService {
  private readonly repo: SearchRepository;
  private readonly photoUrlResolver: (keyOrUrl: string | null) => string | null;

  constructor(
    repo: SearchRepository,
    photoUrlResolver: (keyOrUrl: string | null) => string | null = (value) => value,
  ) {
    this.repo = repo;
    this.photoUrlResolver = photoUrlResolver;
  }

  async searchVenues(query: SearchVenuesQuery): Promise<PaginatedResponse<SearchVenueCardDto>> {
    const hasCoords = query.lat !== undefined && query.lng !== undefined;
    const effectiveSort: SearchVenuesSort =
      query.sort ?? (hasCoords ? SearchVenuesSort.DISTANCE : SearchVenuesSort.PRICE_ASC);

    const { items, total } = await this.repo.searchVenues(query, effectiveSort);
    return buildPaginatedResponse(
      items.map((row) => toSearchVenueCardDto(row, this.photoUrlResolver)),
      total,
      {
        page: query.page,
        limit: query.limit,
      },
    );
  }
}
