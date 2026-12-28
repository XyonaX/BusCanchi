import { z } from 'zod';

export const pushSubscriptionKeysSchema = z.object({
  p256dh: z.string().trim().min(16, 'Invalid p256dh key').max(512, 'Invalid p256dh key'),
  auth: z.string().trim().min(8, 'Invalid auth key').max(256, 'Invalid auth key'),
});

export const registerPushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .url('Invalid push subscription endpoint')
    .max(2048, 'Endpoint must not exceed 2048 characters')
    .refine((value) => value.startsWith('https://'), 'Push endpoint must use https://'),
  keys: pushSubscriptionKeysSchema,
  userAgent: z.string().trim().max(512, 'userAgent must not exceed 512 characters').optional(),
});
export type RegisterPushSubscriptionInput = z.output<typeof registerPushSubscriptionSchema>;

export const deletePushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .url('Invalid push subscription endpoint')
    .max(2048, 'Endpoint must not exceed 2048 characters'),
});
export type DeletePushSubscriptionInput = z.output<typeof deletePushSubscriptionSchema>;

export interface VapidPublicKeyDto {
  enabled: boolean;
  publicKey: string | null;
}

export interface PushSubscriptionDto {
  id: string;
  endpoint: string;
  userAgent: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PushNotificationKind = 'booking_confirmed' | 'booking_reminder' | 'club_new_booking';

export interface PushNotificationPayload {
  kind: PushNotificationKind;
  title: string;
  body: string;
  url: string;
  tag?: string;
  bookingId?: string;
}
