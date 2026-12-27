import { z } from 'zod';

export const SportType = {
  PADEL: 'PADEL',
  FUTBOL_5: 'FUTBOL_5',
  FUTBOL_7: 'FUTBOL_7',
  FUTBOL_9: 'FUTBOL_9',
  FUTBOL_11: 'FUTBOL_11',
} as const;
export type SportType = (typeof SportType)[keyof typeof SportType];
export const sportTypeSchema = z.nativeEnum(SportType);

export const SurfaceType = {
  SINTETICO: 'SINTETICO',
  CESPED_NATURAL: 'CESPED_NATURAL',
  CEMENTO: 'CEMENTO',
  BLINDEX: 'BLINDEX',
  CRISTAL: 'CRISTAL',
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
  REFUNDED: 'REFUNDED',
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

export const OrganizationStatus = {
  PENDING_REVIEW: 'PENDING_REVIEW',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  SUSPENDED: 'SUSPENDED',
} as const;
export type OrganizationStatus = (typeof OrganizationStatus)[keyof typeof OrganizationStatus];
export const organizationStatusSchema = z.nativeEnum(OrganizationStatus);

export const VenueStatus = {
  PENDING_REVIEW: 'PENDING_REVIEW',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  SUSPENDED: 'SUSPENDED',
} as const;
export type VenueStatus = (typeof VenueStatus)[keyof typeof VenueStatus];
export const venueStatusSchema = z.nativeEnum(VenueStatus);

export const PaymentProvider = {
  MERCADO_PAGO: 'MERCADO_PAGO',
  CLUB_MANUAL: 'CLUB_MANUAL',
} as const;
export type PaymentProvider = (typeof PaymentProvider)[keyof typeof PaymentProvider];
export const paymentProviderSchema = z.nativeEnum(PaymentProvider);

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

export const BookingSeriesStatus = {
  ACTIVE: 'ACTIVE',
  CANCELLED: 'CANCELLED',
} as const;
export type BookingSeriesStatus = (typeof BookingSeriesStatus)[keyof typeof BookingSeriesStatus];
export const bookingSeriesStatusSchema = z.nativeEnum(BookingSeriesStatus);

export const OpenMatchStatus = {
  OPEN: 'OPEN',
  FULL: 'FULL',
  CANCELLED: 'CANCELLED',
  COMPLETED: 'COMPLETED',
} as const;
export type OpenMatchStatus = (typeof OpenMatchStatus)[keyof typeof OpenMatchStatus];
export const openMatchStatusSchema = z.nativeEnum(OpenMatchStatus);

export const SkillLevel = {
  BEGINNER: 'BEGINNER',
  INTERMEDIATE: 'INTERMEDIATE',
  ADVANCED: 'ADVANCED',
  OPEN: 'OPEN',
} as const;
export type SkillLevel = (typeof SkillLevel)[keyof typeof SkillLevel];
export const skillLevelSchema = z.nativeEnum(SkillLevel);

export const OpenMatchParticipantStatus = {
  JOINED: 'JOINED',
  LEFT: 'LEFT',
} as const;
export type OpenMatchParticipantStatus =
  (typeof OpenMatchParticipantStatus)[keyof typeof OpenMatchParticipantStatus];
export const openMatchParticipantStatusSchema = z.nativeEnum(OpenMatchParticipantStatus);
