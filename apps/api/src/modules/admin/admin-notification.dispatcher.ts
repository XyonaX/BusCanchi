import type { VenueStatus } from '@canchi/shared';
import { logger } from '../../config/logger';

export interface VenueStatusChangedEvent {
  venueId: string;
  venueName: string;
  venueSlug: string;
  ownerEmail: string;
  ownerFullName: string;
  previousStatus: VenueStatus;
  newStatus: VenueStatus;
  reason: string | null;
}

export interface AdminModerationNotificationDispatcher {
  notifyVenueStatusChanged(event: VenueStatusChangedEvent): Promise<void>;
}

/**
 * Structured log dispatcher until BE-034 (BullMQ + nodemailer) connects async emails.
 */
export class LoggingAdminModerationNotificationDispatcher implements AdminModerationNotificationDispatcher {
  async notifyVenueStatusChanged(event: VenueStatusChangedEvent): Promise<void> {
    logger.info({ event }, 'Venue moderation status notification queued');
  }
}

export class InMemoryAdminModerationNotificationDispatcher implements AdminModerationNotificationDispatcher {
  readonly events: VenueStatusChangedEvent[] = [];

  async notifyVenueStatusChanged(event: VenueStatusChangedEvent): Promise<void> {
    this.events.push(event);
  }

  reset(): void {
    this.events.length = 0;
  }
}
