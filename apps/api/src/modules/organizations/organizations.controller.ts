import type { CreateOrganizationInput } from '@canchi/shared';
import type { RequestHandler } from 'express';
import { getAuthContext } from '../../shared/middlewares/require-auth';
import { getValidatedBody } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { OrganizationsService } from './organizations.service';

export interface OrganizationsController {
  create: RequestHandler;
  listMine: RequestHandler;
}

export function createOrganizationsController(
  service: OrganizationsService,
): OrganizationsController {
  return {
    create: async (req, res) => {
      const auth = getAuthContext(req);
      const dto = getValidatedBody<CreateOrganizationInput>(req);
      const organization = await service.createOrganization(auth.userId, dto);
      sendData(res, organization, 201);
    },

    listMine: async (req, res) => {
      const auth = getAuthContext(req);
      const organizations = await service.listMyOrganizations(auth.userId);
      sendData(res, organizations, 200);
    },
  };
}
