import type {
  BookingIdParams,
  CancelBookingInput,
  CreateBookingHoldInput,
  CreateManualBookingInput,
  ListMyBookingsQuery,
  SettleBookingBalanceInput,
  UpdateBookingStatusInput,
  VenueAgendaQuery,
  VenueBookingIdParams,
} from '@canchi/shared';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/app-error';
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
} from '../../shared/middlewares/validate';
import { buildPaginatedResponse, sendData } from '../../shared/pagination/pagination';
import type { BookingsService } from './bookings.service';

export interface BookingsController {
  createHold: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  listMine: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  getById: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  cancel: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  getVenueAgenda: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  createManualBooking: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  releaseBlock: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  updateBookingStatus: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  settleBookingBalance: (req: Request, res: Response, next: NextFunction) => Promise<void>;
}

function requireUserId(req: Request): string {
  const userId = req.auth?.userId;
  if (!userId) {
    throw AppError.unauthorized('Authentication required');
  }
  return userId;
}

export function createBookingsController(service: BookingsService): BookingsController {
  return {
    async createHold(req, res, next) {
      try {
        const userId = requireUserId(req);
        const body = getValidatedBody<CreateBookingHoldInput>(req);
        const booking = await service.createHold(userId, body);
        sendData(res, booking, 201);
      } catch (err) {
        next(err);
      }
    },

    async listMine(req, res, next) {
      try {
        const userId = requireUserId(req);
        const query = getValidatedQuery<ListMyBookingsQuery>(req);
        const { items, total } = await service.listMyBookings(userId, query);
        res.status(200).json(buildPaginatedResponse(items, total, query));
      } catch (err) {
        next(err);
      }
    },

    async getById(req, res, next) {
      try {
        const userId = requireUserId(req);
        const { bookingId } = getValidatedParams<BookingIdParams>(req);
        const booking = await service.getMyBookingById(userId, bookingId);
        sendData(res, booking);
      } catch (err) {
        next(err);
      }
    },

    async cancel(req, res, next) {
      try {
        const userId = requireUserId(req);
        const { bookingId } = getValidatedParams<BookingIdParams>(req);
        const body = getValidatedBody<CancelBookingInput>(req);
        const result = await service.cancelMyBooking(userId, bookingId, body);
        sendData(res, result);
      } catch (err) {
        next(err);
      }
    },

    async getVenueAgenda(req, res, next) {
      try {
        const { venueId } = getValidatedParams<{ venueId: string }>(req);
        const query = getValidatedQuery<VenueAgendaQuery>(req);
        const agenda = await service.getVenueAgenda(venueId, query);
        sendData(res, agenda);
      } catch (err) {
        next(err);
      }
    },

    async createManualBooking(req, res, next) {
      try {
        const staffUserId = requireUserId(req);
        const { venueId } = getValidatedParams<{ venueId: string }>(req);
        const body = getValidatedBody<CreateManualBookingInput>(req);
        const booking = await service.createManualBooking(venueId, staffUserId, body);
        sendData(res, booking, 201);
      } catch (err) {
        next(err);
      }
    },

    async releaseBlock(req, res, next) {
      try {
        const { venueId, bookingId } = getValidatedParams<VenueBookingIdParams>(req);
        const result = await service.releaseBlock(venueId, bookingId);
        sendData(res, result);
      } catch (err) {
        next(err);
      }
    },

    async updateBookingStatus(req, res, next) {
      try {
        const staffUserId = requireUserId(req);
        const { venueId, bookingId } = getValidatedParams<VenueBookingIdParams>(req);
        const body = getValidatedBody<UpdateBookingStatusInput>(req);
        const result = await service.updateBookingOperationalStatus(
          venueId,
          bookingId,
          staffUserId,
          body,
        );
        sendData(res, result);
      } catch (err) {
        next(err);
      }
    },

    async settleBookingBalance(req, res, next) {
      try {
        const staffUserId = requireUserId(req);
        const { venueId, bookingId } = getValidatedParams<VenueBookingIdParams>(req);
        const body = getValidatedBody<SettleBookingBalanceInput>(req);
        const result = await service.settleBookingBalance(venueId, bookingId, staffUserId, body);
        sendData(res, result, 201);
      } catch (err) {
        next(err);
      }
    },
  };
}
