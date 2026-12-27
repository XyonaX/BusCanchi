import type { VenueAvailabilityQuery, VenueSlugParams } from '@canchi/shared';
import type { NextFunction, Request, Response } from 'express';
import { getValidatedParams, getValidatedQuery } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { AvailabilityService } from './availability.service';

export interface AvailabilityController {
  getSitemapVenues: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  getVenueBySlug: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  getVenueAvailability: (req: Request, res: Response, next: NextFunction) => Promise<void>;
}

export function createAvailabilityController(service: AvailabilityService): AvailabilityController {
  return {
    async getSitemapVenues(_req, res, next) {
      try {
        const venues = await service.listSitemapVenues();
        sendData(res, venues);
      } catch (err) {
        next(err);
      }
    },

    async getVenueBySlug(req, res, next) {
      try {
        const { slug } = getValidatedParams<VenueSlugParams>(req);
        const venue = await service.getPublicVenueBySlug(slug);
        sendData(res, venue);
      } catch (err) {
        next(err);
      }
    },

    async getVenueAvailability(req, res, next) {
      try {
        const { venueId } = getValidatedParams<{ venueId: string }>(req);
        const query = getValidatedQuery<VenueAvailabilityQuery>(req);
        const availability = await service.getVenueAvailability(venueId, query.date, query.sport);
        sendData(res, availability);
      } catch (err) {
        next(err);
      }
    },
  };
}
