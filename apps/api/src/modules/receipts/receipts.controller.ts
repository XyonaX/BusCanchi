import type { BookingIdParams } from '@canchi/shared';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/app-error';
import { getValidatedParams } from '../../shared/middlewares/validate';
import type { ReceiptsService } from './receipts.service';

export interface ReceiptsController {
  getReceiptPdf: (req: Request, res: Response, next: NextFunction) => Promise<void>;
}

export function createReceiptsController(service: ReceiptsService): ReceiptsController {
  return {
    async getReceiptPdf(req, res, next) {
      try {
        if (!req.auth) {
          throw AppError.unauthorized('Authentication required');
        }
        const { bookingId } = getValidatedParams<BookingIdParams>(req);
        const result = await service.getReceiptPdf(
          bookingId,
          req.auth.userId,
          req.auth.platformRole,
        );

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${result.filename}"`);
        res.setHeader('X-Receipt-Source', result.fromStorage ? 'storage' : 'on-demand');
        res.status(200).send(result.buffer);
      } catch (err) {
        next(err);
      }
    },
  };
}
