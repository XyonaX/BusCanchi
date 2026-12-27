import type {
  BookingIdParams,
  CreateOpenMatchInput,
  JoinOpenMatchInput,
  ListOpenMatchesQuery,
  OpenMatchIdParams,
} from '@canchi/shared';
import type { RequestHandler } from 'express';
import { getAuthContext } from '../../shared/middlewares/require-auth';
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
} from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { OpenMatchesService } from './open-matches.service';

export interface OpenMatchesController {
  create: RequestHandler;
  list: RequestHandler;
  join: RequestHandler;
  leave: RequestHandler;
}

export function createOpenMatchesController(service: OpenMatchesService): OpenMatchesController {
  return {
    create: async (req, res) => {
      const auth = getAuthContext(req);
      const { bookingId } = getValidatedParams<BookingIdParams>(req);
      const dto = getValidatedBody<CreateOpenMatchInput>(req);
      const result = await service.createOpenMatch(bookingId, auth.userId, dto);
      sendData(res, result, 201);
    },

    list: async (req, res) => {
      const query = getValidatedQuery<ListOpenMatchesQuery>(req);
      const result = await service.listOpenMatches(query);
      res.status(200).json(result);
    },

    join: async (req, res) => {
      const auth = getAuthContext(req);
      const { matchId } = getValidatedParams<OpenMatchIdParams>(req);
      const dto = getValidatedBody<JoinOpenMatchInput>(req);
      const result = await service.joinOpenMatch(matchId, auth.userId, dto);
      sendData(res, result, 200);
    },

    leave: async (req, res) => {
      const auth = getAuthContext(req);
      const { matchId } = getValidatedParams<OpenMatchIdParams>(req);
      const result = await service.leaveOpenMatch(matchId, auth.userId);
      sendData(res, result, 200);
    },
  };
}
