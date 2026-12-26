import {
  ModerationTargetStatus,
  type AdminAuditLogItemDto,
  type AdminVenueModerationDto,
  type ListAdminAuditLogsQuery,
  type ListAdminVenuesQuery,
  type UpdateVenueModerationStatusInput,
  type VenueModerationResultDto,
} from '@canchi/shared';
import type { AvailabilityCacheInvalidator } from '../../shared/cache/availability-cache';
import { AppError } from '../../shared/errors/app-error';
import type { AdminModerationNotificationDispatcher } from './admin-notification.dispatcher';
import type {
  AdminAuditLogEntryRecord,
  AdminRepository,
  AdminVenueRecord,
} from './admin.repository';

function toAdminVenueDto(record: AdminVenueRecord): AdminVenueModerationDto {
  return {
    id: record.id,
    organizationId: record.organizationId,
    organizationName: record.organizationName,
    organizationCuit: record.organizationCuit,
    ownerId: record.ownerId,
    ownerEmail: record.ownerEmail,
    ownerFullName: record.ownerFullName,
    slug: record.slug,
    name: record.name,
    province: record.province,
    city: record.city,
    neighborhood: record.neighborhood,
    address: record.address,
    whatsappPhone: record.whatsappPhone,
    latitude: record.latitude,
    longitude: record.longitude,
    depositPercent: record.depositPercent,
    cancelNoticeHours: record.cancelNoticeHours,
    status: record.status,
    rejectionReason: record.rejectionReason,
    approvedAt: record.approvedAt ? record.approvedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function toAdminAuditLogItemDto(record: AdminAuditLogEntryRecord): AdminAuditLogItemDto {
  return {
    id: record.id,
    actorId: record.actorId,
    actorEmail: record.actorEmail,
    actorFullName: record.actorFullName,
    organizationId: record.organizationId,
    organizationName: record.organizationName,
    venueId: record.venueId,
    venueName: record.venueName,
    entityType: record.entityType,
    entityId: record.entityId,
    action: record.action,
    previousState: record.previousState,
    newState: record.newState,
    reason: record.reason,
    ipAddress: record.ipAddress,
    createdAt: record.createdAt.toISOString(),
  };
}

export class AdminService {
  private readonly repo: AdminRepository;
  private readonly cacheInvalidator: AvailabilityCacheInvalidator;
  private readonly notificationDispatcher: AdminModerationNotificationDispatcher;
  private readonly nowProvider: () => Date;

  constructor(
    repo: AdminRepository,
    cacheInvalidator: AvailabilityCacheInvalidator,
    notificationDispatcher: AdminModerationNotificationDispatcher,
    nowProvider: () => Date = () => new Date(),
  ) {
    this.repo = repo;
    this.cacheInvalidator = cacheInvalidator;
    this.notificationDispatcher = notificationDispatcher;
    this.nowProvider = nowProvider;
  }

  async listVenues(
    query: ListAdminVenuesQuery,
  ): Promise<{ items: AdminVenueModerationDto[]; total: number }> {
    const { items, total } = await this.repo.listVenues(query);
    return {
      items: items.map(toAdminVenueDto),
      total,
    };
  }

  async listAuditLogs(
    query: ListAdminAuditLogsQuery,
  ): Promise<{ items: AdminAuditLogItemDto[]; total: number }> {
    const { items, total } = await this.repo.listAuditLogs(query);
    return {
      items: items.map(toAdminAuditLogItemDto),
      total,
    };
  }

  async updateVenueStatus(
    venueId: string,
    actorId: string,
    input: UpdateVenueModerationStatusInput,
    ipAddress?: string,
  ): Promise<VenueModerationResultDto> {
    const existing = await this.repo.findVenueForModeration(venueId);
    if (!existing) {
      throw AppError.notFound('Venue not found', 'venue_not_found');
    }

    if (existing.status === input.status) {
      throw AppError.conflict(
        `Venue is already in status ${input.status}`,
        undefined,
        'venue_status_unchanged',
      );
    }

    const now = this.nowProvider();
    const isApproving = input.status === ModerationTargetStatus.APPROVED;
    const reason = input.reason ?? null;

    const { venue, auditLog } = await this.repo.updateVenueStatusWithAudit({
      venueId: existing.id,
      organizationId: existing.organizationId,
      actorId,
      previousStatus: existing.status,
      newStatus: input.status,
      reason,
      approvedAt: isApproving ? now : existing.approvedAt,
      rejectionReason: isApproving ? null : reason,
      ipAddress: ipAddress ?? null,
    });

    await this.cacheInvalidator.invalidateVenueAvailability(venue.id);

    await this.notificationDispatcher.notifyVenueStatusChanged({
      venueId: venue.id,
      venueName: venue.name,
      venueSlug: venue.slug,
      ownerEmail: venue.ownerEmail,
      ownerFullName: venue.ownerFullName,
      previousStatus: auditLog.previousStatus,
      newStatus: auditLog.newStatus,
      reason: auditLog.reason,
    });

    return {
      venue: toAdminVenueDto(venue),
      auditLog: {
        id: auditLog.id,
        actorId: auditLog.actorId,
        previousStatus: auditLog.previousStatus,
        newStatus: auditLog.newStatus,
        reason: auditLog.reason,
        createdAt: auditLog.createdAt.toISOString(),
      },
    };
  }
}
