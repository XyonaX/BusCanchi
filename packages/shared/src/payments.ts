import { z } from 'zod';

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
  amountCents: number;
  marketplaceFeeCents: number;
  currency: 'ARS';
  mode: 'marketplace' | 'platform';
  expiresAt: string;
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
