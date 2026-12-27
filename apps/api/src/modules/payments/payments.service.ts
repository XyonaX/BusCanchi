import {
  BookingStatus,
  calculateMarketplaceFeeCents,
  PaymentProvider,
  PaymentStatus,
  PlatformRole,
  VenueRole,
  type BookingRefundResultDto,
  type CheckoutPreferenceDto,
  type MercadoPagoWebhookBody,
  type WebhookProcessResultDto,
} from '@canchi/shared';
import {
  toArgentinaDateKeysForRange,
  type AvailabilityCacheInvalidator,
} from '../../shared/cache/availability-cache';
import type { SlotLock } from '../../shared/cache/slot-lock';
import { AppError } from '../../shared/errors/app-error';
import type { RbacRepository } from '../../shared/middlewares/rbac.repository';
import { NoopKpisCacheInvalidator, type KpisCacheInvalidator } from '../kpis/kpis.cache';
import { verifyMercadoPagoWebhookSignature } from './mp-webhook-signature';
import type { PaymentGateway, SellerTokenResolver } from './payment-gateway';
import type { PaymentRecord, PaymentsRepository } from './payments.repository';

const MS_PER_HOUR = 3_600_000;

export interface BookingRefundExecutor {
  executeAutomaticRefund(input: {
    bookingId: string;
    actorUserId: string;
    reason: string | null;
    bypassNoticeCheck: boolean;
  }): Promise<BookingRefundResultDto | null>;
}

function toRefundDto(params: {
  bookingId: string;
  bookingStatus: BookingStatus;
  idempotent: boolean;
  paidOnlineCents: number;
  totalRefundedCents: number;
  payment: PaymentRecord;
}): BookingRefundResultDto {
  return {
    bookingId: params.bookingId,
    bookingStatus: params.bookingStatus,
    idempotent: params.idempotent,
    isPartial: params.totalRefundedCents < params.paidOnlineCents,
    refundedAmountCents: params.payment.amountCents,
    totalRefundedCents: params.totalRefundedCents,
    paidOnlineCents: params.paidOnlineCents,
    payment: {
      id: params.payment.id,
      bookingId: params.payment.bookingId,
      externalPaymentId: params.payment.externalPaymentId,
      amountCents: params.payment.amountCents,
      isRefund: true,
      status: params.payment.status,
      paidAt: params.payment.paidAt ? params.payment.paidAt.toISOString() : null,
      createdAt: params.payment.createdAt.toISOString(),
    },
  };
}

export function mapMercadoPagoStatus(mpStatus: string): PaymentStatus {
  switch (mpStatus.toLowerCase()) {
    case 'approved':
      return PaymentStatus.APPROVED;
    case 'rejected':
    case 'cancelled':
      return PaymentStatus.REJECTED;
    case 'refunded':
    case 'charged_back':
      return PaymentStatus.REFUNDED;
    case 'pending':
    case 'in_process':
    case 'authorized':
    default:
      return PaymentStatus.PENDING;
  }
}

export interface PaymentsServiceConfig {
  webUrl: string;
  apiPublicUrl: string;
  webhookSecret?: string;
  marketplaceFeePercent: number;
}

export class PaymentsService implements BookingRefundExecutor {
  private readonly repo: PaymentsRepository;
  private readonly gateway: PaymentGateway;
  private readonly sellerTokenResolver: SellerTokenResolver;
  private readonly config: PaymentsServiceConfig;
  private readonly nowFn: () => Date;
  private readonly rbacRepo?: RbacRepository;
  private readonly slotLock?: SlotLock;
  private readonly cacheInvalidator?: AvailabilityCacheInvalidator;
  private readonly kpisCacheInvalidator: KpisCacheInvalidator;

  constructor(
    repo: PaymentsRepository,
    gateway: PaymentGateway,
    sellerTokenResolver: SellerTokenResolver,
    config: PaymentsServiceConfig,
    nowFn: () => Date = () => new Date(),
    rbacRepo?: RbacRepository,
    slotLock?: SlotLock,
    cacheInvalidator?: AvailabilityCacheInvalidator,
    kpisCacheInvalidator: KpisCacheInvalidator = new NoopKpisCacheInvalidator(),
  ) {
    this.repo = repo;
    this.gateway = gateway;
    this.sellerTokenResolver = sellerTokenResolver;
    this.config = config;
    this.nowFn = nowFn;
    this.rbacRepo = rbacRepo;
    this.slotLock = slotLock;
    this.cacheInvalidator = cacheInvalidator;
    this.kpisCacheInvalidator = kpisCacheInvalidator;
  }

