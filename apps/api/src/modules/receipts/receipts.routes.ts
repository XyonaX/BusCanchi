import { bookingIdParamsSchema } from '@canchi/shared';
import { Router } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateParams } from '../../shared/middlewares/validate';
import type { ReceiptsController } from './receipts.controller';

export function createReceiptsRouter(controller: ReceiptsController): Router {
  const router = Router();

  router.get(
    '/:bookingId/receipt.pdf',
    requireAuth,
    validateParams(bookingIdParamsSchema),
    controller.getReceiptPdf,
  );

  return router;
}
