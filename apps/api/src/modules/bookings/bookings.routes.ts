import {
  bookingIdParamsSchema,
  cancelBookingSchema,
  createBookingHoldSchema,
  createManualBookingSchema,
  listMyBookingsQuerySchema,
  settleBookingBalanceSchema,
  updateBookingStatusSchema,
  venueAgendaQuerySchema,
  venueBookingIdParamsSchema,
  venueIdParamsSchema,
  VenueRole,
} from '@canchi/shared';
import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody, validateParams, validateQuery } from '../../shared/middlewares/validate';
import type { BookingsController } from './bookings.controller';

export type RequireVenueRoleFn = (venueIdParam: string, ...roles: VenueRole[]) => RequestHandler;

export function createBookingsRouter(controller: BookingsController): Router {
  const router = Router();

  router.post('/hold', requireAuth, validateBody(createBookingHoldSchema), controller.createHold);
  // Keep /mine before /:bookingId so it is never captured as a bookingId param.
  router.get('/mine', requireAuth, validateQuery(listMyBookingsQuerySchema), controller.listMine);
  router.get('/:bookingId', requireAuth, validateParams(bookingIdParamsSchema), controller.getById);
  router.post(
    '/:bookingId/cancel',
    requireAuth,
    validateParams(bookingIdParamsSchema),
    validateBody(cancelBookingSchema),
    controller.cancel,
  );

  return router;
}

export function createVenueAgendaRouter(
  controller: BookingsController,
  requireVenueRole: RequireVenueRoleFn,
): Router {
  const router = Router();

  router.get(
    '/:venueId/agenda',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER, VenueRole.RECEPTIONIST),
    validateQuery(venueAgendaQuerySchema),
    controller.getVenueAgenda,
  );
  router.post(
    '/:venueId/bookings/manual',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER, VenueRole.RECEPTIONIST),
    validateBody(createManualBookingSchema),
    controller.createManualBooking,
  );
  router.delete(
    '/:venueId/bookings/:bookingId/block',
    requireAuth,
    validateParams(venueBookingIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER, VenueRole.RECEPTIONIST),
    controller.releaseBlock,
  );
  router.patch(
    '/:venueId/bookings/:bookingId/status',
    requireAuth,
    validateParams(venueBookingIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER, VenueRole.RECEPTIONIST),
    validateBody(updateBookingStatusSchema),
    controller.updateBookingStatus,
  );
  router.post(
    '/:venueId/bookings/:bookingId/settle',
    requireAuth,
    validateParams(venueBookingIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER, VenueRole.RECEPTIONIST),
    validateBody(settleBookingBalanceSchema),
    controller.settleBookingBalance,
  );

  return router;
}
