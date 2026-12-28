import type { CreateVenueInput, UpdateVenueInput, VenueIdParams } from '@canchi/shared';
import type { RequestHandler } from 'express';
import { getAuthContext } from '../../shared/middlewares/require-auth';
import { getValidatedBody, getValidatedParams } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { VenuesService } from './venues.service';

export interface VenuesController {
  create: RequestHandler;
  listMine: RequestHandler;
  update: RequestHandler;
}

export function createVenuesController(service: VenuesService): VenuesController {
  return {
    create: async (req, res) => {
      const auth = getAuthContext(req);
      const dto = getValidatedBody<CreateVenueInput>(req);
      const venue = await service.createVenue(auth.userId, dto);
      sendData(res, venue, 201);
    },

    listMine: async (req, res) => {
      const auth = getAuthContext(req);
      const venues = await service.listMyVenues(auth.userId);
      sendData(res, venues, 200);
    },

    update: async (req, res) => {
      const { venueId } = getValidatedParams<VenueIdParams>(req);
      const dto = getValidatedBody<UpdateVenueInput>(req);
      const venue = await service.updateVenue(venueId, dto);
      sendData(res, venue, 200);
    },
  };
}
