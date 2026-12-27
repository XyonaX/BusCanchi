import type { CreateRecurringSeriesInput, SeriesIdParams, VenueIdParams } from '@canchi/shared';
import type { RequestHandler } from 'express';
import { getAuthContext } from '../../shared/middlewares/require-auth';
import { getValidatedBody, getValidatedParams } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { RecurringSeriesService } from './recurring-series.service';

export interface RecurringSeriesController {
  createOrPreview: RequestHandler;
  listByVenue: RequestHandler;
  cancel: RequestHandler;
}

export function createRecurringSeriesController(
  service: RecurringSeriesService,
): RecurringSeriesController {
  return {
    createOrPreview: async (req, res) => {
      const auth = getAuthContext(req);
      const { venueId } = getValidatedParams<VenueIdParams>(req);
      const dto = getValidatedBody<CreateRecurringSeriesInput>(req);
      const result = await service.createOrPreviewSeries(venueId, auth.userId, dto);
      sendData(res, result, result.preview ? 200 : 201);
    },

    listByVenue: async (req, res) => {
      const { venueId } = getValidatedParams<VenueIdParams>(req);
      const series = await service.listVenueSeries(venueId);
      sendData(res, series, 200);
    },

    cancel: async (req, res) => {
      const auth = getAuthContext(req);
      const { seriesId } = getValidatedParams<SeriesIdParams>(req);
      const result = await service.cancelSeries(seriesId, auth.userId, auth.platformRole);
      sendData(res, result, 200);
    },
  };
}
