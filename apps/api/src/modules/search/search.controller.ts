import type { SearchVenuesQuery } from '@canchi/shared';
import type { RequestHandler } from 'express';
import { getValidatedQuery } from '../../shared/middlewares/validate';
import type { SearchService } from './search.service';

export interface SearchController {
  searchVenues: RequestHandler;
}

export function createSearchController(service: SearchService): SearchController {
  return {
    searchVenues: async (req, res) => {
      const query = getValidatedQuery<SearchVenuesQuery>(req);
      const result = await service.searchVenues(query);
      res.status(200).json(result);
    },
  };
}
