import { z } from 'zod';

export const SportType = {
  PADEL: 'PADEL',
  FUTBOL_5: 'FUTBOL_5',
  FUTBOL_7: 'FUTBOL_7',
  FUTBOL_11: 'FUTBOL_11',
} as const;
export type SportType = (typeof SportType)[keyof typeof SportType];
export const sportTypeSchema = z.nativeEnum(SportType);

export const SurfaceType = {
  SINTETICO: 'SINTETICO',
  CESPED_NATURAL: 'CESPED_NATURAL',
  CEMENTO: 'CEMENTO',
  BLINDEX: 'BLINDEX',
  PARQUET: 'PARQUET',
} as const;
export type SurfaceType = (typeof SurfaceType)[keyof typeof SurfaceType];
export const surfaceTypeSchema = z.nativeEnum(SurfaceType);

export const BookingStatus = {
  PENDING_PAYMENT: 'PENDING_PAYMENT',
  CONFIRMED: 'CONFIRMED',
  CHECKED_IN: 'CHECKED_IN',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  NO_SHOW: 'NO_SHOW',
  EXPIRED: 'EXPIRED',
} as const;
export type BookingStatus = (typeof BookingStatus)[keyof typeof BookingStatus];
export const bookingStatusSchema = z.nativeEnum(BookingStatus);

export const BookingSource = {
  ONLINE: 'ONLINE',
  WALK_IN: 'WALK_IN',
  BLOCKED: 'BLOCKED',
} as const;
export type BookingSource = (typeof BookingSource)[keyof typeof BookingSource];
export const bookingSourceSchema = z.nativeEnum(BookingSource);

export const PlatformRole = {
  PLAYER: 'PLAYER',
  PLATFORM_ADMIN: 'PLATFORM_ADMIN',
} as const;
export type PlatformRole = (typeof PlatformRole)[keyof typeof PlatformRole];
export const platformRoleSchema = z.nativeEnum(PlatformRole);

export const VenueRole = {
  OWNER: 'OWNER',
  MANAGER: 'MANAGER',
  RECEPTIONIST: 'RECEPTIONIST',
} as const;
export type VenueRole = (typeof VenueRole)[keyof typeof VenueRole];
export const venueRoleSchema = z.nativeEnum(VenueRole);

export const PaymentStatus = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  REFUNDED: 'REFUNDED',
  PARTIALLY_REFUNDED: 'PARTIALLY_REFUNDED',
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];
export const paymentStatusSchema = z.nativeEnum(PaymentStatus);

export const PaymentMethod = {
  MERCADO_PAGO: 'MERCADO_PAGO',
  CASH: 'CASH',
  TRANSFER: 'TRANSFER',
  CARD: 'CARD',
} as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];
export const paymentMethodSchema = z.nativeEnum(PaymentMethod);
