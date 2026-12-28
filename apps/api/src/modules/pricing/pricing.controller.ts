import type {
  CourtIdParams,
  CreatePricingRuleInput,
  PricingRuleIdParams,
  PutOperatingHoursInput,
  VenueIdParams,
} from '@canchi/shared';
import type { RequestHandler } from 'express';
import { getAuthContext } from '../../shared/middlewares/require-auth';
import { getValidatedBody, getValidatedParams } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { PricingService } from './pricing.service';

export interface PricingController {
  getHours: RequestHandler;
  putHours: RequestHandler;
  listRules: RequestHandler;
  createRule: RequestHandler;
  deleteRule: RequestHandler;
}

export function createPricingController(service: PricingService): PricingController {
  return {
    getHours: async (req, res) => {
      const { venueId } = getValidatedParams<VenueIdParams>(req);
      const hours = await service.getVenueHours(venueId);
      sendData(res, hours, 200);
    },

    putHours: async (req, res) => {
      const { venueId } = getValidatedParams<VenueIdParams>(req);
      const dto = getValidatedBody<PutOperatingHoursInput>(req);
      const hours = await service.putVenueHours(venueId, dto);
      sendData(res, hours, 200);
    },

    listRules: async (req, res) => {
      const auth = getAuthContext(req);
      const { courtId } = getValidatedParams<CourtIdParams>(req);
      const rules = await service.listCourtPricingRules(courtId, auth.userId);
      sendData(res, rules, 200);
    },

    createRule: async (req, res) => {
      const auth = getAuthContext(req);
      const { courtId } = getValidatedParams<CourtIdParams>(req);
      const dto = getValidatedBody<CreatePricingRuleInput>(req);
      const rule = await service.createCourtPricingRule(courtId, auth.userId, dto);
      sendData(res, rule, 201);
    },

    deleteRule: async (req, res) => {
      const auth = getAuthContext(req);
      const { ruleId } = getValidatedParams<PricingRuleIdParams>(req);
      const result = await service.deletePricingRule(ruleId, auth.userId);
      sendData(res, result, 200);
    },
  };
}
