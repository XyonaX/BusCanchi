import { z } from 'zod';
import { venueRoleSchema, venueStatusSchema, type VenueRole, type VenueStatus } from './enums';
import { paginationQuerySchema } from './pagination';

export const listAdminVenuesQuerySchema = paginationQuerySchema.extend({
  status: venueStatusSchema.optional(),
  q: z.string().trim().min(1).max(120).optional(),
});
export type ListAdminVenuesQuery = z.output<typeof listAdminVenuesQuerySchema>;

export const ModerationTargetStatus = {
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  SUSPENDED: 'SUSPENDED',
} as const;
export type ModerationTargetStatus =
  (typeof ModerationTargetStatus)[keyof typeof ModerationTargetStatus];

export const updateVenueModerationStatusSchema = z
  .object({
    status: z.nativeEnum(ModerationTargetStatus),
    reason: z
      .string()
      .trim()
      .min(5, 'Reason must be at least 5 characters')
      .max(500, 'Reason must not exceed 500 characters')
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.status === ModerationTargetStatus.REJECTED ||
        data.status === ModerationTargetStatus.SUSPENDED) &&
      !data.reason
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: `reason is required when setting venue status to ${data.status}`,
      });
    }
  });
export type UpdateVenueModerationStatusInput = z.output<typeof updateVenueModerationStatusSchema>;

export interface AdminVenueModerationDto {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationCuit: string;
  ownerId: string;
  ownerEmail: string;
  ownerFullName: string;
  slug: string;
  name: string;
  province: string;
  city: string;
  neighborhood: string | null;
  address: string;
  whatsappPhone: string | null;
  latitude: number;
  longitude: number;
  depositPercent: number;
  cancelNoticeHours: number;
  status: VenueStatus;
  rejectionReason: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const listAdminAuditLogsQuerySchema = paginationQuerySchema.extend({
  entityType: z.string().trim().min(1).max(60).optional(),
  action: z.string().trim().min(1).max(80).optional(),
  venueId: z.string().uuid('Invalid venue identifier').optional(),
});
export type ListAdminAuditLogsQuery = z.output<typeof listAdminAuditLogsQuerySchema>;

export interface AdminAuditLogItemDto {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  actorFullName: string | null;
  organizationId: string | null;
  organizationName: string | null;
  venueId: string | null;
  venueName: string | null;
  entityType: string;
  entityId: string;
  action: string;
  previousState: Record<string, unknown> | null;
  newState: Record<string, unknown> | null;
  reason: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface VenueModerationAuditLogDto {
  id: string;
  actorId: string;
  previousStatus: VenueStatus;
  newStatus: VenueStatus;
  reason: string | null;
  createdAt: string;
}

export interface VenueModerationResultDto {
  venue: AdminVenueModerationDto;
  auditLog: VenueModerationAuditLogDto;
}

export const venueMemberIdParamsSchema = z.object({
  venueId: z.string().uuid('Invalid venue identifier'),
  memberId: z.string().uuid('Invalid member identifier'),
});
export type VenueMemberIdParams = z.output<typeof venueMemberIdParamsSchema>;

export const inviteVenueMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  role: venueRoleSchema,
});
export type InviteVenueMemberInput = z.output<typeof inviteVenueMemberSchema>;

export const updateVenueMemberRoleSchema = z.object({
  role: venueRoleSchema,
});
export type UpdateVenueMemberRoleInput = z.output<typeof updateVenueMemberRoleSchema>;

export interface VenueMemberDto {
  id: string;
  organizationId: string;
  venueId: string | null;
  userId: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: VenueRole;
  invitedById: string | null;
  createdAt: string;
  updatedAt: string;
}
