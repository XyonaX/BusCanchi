import { z } from 'zod';
import type { BookingStatus, PaymentStatus } from './enums';

export const createCheckoutPreferenceSchema = z.object({
  bookingId: z.string().uuid('Invalid booking ID'),
});

export type CreateCheckoutPreferenceInput = z.output<typeof createCheckoutPreferenceSchema>;

export const mercadopagoWebhookBodySchema = z
  .object({
    id: z.union([z.string(), z.number()]).optional(),
    type: z.string().optional(),
    topic: z.string().optional(),
    action: z.string().optional(),
    live_mode: z.boolean().optional(),
    user_id: z.union([z.string(), z.number()]).optional(),
    data: z
      .object({
        id: z.union([z.string(), z.number()]),
      })
      .optional(),
  })
  .passthrough();

export type MercadoPagoWebhookBody = z.output<typeof mercadopagoWebhookBodySchema>;

export interface CheckoutPreferenceDto {
  bookingId: string;
  paymentId: string;
  preferenceId: string;
  initPoint: string;
  sandboxInitPoint: string;
  checkoutUrl?: string;
  sandboxMode?: boolean;
  amountCents: number;
  marketplaceFeeCents: number;
  currency: 'ARS';
  mode: 'marketplace' | 'platform';
  expiresAt: string;
}

export const organizationIdParamsSchema = z.object({
  organizationId: z.string().uuid('Invalid organization identifier'),
});

export type OrganizationIdParams = z.output<typeof organizationIdParamsSchema>;

export const createMercadoPagoOAuthUrlSchema = z.object({
  returnPath: z.string().trim().max(256, 'returnPath must not exceed 256 characters').optional(),
});

export type CreateMercadoPagoOAuthUrlInput = z.output<typeof createMercadoPagoOAuthUrlSchema>;

export interface MercadoPagoOAuthUrlDto {
  authorizationUrl: string;
  expiresAt: string;
}

export interface MercadoPagoOAuthStatusDto {
  organizationId: string;
  oauthConfigured: boolean;
  sandboxMode: boolean;
  connected: boolean;
  mpUserId: string | null;
  liveMode: boolean | null;
  connectedAt: string | null;
  tokenExpiresAt: string | null;
  marketplaceFeePercent: number;
}

export interface MercadoPagoOAuthDisconnectDto {
  organizationId: string;
  disconnected: true;
}

export interface WebhookProcessResultDto {
  received: true;
  duplicate: boolean;
  ignored?: boolean;
  bookingId?: string;
  bookingStatus?: string;
  paymentStatus?: string;
}

/**
 * Computes the platform marketplace fee in cents from a payment amount in cents.
 * Clamped so the fee is never negative or >= the total amount.
 */
export function calculateMarketplaceFeeCents(amountCents: number, feePercent: number): number {
  if (!Number.isFinite(amountCents) || amountCents <= 0) return 0;
  if (!Number.isFinite(feePercent) || feePercent <= 0) return 0;
  const clampedPercent = Math.min(Math.max(feePercent, 0), 30);
  const fee = Math.round((amountCents * clampedPercent) / 100);
  return Math.min(fee, amountCents - 1);
}

/**
 * Converts integer cents (ARS) to Mercado Pago decimal unit_price (2 decimal places).
 */
export function centsToArsUnitPrice(cents: number): number {
  return Math.round(cents) / 100;
}

export const refundBookingSchema = z.object({
  amountCents: z
    .number()
    .int('amountCents must be an integer in cents')
    .positive('amountCents must be greater than zero')
    .max(50_000_000, 'amountCents exceeds maximum allowed amount')
    .optional(),
  reason: z
    .string()
    .trim()
    .min(2, 'Refund reason must be at least 2 characters')
    .max(300, 'Refund reason must not exceed 300 characters')
    .optional(),
});
export type RefundBookingInput = z.output<typeof refundBookingSchema>;

export interface BookingRefundPaymentDto {
  id: string;
  bookingId: string;
  externalPaymentId: string | null;
  amountCents: number;
  isRefund: true;
  status: PaymentStatus;
  paidAt: string | null;
  createdAt: string;
}

export interface BookingRefundResultDto {
  bookingId: string;
  bookingStatus: BookingStatus;
  idempotent: boolean;
  isPartial: boolean;
  refundedAmountCents: number;
  totalRefundedCents: number;
  paidOnlineCents: number;
  payment: BookingRefundPaymentDto;
}
