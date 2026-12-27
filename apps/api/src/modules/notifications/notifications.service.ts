import type {
  PushNotificationPayload,
  PushSubscriptionDto,
  RegisterPushSubscriptionInput,
  VapidPublicKeyDto,
} from '@canchi/shared';
import type { Logger } from 'pino';
import { logger as defaultLogger } from '../../config/logger';
import type {
  PushSubscriptionRecord,
  PushSubscriptionsRepository,
} from './push-subscriptions.repository';
import { isPushSubscriptionGoneError, type WebPushTransport } from './web-push.transport';

function toPushSubscriptionDto(record: PushSubscriptionRecord): PushSubscriptionDto {
  return {
    id: record.id,
    endpoint: record.endpoint,
    userAgent: record.userAgent,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export interface PushDispatchResult {
  attempted: number;
  delivered: number;
  prunedEndpoints: string[];
  failed: number;
}

export interface BookingConfirmationPushInput {
  playerId: string;
  bookingId: string;
  bookingCode: string;
  venueName: string;
  courtName: string;
  startsAtLabel: string;
}

export interface BookingReminderPushInput {
  playerId: string;
  bookingId: string;
  bookingCode: string;
  venueName: string;
  courtName: string;
  startsAtLabel: string;
}

export interface ClubNewBookingPushInput {
  venueId: string;
  bookingId: string;
  bookingCode: string;
  venueName: string;
  courtName: string;
  startsAtLabel: string;
}

export class NotificationsService {
  private readonly repo: PushSubscriptionsRepository;
  private readonly transport: WebPushTransport;
  private readonly log: Logger;

  constructor(
    repo: PushSubscriptionsRepository,
    transport: WebPushTransport,
    log: Logger = defaultLogger,
  ) {
    this.repo = repo;
    this.transport = transport;
    this.log = log;
  }

  getVapidPublicKey(): VapidPublicKeyDto {
    const publicKey = this.transport.getPublicKey();
    return {
      enabled: this.transport.isConfigured() && publicKey !== null,
      publicKey,
    };
  }

  async registerPushSubscription(
    userId: string,
    input: RegisterPushSubscriptionInput,
    fallbackUserAgent?: string,
  ): Promise<PushSubscriptionDto> {
    const rawUserAgent = input.userAgent ?? fallbackUserAgent;
    const normalizedUserAgent = rawUserAgent ? rawUserAgent.slice(0, 512) : null;
    const record = await this.repo.upsert({
      userId,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      userAgent: normalizedUserAgent,
    });
    return toPushSubscriptionDto(record);
  }

  async removePushSubscription(userId: string, endpoint: string): Promise<{ deleted: boolean }> {
    const deleted = await this.repo.deleteByUserAndEndpoint(userId, endpoint);
    return { deleted };
  }

  async sendPushToUsers(
    userIds: readonly string[],
    payload: PushNotificationPayload,
  ): Promise<PushDispatchResult> {
    if (!this.transport.isConfigured() || userIds.length === 0) {
      return { attempted: 0, delivered: 0, prunedEndpoints: [], failed: 0 };
    }

    const subscriptions = await this.repo.listEnabledByUserIds([...userIds]);
    if (subscriptions.length === 0) {
      return { attempted: 0, delivered: 0, prunedEndpoints: [], failed: 0 };
    }

    const serializedPayload = JSON.stringify(payload);
    let delivered = 0;
    let failed = 0;
    const prunedEndpoints: string[] = [];

    for (const sub of subscriptions) {
      try {
        await this.transport.send(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          serializedPayload,
        );
        delivered += 1;
      } catch (err) {
        if (isPushSubscriptionGoneError(err)) {
          await this.repo.deleteByEndpoint(sub.endpoint);
          prunedEndpoints.push(sub.endpoint);
          this.log.info(
            { subscriptionId: sub.id, userId: sub.userId },
            'Pruned expired Web Push subscription',
          );
        } else {
          failed += 1;
          this.log.warn(
            { subscriptionId: sub.id, userId: sub.userId, err },
            'Failed to deliver Web Push notification',
          );
        }
      }
    }

    return {
      attempted: subscriptions.length,
      delivered,
      prunedEndpoints,
      failed,
    };
  }

  async sendBookingConfirmationPush(
    input: BookingConfirmationPushInput,
  ): Promise<PushDispatchResult> {
    return this.sendPushToUsers([input.playerId], {
      kind: 'booking_confirmed',
      title: 'Reserva confirmada',
      body: `${input.venueName} · ${input.courtName} (${input.startsAtLabel})`,
      url: `/mis-reservas/${input.bookingId}`,
      tag: `booking-confirmed-${input.bookingCode}`,
      bookingId: input.bookingId,
    });
  }

  async sendBookingReminderPush(input: BookingReminderPushInput): Promise<PushDispatchResult> {
    return this.sendPushToUsers([input.playerId], {
      kind: 'booking_reminder',
      title: 'Tu partido empieza en menos de 2 hs',
      body: `${input.venueName} · ${input.courtName} (${input.startsAtLabel})`,
      url: `/mis-reservas/${input.bookingId}`,
      tag: `booking-reminder-${input.bookingCode}`,
      bookingId: input.bookingId,
    });
  }

  async sendClubNewBookingPush(input: ClubNewBookingPushInput): Promise<PushDispatchResult> {
    const staffUserIds = await this.repo.listVenueStaffUserIds(input.venueId);
    if (staffUserIds.length === 0) {
      return { attempted: 0, delivered: 0, prunedEndpoints: [], failed: 0 };
    }
    return this.sendPushToUsers(staffUserIds, {
      kind: 'club_new_booking',
      title: 'Nueva reserva confirmada',
      body: `${input.courtName} · ${input.startsAtLabel} (${input.bookingCode})`,
      url: '/gestion/agenda',
      tag: `club-booking-${input.bookingCode}`,
      bookingId: input.bookingId,
    });
  }
}
