import {
  VenueRole,
  type InviteVenueMemberInput,
  type UpdateVenueMemberRoleInput,
  type VenueMemberDto,
} from '@canchi/shared';
import { AppError } from '../../shared/errors/app-error';
import type { MembersRepository, VenueMemberRecord } from './members.repository';

function toVenueMemberDto(record: VenueMemberRecord): VenueMemberDto {
  return {
    id: record.id,
    organizationId: record.organizationId,
    venueId: record.venueId,
    userId: record.userId,
    email: record.email,
    fullName: record.fullName,
    phone: record.phone,
    role: record.role,
    invitedById: record.invitedById,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function belongsToVenueOrOrg(
  member: VenueMemberRecord,
  venueId: string,
  organizationId: string,
): boolean {
  return (
    member.venueId === venueId ||
    (member.organizationId === organizationId && member.venueId === null)
  );
}

export class MembersService {
  private readonly repo: MembersRepository;

  constructor(repo: MembersRepository) {
    this.repo = repo;
  }

  async listMembers(venueId: string): Promise<VenueMemberDto[]> {
    const ctx = await this.repo.findVenueOrgContext(venueId);
    if (!ctx) {
      throw AppError.notFound('Venue not found', 'venue_not_found');
    }

    const members = await this.repo.listVenueMembers(ctx.venueId, ctx.organizationId);
    return members.map(toVenueMemberDto);
  }

  async inviteMember(
    venueId: string,
    actorUserId: string,
    input: InviteVenueMemberInput,
  ): Promise<VenueMemberDto> {
    const ctx = await this.repo.findVenueOrgContext(venueId);
    if (!ctx) {
      throw AppError.notFound('Venue not found', 'venue_not_found');
    }

    const user = await this.repo.findUserByEmail(input.email);
    if (!user) {
      throw AppError.notFound('No registered user found with that email address', 'user_not_found');
    }

    const existing = await this.repo.findExistingMembership(
      user.id,
      ctx.venueId,
      ctx.organizationId,
    );
    if (existing) {
      throw AppError.conflict(
        'This user already has a membership for this venue',
        undefined,
        'member_already_exists',
      );
    }

    const created = await this.repo.createMember({
      organizationId: ctx.organizationId,
      venueId: ctx.venueId,
      userId: user.id,
      role: input.role,
      invitedById: actorUserId,
    });

    return toVenueMemberDto(created);
  }

  async updateMemberRole(
    venueId: string,
    memberId: string,
    input: UpdateVenueMemberRoleInput,
  ): Promise<VenueMemberDto> {
    const ctx = await this.repo.findVenueOrgContext(venueId);
    if (!ctx) {
      throw AppError.notFound('Venue not found', 'venue_not_found');
    }

    const member = await this.repo.findMemberById(memberId);
    if (!member || !belongsToVenueOrOrg(member, ctx.venueId, ctx.organizationId)) {
      throw AppError.notFound('Venue member not found', 'member_not_found');
    }

    if (member.role === VenueRole.OWNER && input.role !== VenueRole.OWNER) {
      const ownerCount = await this.repo.countOrganizationOwners(ctx.organizationId);
      if (ownerCount <= 1) {
        throw AppError.conflict(
          'Cannot demote the last OWNER of the organization',
          undefined,
          'cannot_demote_last_owner',
        );
      }
    }

    const updated = await this.repo.updateMemberRole(member.id, input.role);
    if (!updated) {
      throw AppError.notFound('Venue member not found', 'member_not_found');
    }

    return toVenueMemberDto(updated);
  }

  async removeMember(venueId: string, memberId: string): Promise<{ id: string; removed: true }> {
    const ctx = await this.repo.findVenueOrgContext(venueId);
    if (!ctx) {
      throw AppError.notFound('Venue not found', 'venue_not_found');
    }

    const member = await this.repo.findMemberById(memberId);
    if (!member || !belongsToVenueOrOrg(member, ctx.venueId, ctx.organizationId)) {
      throw AppError.notFound('Venue member not found', 'member_not_found');
    }

    if (member.role === VenueRole.OWNER) {
      const ownerCount = await this.repo.countOrganizationOwners(ctx.organizationId);
      if (ownerCount <= 1) {
        throw AppError.conflict(
          'Cannot remove the last OWNER of the organization',
          undefined,
          'cannot_remove_last_owner',
        );
      }
    }

    await this.repo.deleteMember(member.id);
    return { id: member.id, removed: true };
  }
}
