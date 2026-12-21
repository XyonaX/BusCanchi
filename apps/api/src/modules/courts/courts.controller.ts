import type {
  CourtIdParams,
  CreateCourtInput,
  UpdateCourtInput,
  VenueIdParams,
} from '@canchi/shared';
import type { RequestHandler } from 'express';
import { getAuthContext } from '../../shared/middlewares/require-auth';
import { getValidatedBody, getValidatedParams } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { CourtsService } from './courts.service';

export interface CourtsController {
  listByVenue: RequestHandler;
  create: RequestHandler;
  update: RequestHandler;
  remove: RequestHandler;
}

export function createCourtsController(service: CourtsService): CourtsController {
  return {
    listByVenue: async (req, res) => {
      const { venueId } = getValidatedParams<VenueIdParams>(req);
      const courts = await service.listVenueCourts(venueId);
      sendData(res, courts, 200);
    },

    create: async (req, res) => {
      const { venueId } = getValidatedParams<VenueIdParams>(req);
      const dto = getValidatedBody<CreateCourtInput>(req);
      const court = await service.createCourt(venueId, dto);
      sendData(res, court, 201);
    },

    update: async (req, res) => {
      const auth = getAuthContext(req);
      const { courtId } = getValidatedParams<CourtIdParams>(req);
      const dto = getValidatedBody<UpdateCourtInput>(req);
      const court = await service.updateCourt(courtId, auth.userId, dto);
      sendData(res, court, 200);
    },

    remove: async (req, res) => {
      const auth = getAuthContext(req);
      const { courtId } = getValidatedParams<CourtIdParams>(req);
      const result = await service.deleteCourt(courtId, auth.userId);
      sendData(res, result, 200);
    },
  };
}
