import { logger } from '../../config/logger';

export interface ClubBookingCancelledEvent {
  bookingId: string;
  bookingCode: string;
  venueId: string;
  venueName: string;
  courtName: string;
  startsAt: string;
  withinNoticeWindow: boolean;
  depositRetained: boolean;
  reason: string | null;
}

export interface BookingNotificationDispatcher {
  notifyClubBookingCancelled(event: ClubBookingCancelledEvent): Promise<void>;
}

/**
 * Structured log dispatcher until BE-034 (BullMQ + nodemailer) connects async emails/push.
 */
export class LoggingBookingNotificationDispatcher implements BookingNotificationDispatcher {
  async notifyClubBookingCancelled(event: ClubBookingCancelledEvent): Promise<void> {
    logger.info({ event }, 'Club booking cancellation notification queued');
  }
}

export class InMemoryBookingNotificationDispatcher implements BookingNotificationDispatcher {
  readonly cancellations: ClubBookingCancelledEvent[] = [];

  async notifyClubBookingCancelled(event: ClubBookingCancelledEvent): Promise<void> {
    this.cancellations.push(event);
  }

  reset(): void {
    this.cancellations.length = 0;
  }
}
