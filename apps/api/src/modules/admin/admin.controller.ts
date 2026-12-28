import type {
  ListAdminAuditLogsQuery,
  ListAdminVenuesQuery,
  UpdateVenueModerationStatusInput,
} from '@canchi/shared';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/app-error';
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
} from '../../shared/middlewares/validate';
import { buildPaginatedResponse, sendData } from '../../shared/pagination/pagination';
import type { AdminService } from './admin.service';

export interface AdminController {
  listVenues: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  updateVenueStatus: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  listAuditLogs: (req: Request, res: Response, next: NextFunction) => Promise<void>;
}

export function createAdminController(service: AdminService): AdminController {
  return {
    async listVenues(req, res, next) {
      try {
        const query = getValidatedQuery<ListAdminVenuesQuery>(req);
        const { items, total } = await service.listVenues(query);
        res.status(200).json(buildPaginatedResponse(items, total, query));
      } catch (err) {
        next(err);
      }
    },

    async updateVenueStatus(req, res, next) {
      try {
        const actorId = req.auth?.userId;
        if (!actorId) {
          throw AppError.unauthorized('Authentication required');
        }
        const { venueId } = getValidatedParams<{ venueId: string }>(req);
        const body = getValidatedBody<UpdateVenueModerationStatusInput>(req);
        const result = await service.updateVenueStatus(venueId, actorId, body, req.ip);
        sendData(res, result);
      } catch (err) {
        next(err);
      }
    },

    async listAuditLogs(req, res, next) {
      try {
        const query = getValidatedQuery<ListAdminAuditLogsQuery>(req);
        const { items, total } = await service.listAuditLogs(query);
        res.status(200).json(buildPaginatedResponse(items, total, query));
      } catch (err) {
        next(err);
      }
    },
  };
}
