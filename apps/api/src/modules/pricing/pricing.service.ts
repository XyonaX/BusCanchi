import {
  VenueRole,
  type CreatePricingRuleInput,
  type OperatingHourDto,
  type PricingRuleDto,
  type PutOperatingHoursInput,
} from '@canchi/shared';
import type { AvailabilityCacheInvalidator } from '../../shared/cache/availability-cache';
import { AppError } from '../../shared/errors/app-error';
import type { RbacRepository } from '../../shared/middlewares/rbac.repository';
import type { CourtsRepository } from '../courts/courts.repository';
import type { OperatingHourRecord, OperatingHoursRepository } from './operating-hours.repository';
import type { PricingRuleRecord, PricingRulesRepository } from './pricing-rules.repository';

function toOperatingHourDto(record: OperatingHourRecord): OperatingHourDto {
  return {
    id: record.id,
    venueId: record.venueId,
    dayOfWeek: record.dayOfWeek,
    openTime: record.openTime,
    closeTime: record.closeTime,
    closesNextDay: record.closesNextDay,
    isClosed: record.isClosed,
  };
}

function toPricingRuleDto(record: PricingRuleRecord): PricingRuleDto {
  return {
    id: record.id,
    courtId: record.courtId,
    name: record.name,
    dayOfWeek: record.dayOfWeek,
    startTime: record.startTime,
    endTime: record.endTime,
    priceCents: record.priceCents,
    priority: record.priority,
    isActive: record.isActive,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export class PricingService {
  private readonly hoursRepo: OperatingHoursRepository;
  private readonly rulesRepo: PricingRulesRepository;
  private readonly courtsRepo: CourtsRepository;
  private readonly rbacRepo: RbacRepository;
  private readonly cacheInvalidator: AvailabilityCacheInvalidator;

  constructor(
    hoursRepo: OperatingHoursRepository,
    rulesRepo: PricingRulesRepository,
    courtsRepo: CourtsRepository,
    rbacRepo: RbacRepository,
    cacheInvalidator: AvailabilityCacheInvalidator,
  ) {
    this.hoursRepo = hoursRepo;
    this.rulesRepo = rulesRepo;
    this.courtsRepo = courtsRepo;
    this.rbacRepo = rbacRepo;
    this.cacheInvalidator = cacheInvalidator;
  }

  private async assertVenueRole(
    actorUserId: string,
    venueId: string,
    allowedRoles: readonly VenueRole[],
  ): Promise<void> {
    const venue = await this.rbacRepo.findVenueAccess(venueId);
    if (!venue) {
      throw AppError.notFound('Venue not found', 'venue_not_found');
    }

    if (venue.ownerId === actorUserId && allowedRoles.includes(VenueRole.OWNER)) {
      return;
    }

    const memberRoles = await this.rbacRepo.findUserVenueRoles(
      actorUserId,
      venueId,
      venue.organizationId,
    );
    if (!memberRoles.some((role) => allowedRoles.includes(role))) {
      throw AppError.forbidden('Insufficient venue permissions', 'insufficient_venue_role');
    }
  }

  async getVenueHours(venueId: string): Promise<OperatingHourDto[]> {
    const rows = await this.hoursRepo.findByVenueId(venueId);
    return rows.map(toOperatingHourDto);
  }

  async putVenueHours(venueId: string, input: PutOperatingHoursInput): Promise<OperatingHourDto[]> {
    const rows = await this.hoursRepo.upsertMany(venueId, input.hours);
    await this.cacheInvalidator.invalidateVenueAvailability(venueId);
    return rows.map(toOperatingHourDto);
  }

  async listCourtPricingRules(courtId: string, actorUserId: string): Promise<PricingRuleDto[]> {
    const court = await this.courtsRepo.findById(courtId);
    if (!court) {
      throw AppError.notFound('Court not found', 'court_not_found');
    }

    await this.assertVenueRole(actorUserId, court.venueId, [
      VenueRole.OWNER,
      VenueRole.MANAGER,
      VenueRole.RECEPTIONIST,
    ]);

    const rules = await this.rulesRepo.findByCourtId(courtId);
    return rules.map(toPricingRuleDto);
  }

  async createCourtPricingRule(
    courtId: string,
    actorUserId: string,
    input: CreatePricingRuleInput,
  ): Promise<PricingRuleDto> {
    const court = await this.courtsRepo.findById(courtId);
    if (!court) {
      throw AppError.notFound('Court not found', 'court_not_found');
    }

    await this.assertVenueRole(actorUserId, court.venueId, [VenueRole.OWNER, VenueRole.MANAGER]);

    const created = await this.rulesRepo.create(courtId, input);
    await this.cacheInvalidator.invalidateVenueAvailability(court.venueId);
    return toPricingRuleDto(created);
  }

  async deletePricingRule(
    ruleId: string,
    actorUserId: string,
  ): Promise<{ deleted: true; ruleId: string }> {
    const rule = await this.rulesRepo.findById(ruleId);
    if (!rule) {
      throw AppError.notFound('Pricing rule not found', 'pricing_rule_not_found');
    }

    const court = await this.courtsRepo.findById(rule.courtId);
    if (!court) {
      throw AppError.notFound('Court not found', 'court_not_found');
    }

    await this.assertVenueRole(actorUserId, court.venueId, [VenueRole.OWNER, VenueRole.MANAGER]);

    await this.rulesRepo.delete(ruleId);
    await this.cacheInvalidator.invalidateVenueAvailability(court.venueId);
    return { deleted: true, ruleId };
  }
}
