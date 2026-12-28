import type { KpisExportQuery, KpisQuery } from '@canchi/shared';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/app-error';
import { getValidatedQuery } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { KpisService } from './kpis.service';

export interface KpisController {
  getOverview: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  getHeatmap: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  getCourtsRanking: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  exportReport: (req: Request, res: Response, next: NextFunction) => Promise<void>;
}

function getAuthInfo(req: Request) {
  if (!req.auth) {
    throw AppError.unauthorized('Authentication required');
  }
  return req.auth;
}

export function createKpisController(service: KpisService): KpisController {
  return {
    async getOverview(req, res, next) {
      try {
        const auth = getAuthInfo(req);
        const query = getValidatedQuery<KpisQuery>(req);
        const data = await service.getOverview(auth.userId, auth.platformRole, query);
        sendData(res, data);
      } catch (err) {
        next(err);
      }
    },

    async getHeatmap(req, res, next) {
      try {
        const auth = getAuthInfo(req);
        const query = getValidatedQuery<KpisQuery>(req);
        const data = await service.getHeatmap(auth.userId, auth.platformRole, query);
        sendData(res, data);
      } catch (err) {
        next(err);
      }
    },

    async getCourtsRanking(req, res, next) {
      try {
        const auth = getAuthInfo(req);
        const query = getValidatedQuery<KpisQuery>(req);
        const data = await service.getCourtsRanking(auth.userId, auth.platformRole, query);
        sendData(res, data);
      } catch (err) {
        next(err);
      }
    },

    async exportReport(req, res, next) {
      try {
        const auth = getAuthInfo(req);
        const query = getValidatedQuery<KpisExportQuery>(req);
        const result = await service.exportReport(auth.userId, auth.platformRole, query);

        res.setHeader('Content-Type', result.contentType);
        res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');

        if (result.format === 'csv') {
          result.stream.on('error', (err) => {
            if (res.headersSent) {
              res.destroy(err);
              return;
            }
            next(err);
          });
          res.status(200);
          result.stream.pipe(res);
          return;
        }

        res.status(200).send(result.buffer);
      } catch (err) {
        next(err);
      }
    },
  };
}
