import type { CreateVenueInput, MyVenueDto, UpdateVenueInput, VenueDto } from '@canchi/shared';
import type { AvailabilityCacheInvalidator } from '../../shared/cache/availability-cache';
import { AppError } from '../../shared/errors/app-error';
import type { OrganizationsRepository } from '../organizations/organizations.repository';
import type { MyVenueRecord, VenueRecord, VenuesRepository } from './venues.repository';

function slugifyVenueName(raw: string): string {
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  return normalized || 'sede';
}

function toVenueDto(record: VenueRecord): VenueDto {
  return {
    id: record.id,
    organizationId: record.organizationId,
    slug: record.slug,
    name: record.name,
    description: record.description,
    province: record.province,
    city: record.city,
    neighborhood: record.neighborhood,
    address: record.address,
    whatsappPhone: record.whatsappPhone,
    latitude: record.latitude,
    longitude: record.longitude,
    amenities: record.amenities,
    depositPercent: record.depositPercent,
    cancelNoticeHours: record.cancelNoticeHours,
    status: record.status,
    rejectionReason: record.rejectionReason,
    approvedAt: record.approvedAt ? record.approvedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function toMyVenueDto(record: MyVenueRecord): MyVenueDto {
  return {
    ...toVenueDto(record),
    role: record.role,
    organizationName: record.organizationName,
  };
}

export class VenuesService {
  private readonly venuesRepo: VenuesRepository;
  private readonly organizationsRepo: OrganizationsRepository;
  private readonly cacheInvalidator: AvailabilityCacheInvalidator;

  constructor(
    venuesRepo: VenuesRepository,
    organizationsRepo: OrganizationsRepository,
    cacheInvalidator: AvailabilityCacheInvalidator,
  ) {
    this.venuesRepo = venuesRepo;
    this.organizationsRepo = organizationsRepo;
    this.cacheInvalidator = cacheInvalidator;
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    const base = slugifyVenueName(name);
    let candidate = base;
    let suffix = 2;

    while (await this.venuesRepo.findBySlug(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }

    return candidate;
  }

  async createVenue(actorUserId: string, input: CreateVenueInput): Promise<VenueDto> {
    const organization = await this.organizationsRepo.findById(input.organizationId);
    if (!organization) {
      throw AppError.notFound('Organization not found', 'organization_not_found');
    }

    if (organization.ownerId !== actorUserId) {
      throw AppError.forbidden(
        'Only the organization owner can create venues',
        'insufficient_organization_role',
      );
    }

    const slug = await this.generateUniqueSlug(input.name);
    const created = await this.venuesRepo.createVenue({
      organizationId: input.organizationId,
      slug,
      name: input.name,
      description: input.description,
      province: input.province,
      city: input.city,
      neighborhood: input.neighborhood,
      address: input.address,
      whatsappPhone: input.whatsappPhone,
      latitude: input.latitude,
      longitude: input.longitude,
      amenities: input.amenities,
      depositPercent: input.depositPercent,
      cancelNoticeHours: input.cancelNoticeHours,
    });

    return toVenueDto(created);
  }

  async listMyVenues(userId: string): Promise<MyVenueDto[]> {
    const venues = await this.venuesRepo.findUserVenues(userId);
    return venues.map(toMyVenueDto);
  }

  async updateVenue(venueId: string, input: UpdateVenueInput): Promise<VenueDto> {
    const updated = await this.venuesRepo.updateVenue(venueId, input);
    if (!updated) {
      throw AppError.notFound('Venue not found', 'venue_not_found');
    }

    await this.cacheInvalidator.invalidateVenueAvailability(venueId);
    return toVenueDto(updated);
  }
}