  async createCheckoutPreference(input: {
    bookingId: string;
    userId: string;
    userEmail: string;
  }): Promise<CheckoutPreferenceDto> {
    const booking = await this.repo.findBookingForCheckout(input.bookingId);
    if (!booking) {
      throw AppError.notFound('Booking not found');
    }

    if (booking.playerId !== input.userId) {
      throw AppError.forbidden('You can only pay for your own bookings', 'forbidden_booking');
    }

    if (booking.status !== BookingStatus.PENDING_PAYMENT) {
      throw AppError.conflict(
        'This booking is not awaiting payment',
        undefined,
        'booking_not_pending_payment',
      );
    }

    const now = this.nowFn();
    if (booking.expiresAt && booking.expiresAt.getTime() <= now.getTime()) {
      throw AppError.conflict(
        'Booking hold has expired. Please select a new slot.',
        undefined,
        'booking_hold_expired',
      );
    }

    const amountCents = booking.payFullOnline
      ? booking.totalPriceCents
      : booking.depositAmountCents > 0
        ? booking.depositAmountCents
        : booking.totalPriceCents;

    if (amountCents <= 0) {
      throw AppError.badRequest('Booking amount must be greater than zero');
    }

    const sellerAccessToken = await this.sellerTokenResolver.resolveSellerAccessToken(
      booking.organizationId,
    );
    const mode: 'marketplace' | 'platform' = sellerAccessToken ? 'marketplace' : 'platform';
    const marketplaceFeeCents =
      mode === 'marketplace'
        ? calculateMarketplaceFeeCents(amountCents, this.config.marketplaceFeePercent)
        : 0;

    const expiresAt = booking.expiresAt ?? new Date(now.getTime() + 10 * 60 * 1000);
    const webBase = this.config.webUrl.replace(/\/+$/, '');
    const apiBase = this.config.apiPublicUrl.replace(/\/+$/, '');

    const preference = await this.gateway.createPreference({
      bookingId: booking.id,
      bookingCode: booking.code,
      title: `${booking.venueName} — ${booking.courtName}`,
      description: booking.payFullOnline
        ? `Pago total reserva ${booking.code}`
        : `Seña reserva ${booking.code}`,
      amountCents,
      marketplaceFeeCents,
      payerEmail: booking.playerEmail ?? input.userEmail,
      expiresAt,
      notificationUrl: `${apiBase}/v1/webhooks/mercadopago`,
      backUrls: {
        success: `${webBase}/reservas/retorno?result=success&bookingId=${booking.id}`,
        pending: `${webBase}/reservas/retorno?result=pending&bookingId=${booking.id}`,
        failure: `${webBase}/reservas/retorno?result=failure&bookingId=${booking.id}`,
      },
      sellerAccessToken,
    });

    const payment = await this.repo.createPendingPreferencePayment({
      bookingId: booking.id,
      externalPreferenceId: preference.preferenceId,
      amountCents,
      rawPayload: {
        mode,
        marketplaceFeeCents,
        preferenceId: preference.preferenceId,
      },
    });

    return {
      bookingId: booking.id,
      paymentId: payment.id,
      preferenceId: preference.preferenceId,
      initPoint: preference.initPoint,
      sandboxInitPoint: preference.sandboxInitPoint,
      amountCents,
      marketplaceFeeCents,
      currency: 'ARS',
      mode,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async processMercadoPagoWebhook(input: {
    signatureHeader: string | undefined;
    requestIdHeader: string | undefined;
    queryDataId: string | undefined;
    queryType: string | undefined;
    body: MercadoPagoWebhookBody;
  }): Promise<WebhookProcessResultDto> {
    const dataId =
      input.queryDataId ??
      (input.body.data?.id !== undefined ? String(input.body.data.id) : undefined);

    if (this.config.webhookSecret) {
      const verification = verifyMercadoPagoWebhookSignature({
        signatureHeader: input.signatureHeader,
        requestIdHeader: input.requestIdHeader,
        dataId,
        webhookSecret: this.config.webhookSecret,
      });

      if (!verification.valid) {
        throw AppError.unauthorized(
          'Invalid Mercado Pago webhook signature',
          'invalid_webhook_signature',
        );
      }
    }

    const eventType = (input.queryType ?? input.body.type ?? input.body.topic ?? '').toLowerCase();
    if (eventType && eventType !== 'payment') {
      return { received: true, duplicate: false, ignored: true };
    }

    if (!dataId) {
      return { received: true, duplicate: false, ignored: true };
    }

    const externalPayment = await this.gateway.fetchPayment(dataId);
    if (!externalPayment.externalReference) {
      return { received: true, duplicate: false, ignored: true };
    }

    const mappedStatus = mapMercadoPagoStatus(externalPayment.status);
    const applied = await this.repo.applyWebhookPayment({
      bookingId: externalPayment.externalReference,
      externalPaymentId: externalPayment.externalPaymentId,
      mappedStatus,
      amountCents: externalPayment.amountCents,
      rawPayload: externalPayment.rawPayload,
      paidAt: externalPayment.paidAt,
    });

    return {
      received: true,
      duplicate: applied.duplicate,
      bookingId: externalPayment.externalReference,
      bookingStatus: applied.bookingStatus,
      paymentStatus: applied.paymentStatus,
    };
  }

  private async isVenueManagerOrOwner(actorUserId: string, venueId: string): Promise<boolean> {
    if (!this.rbacRepo) return false;
    const access = await this.rbacRepo.findVenueAccess(venueId);
    if (!access) return false;
    if (access.ownerId === actorUserId) return true;
    const roles = await this.rbacRepo.findUserVenueRoles(
      actorUserId,
      venueId,
      access.organizationId,
    );
    return roles.includes(VenueRole.OWNER) || roles.includes(VenueRole.MANAGER);
  }

  async refundBooking(input: {
    bookingId: string;
    actorUserId: string;
    actorPlatformRole: PlatformRole;
    amountCents?: number;
    reason?: string;
    idempotencyKey?: string;
    bypassAuthorization?: boolean;
    bypassNoticeCheck?: boolean;
  }): Promise<BookingRefundResultDto> {
    const booking = await this.repo.findBookingForRefund(input.bookingId);
    if (!booking) {
      throw AppError.notFound('Booking not found', 'booking_not_found');
    }

    const refundPayments = booking.payments.filter(
      (p) => p.isRefund === true && p.status === PaymentStatus.REFUNDED,
    );
    const totalRefundedCents = refundPayments.reduce((sum, p) => sum + p.amountCents, 0);
    const remainingRefundableCents = Math.max(0, booking.paidOnlineCents - totalRefundedCents);

    const now = this.nowFn();
    let isPlayerOnlyCaller = false;
    if (!input.bypassAuthorization) {
      const isPlatformAdmin = input.actorPlatformRole === PlatformRole.PLATFORM_ADMIN;
      const isManagerOrOwner = isPlatformAdmin
        ? false
        : await this.isVenueManagerOrOwner(input.actorUserId, booking.venueId);
      const isBookingPlayer = booking.playerId === input.actorUserId;

      if (!isPlatformAdmin && !isManagerOrOwner && !isBookingPlayer) {
        throw AppError.forbidden(
          'You do not have permission to refund this booking',
          'booking_forbidden',
        );
      }

      isPlayerOnlyCaller = !isPlatformAdmin && !isManagerOrOwner;
    }

    // Check idempotency BEFORE notice-window checks and BEFORE calling Mercado Pago
    const normalizedHeaderKey = input.idempotencyKey?.trim() || undefined;
    if (normalizedHeaderKey) {
      const existingByKey = refundPayments.find(
        (p) => p.rawPayload?.idempotencyKey === normalizedHeaderKey,
      );
      if (existingByKey) {
        return toRefundDto({
          bookingId: booking.id,
          bookingStatus: booking.status,
          idempotent: true,
          paidOnlineCents: booking.paidOnlineCents,
          totalRefundedCents,
          payment: existingByKey,
        });
      }
    }

    if (
      booking.status === BookingStatus.REFUNDED &&
      booking.paidOnlineCents > 0 &&
      totalRefundedCents >= booking.paidOnlineCents &&
      refundPayments.length > 0
    ) {
      const lastRefund = refundPayments[refundPayments.length - 1]!;
      return toRefundDto({
        bookingId: booking.id,
        bookingStatus: booking.status,
        idempotent: true,
        paidOnlineCents: booking.paidOnlineCents,
        totalRefundedCents,
        payment: lastRefund,
      });
    }

    if (isPlayerOnlyCaller) {
      if (input.amountCents !== undefined && input.amountCents < remainingRefundableCents) {
        throw AppError.forbidden(
          'Only club managers or owners can issue partial refunds',
          'partial_refund_forbidden',
        );
      }

      if (!input.bypassNoticeCheck) {
        const referenceTime = booking.cancelledAt ?? now;
        const hoursUntilStart =
          (booking.startsAt.getTime() - referenceTime.getTime()) / MS_PER_HOUR;
        if (hoursUntilStart < booking.cancelNoticeHours) {
          throw AppError.conflict(
            'Booking cancellation is outside the refund notice window',
            { cancelNoticeHours: booking.cancelNoticeHours },
            'refund_not_eligible',
          );
        }
      }
    }

    const canRefundStatus =
      booking.status === BookingStatus.CONFIRMED ||
      booking.status === BookingStatus.CANCELLED ||
      (booking.status === BookingStatus.REFUNDED && remainingRefundableCents > 0);
    if (!canRefundStatus) {
      throw AppError.conflict(
        `Bookings with status ${booking.status} cannot be refunded`,
        { status: booking.status },
        'booking_not_refundable',
      );
    }

    const originalPayment = booking.payments.find(
      (p) =>
        p.provider === PaymentProvider.MERCADO_PAGO &&
        !p.isRefund &&
        Boolean(p.externalPaymentId) &&
        (p.status === PaymentStatus.APPROVED || p.status === PaymentStatus.PARTIALLY_REFUNDED),
    );
    if (!originalPayment || !originalPayment.externalPaymentId || booking.paidOnlineCents <= 0) {
      throw AppError.conflict(
        'Booking has no refundable online Mercado Pago payment',
        undefined,
        'no_refundable_online_payment',
      );
    }

    const targetAmountCents = input.amountCents ?? remainingRefundableCents;
    if (targetAmountCents <= 0 || targetAmountCents > remainingRefundableCents) {
      throw AppError.badRequest(
        'Refund amount exceeds remaining refundable online payment',
        { remainingRefundableCents, requestedAmountCents: targetAmountCents },
        'refund_exceeds_paid_amount',
      );
    }

    const isPartial = totalRefundedCents + targetAmountCents < booking.paidOnlineCents;
    const sellerAccessToken = await this.sellerTokenResolver.resolveSellerAccessToken(
      booking.organizationId,
    );
    const mpIdempotencyKey = normalizedHeaderKey
      ? `refund-${booking.id}-${normalizedHeaderKey.slice(0, 120)}`
      : isPartial || totalRefundedCents > 0
        ? `refund-${booking.id}-part-${refundPayments.length}-${targetAmountCents}`
        : `refund-${booking.id}-full`;

    const gatewayResult = await this.gateway.refundPayment({
      externalPaymentId: originalPayment.externalPaymentId,
      ...(isPartial || totalRefundedCents > 0 ? { amountCents: targetAmountCents } : {}),
      idempotencyKey: mpIdempotencyKey,
      sellerAccessToken,
    });

    const recorded = await this.repo.recordRefundTransaction({
      bookingId: booking.id,
      venueId: booking.venueId,
      organizationId: booking.organizationId,
      actorUserId: input.actorUserId,
      originalPaymentId: originalPayment.id,
      externalRefundPaymentId: `mp_refund:${gatewayResult.externalRefundId}`,
      amountCents: targetAmountCents,
      isPartial,
      reason: input.reason?.trim() || null,
      rawPayload: {
        ...gatewayResult.rawPayload,
        idempotencyKey: normalizedHeaderKey ?? mpIdempotencyKey,
      },
      refundedAt: gatewayResult.refundedAt,
    });

    if (booking.status === BookingStatus.CONFIRMED && !recorded.duplicate) {
      if (this.slotLock) {
        await this.slotLock.forceRelease(booking.courtId, booking.startsAt);
      }
      if (this.cacheInvalidator?.invalidateVenueDate) {
        const invalidateDate = this.cacheInvalidator.invalidateVenueDate.bind(
          this.cacheInvalidator,
        );
        const dateKeys = toArgentinaDateKeysForRange(booking.startsAt, booking.endsAt);
        await Promise.all(dateKeys.map((dateKey) => invalidateDate(booking.venueId, dateKey)));
      }
      await this.kpisCacheInvalidator.invalidateVenue(booking.venueId);
    }

    return toRefundDto({
      bookingId: booking.id,
      bookingStatus: recorded.bookingStatus,
      idempotent: recorded.duplicate,
      paidOnlineCents: booking.paidOnlineCents,
      totalRefundedCents: recorded.totalRefundedCents,
      payment: recorded.payment,
    });
  }

  async executeAutomaticRefund(input: {
    bookingId: string;
    actorUserId: string;
    reason: string | null;
    bypassNoticeCheck: boolean;
  }): Promise<BookingRefundResultDto | null> {
    const booking = await this.repo.findBookingForRefund(input.bookingId);
    if (!booking || booking.paidOnlineCents <= 0) {
      return null;
    }

    const hasMpPayment = booking.payments.some(
      (p) =>
        p.provider === PaymentProvider.MERCADO_PAGO &&
        !p.isRefund &&
        Boolean(p.externalPaymentId) &&
        (p.status === PaymentStatus.APPROVED || p.status === PaymentStatus.PARTIALLY_REFUNDED),
    );
    if (!hasMpPayment) {
      return null;
    }

    return this.refundBooking({
      bookingId: input.bookingId,
      actorUserId: input.actorUserId,
      actorPlatformRole: PlatformRole.PLATFORM_ADMIN,
      reason: input.reason ?? undefined,
      bypassAuthorization: true,
      bypassNoticeCheck: input.bypassNoticeCheck,
    });
  }
}
