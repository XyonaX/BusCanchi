import type { VenueStatus } from '@canchi/shared';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import type { EmailQueueDispatcher } from '../../queues/email.queue';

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

export class QueuedAdminModerationNotificationDispatcher implements AdminModerationNotificationDispatcher {
  private readonly emailQueue: EmailQueueDispatcher;
  private readonly webBaseUrl: string;

  constructor(emailQueue: EmailQueueDispatcher, webBaseUrl: string = env.WEB_URL) {
    this.emailQueue = emailQueue;
    this.webBaseUrl = webBaseUrl.replace(/\/+$/, '');
  }

  async notifyVenueStatusChanged(event: VenueStatusChangedEvent): Promise<void> {
    await this.emailQueue.enqueue({
      type: 'club_moderation',
      to: event.ownerEmail,
      ownerFullName: event.ownerFullName,
      venueName: event.venueName,
      status: event.newStatus,
      reason: event.reason,
      dashboardUrl: `${this.webBaseUrl}/gestion/agenda`,
    });
  }
}
