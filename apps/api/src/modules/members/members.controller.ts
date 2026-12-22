import type {
  InviteVenueMemberInput,
  UpdateVenueMemberRoleInput,
  VenueMemberIdParams,
} from '@canchi/shared';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/app-error';
import { getValidatedBody, getValidatedParams } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { MembersService } from './members.service';

export interface MembersController {
  list: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  invite: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  updateRole: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  remove: (req: Request, res: Response, next: NextFunction) => Promise<void>;
}

export function createMembersController(service: MembersService): MembersController {
  return {
    async list(req, res, next) {
      try {
        const { venueId } = getValidatedParams<{ venueId: string }>(req);
        const members = await service.listMembers(venueId);
        sendData(res, members);
      } catch (err) {
        next(err);
      }
    },

    async invite(req, res, next) {
      try {
        const actorUserId = req.auth?.userId;
        if (!actorUserId) {
          throw AppError.unauthorized('Authentication required');
        }
        const { venueId } = getValidatedParams<{ venueId: string }>(req);
        const body = getValidatedBody<InviteVenueMemberInput>(req);
        const member = await service.inviteMember(venueId, actorUserId, body);
        sendData(res, member, 201);
      } catch (err) {
        next(err);
      }
    },

    async updateRole(req, res, next) {
      try {
        const { venueId, memberId } = getValidatedParams<VenueMemberIdParams>(req);
        const body = getValidatedBody<UpdateVenueMemberRoleInput>(req);
        const member = await service.updateMemberRole(venueId, memberId, body);
        sendData(res, member);
      } catch (err) {
        next(err);
      }
    },

    async remove(req, res, next) {
      try {
        const { venueId, memberId } = getValidatedParams<VenueMemberIdParams>(req);
        const result = await service.removeMember(venueId, memberId);
        sendData(res, result);
      } catch (err) {
        next(err);
      }
    },
  };
}
