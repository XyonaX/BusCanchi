import {
  VenueRole,
  type CourtDto,
  type CreateCourtInput,
  type DeleteCourtResultDto,
  type UpdateCourtInput,
} from '@canchi/shared';
import type { AvailabilityCacheInvalidator } from '../../shared/cache/availability-cache';
import { AppError } from '../../shared/errors/app-error';
import type { RbacRepository } from '../../shared/middlewares/rbac.repository';
import type { CourtRecord, CourtsRepository } from './courts.repository';

function toCourtDto(record: CourtRecord): CourtDto {
  return {
    id: record.id,
    venueId: record.venueId,
    name: record.name,
    sport: record.sport,
    surface: record.surface,
    isIndoor: record.isIndoor,
    hasLighting: record.hasLighting,
    slotDurationMin: record.slotDurationMin,
    basePriceCents: record.basePriceCents,
    isActive: record.isActive,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export class CourtsService {
  private readonly courtsRepo: CourtsRepository;
  private readonly rbacRepo: RbacRepository;
  private readonly cacheInvalidator: AvailabilityCacheInvalidator;

  constructor(
    courtsRepo: CourtsRepository,
    rbacRepo: RbacRepository,
    cacheInvalidator: AvailabilityCacheInvalidator,
  ) {
    this.courtsRepo = courtsRepo;
    this.rbacRepo = rbacRepo;
    this.cacheInvalidator = cacheInvalidator;
  }

  private async assertCanManageVenue(actorUserId: string, venueId: string): Promise<void> {
    const venue = await this.rbacRepo.findVenueAccess(venueId);
    if (!venue) {
      throw AppError.notFound('Venue not found', 'venue_not_found');
    }

    if (venue.ownerId === actorUserId) {
      return;
    }

    const memberRoles = await this.rbacRepo.findUserVenueRoles(
      actorUserId,
      venueId,
      venue.organizationId,
    );
    const allowed = memberRoles.some(
      (role) => role === VenueRole.OWNER || role === VenueRole.MANAGER,
    );

    if (!allowed) {
      throw AppError.forbidden('Insufficient venue permissions', 'insufficient_venue_role');
    }
  }

  async listVenueCourts(venueId: string): Promise<CourtDto[]> {
    const courts = await this.courtsRepo.findByVenueId(venueId);
    return courts.map(toCourtDto);
  }

  async createCourt(venueId: string, input: CreateCourtInput): Promise<CourtDto> {
    const created = await this.courtsRepo.create(venueId, input);
    await this.cacheInvalidator.invalidateVenueAvailability(venueId);
    return toCourtDto(created);
  }

  async updateCourt(
    courtId: string,
    actorUserId: string,
    input: UpdateCourtInput,
  ): Promise<CourtDto> {
    const existing = await this.courtsRepo.findById(courtId);
    if (!existing) {
      throw AppError.notFound('Court not found', 'court_not_found');
    }

    await this.assertCanManageVenue(actorUserId, existing.venueId);

    const updated = await this.courtsRepo.update(courtId, input);
    if (!updated) {
      throw AppError.notFound('Court not found', 'court_not_found');
    }

    await this.cacheInvalidator.invalidateVenueAvailability(existing.venueId);
    return toCourtDto(updated);
  }

  async deleteCourt(courtId: string, actorUserId: string): Promise<DeleteCourtResultDto> {
    const existing = await this.courtsRepo.findById(courtId);
    if (!existing) {
      throw AppError.notFound('Court not found', 'court_not_found');
    }

    await this.assertCanManageVenue(actorUserId, existing.venueId);

    const bookingsCount = await this.courtsRepo.countBookings(courtId);
    if (bookingsCount > 0) {
      const disabled = await this.courtsRepo.softDisable(courtId);
      await this.cacheInvalidator.invalidateVenueAvailability(existing.venueId);
      return {
        deleted: false,
        softDisabled: true,
        courtId: disabled.id,
        court: toCourtDto(disabled),
      };
    }

    await this.courtsRepo.hardDelete(courtId);
    await this.cacheInvalidator.invalidateVenueAvailability(existing.venueId);
    return {
      deleted: true,
      softDisabled: false,
      courtId: existing.id,
    };
  }
}
