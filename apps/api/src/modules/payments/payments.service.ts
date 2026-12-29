import { randomBytes } from 'node:crypto';
import {
  BookingStatus,
  calculateMarketplaceFeeCents,
  PaymentProvider,
  PaymentStatus,
  PlatformRole,
  VenueRole,
  type BookingRefundResultDto,
  type CheckoutPreferenceDto,
  type MercadoPagoOAuthDisconnectDto,
  type MercadoPagoOAuthStatusDto,
  type MercadoPagoOAuthUrlDto,
  type MercadoPagoWebhookBody,
  type WebhookProcessResultDto,
} from '@canchi/shared';
import type { Logger } from 'pino';
import {
  toArgentinaDateKeysForRange,
  type AvailabilityCacheInvalidator,
} from '../../shared/cache/availability-cache';
import type { SlotLock } from '../../shared/cache/slot-lock';
import { AppError } from '../../shared/errors/app-error';
import type { RbacRepository } from '../../shared/middlewares/rbac.repository';
import { generatePkcePair, sanitizeOAuthReturnUrl } from '../auth/cookies';
import { NoopKpisCacheInvalidator, type KpisCacheInvalidator } from '../kpis/kpis.cache';
import {
  InMemoryMpOAuthStateStore,
  MP_OAUTH_STATE_TTL_SECONDS,
  UnconfiguredMercadoPagoOAuthClient,
  type MercadoPagoOAuthClient,
  type MpOAuthStateStore,
} from './mp-oauth';
import { encryptMpToken } from './mp-token-crypto';
import { verifyMercadoPagoWebhookSignature } from './mp-webhook-signature';
import type { PaymentGateway, SellerTokenResolver } from './payment-gateway';
import type {
  OrganizationMpOAuthRecord,
  PaymentRecord,
  PaymentsRepository,
} from './payments.repository';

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
  sandboxMode?: boolean;
  tokenEncryptionKey?: string;
}

function buildSafeOAuthWebRedirectUrl(
  webUrl: string,
  returnPath: string,
  status: 'connected' | 'cancelled' | 'error',
): string {
  const safeBase = webUrl.replace(/\/+$/, '');
  const safePath = sanitizeOAuthReturnUrl(returnPath, '/gestion/sedes');
  const baseOriginUrl = new URL(`${safeBase}/`);
  const target = new URL(safePath, baseOriginUrl);
  if (target.origin !== baseOriginUrl.origin) {
    const fallback = new URL('/gestion/sedes', baseOriginUrl);
    fallback.searchParams.set('mp_oauth', status);
    return fallback.toString();
  }
  target.searchParams.set('mp_oauth', status);
  return target.toString();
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
  private readonly oauthClient: MercadoPagoOAuthClient;
  private readonly oauthStateStore: MpOAuthStateStore;
  private readonly logger?: Logger;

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
    oauthClient: MercadoPagoOAuthClient = new UnconfiguredMercadoPagoOAuthClient(),
    oauthStateStore?: MpOAuthStateStore,
    logger?: Logger,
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
    this.oauthClient = oauthClient;
    this.oauthStateStore = oauthStateStore ?? new InMemoryMpOAuthStateStore(nowFn);
    this.logger = logger;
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

    const sandboxMode = Boolean(this.config.sandboxMode);
    const checkoutUrl = sandboxMode
      ? preference.sandboxInitPoint || preference.initPoint
      : preference.initPoint;

    const payment = await this.repo.createPendingPreferencePayment({
      bookingId: booking.id,
      externalPreferenceId: preference.preferenceId,
      amountCents,
      rawPayload: {
        mode,
        sandboxMode,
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
      checkoutUrl,
      sandboxMode,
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
        this.logger?.warn(
          {
            reason: verification.reason,
            hasRequestId: Boolean(input.requestIdHeader),
            dataId: dataId ?? null,
          },
          'Rejected Mercado Pago webhook with invalid HMAC signature',
        );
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

    const webhookSellerUserId =
      input.body.user_id !== undefined && String(input.body.user_id).trim().length > 0
        ? String(input.body.user_id).trim()
        : undefined;
    const sellerAccessToken =
      webhookSellerUserId && this.sellerTokenResolver.resolveSellerAccessTokenByMpUserId
        ? await this.sellerTokenResolver.resolveSellerAccessTokenByMpUserId(webhookSellerUserId)
        : undefined;

    let externalPayment;
    try {
      externalPayment = await this.gateway.fetchPayment(dataId, sellerAccessToken);
    } catch (err) {
      if (err instanceof AppError && err.statusCode === 404) {
        this.logger?.info(
          { dataId, liveMode: input.body.live_mode ?? null },
          'Ignored Mercado Pago webhook notification for non-existent payment ID (e.g. dashboard test simulation)',
        );
        return { received: true, duplicate: false, ignored: true };
      }
      throw err;
    }

    if (!externalPayment.externalReference) {
      return { received: true, duplicate: false, ignored: true };
    }

    const mappedStatus = mapMercadoPagoStatus(externalPayment.status);
    let applied;
    try {
      applied = await this.repo.applyWebhookPayment({
        bookingId: externalPayment.externalReference,
        externalPaymentId: externalPayment.externalPaymentId,
        mappedStatus,
        amountCents: externalPayment.amountCents,
        rawPayload: externalPayment.rawPayload,
        paidAt: externalPayment.paidAt,
      });
    } catch (err) {
      if (err instanceof AppError && err.statusCode === 404) {
        this.logger?.warn(
          {
            dataId,
            externalReference: externalPayment.externalReference,
          },
          'Ignored Mercado Pago webhook referencing unknown booking ID',
        );
        return { received: true, duplicate: false, ignored: true };
      }
      throw err;
    }

    if (!applied.duplicate && applied.statusChanged) {
      if (this.slotLock && applied.courtId && applied.startsAt) {
        await this.slotLock.forceRelease(applied.courtId, applied.startsAt);
      }
      if (
        this.cacheInvalidator?.invalidateVenueDate &&
        applied.venueId &&
        applied.startsAt &&
        applied.endsAt
      ) {
        const invalidateDate = this.cacheInvalidator.invalidateVenueDate.bind(
          this.cacheInvalidator,
        );
        const dateKeys = toArgentinaDateKeysForRange(applied.startsAt, applied.endsAt);
        await Promise.all(dateKeys.map((dateKey) => invalidateDate(applied.venueId!, dateKey)));
      }
      if (applied.venueId) {
        await this.kpisCacheInvalidator.invalidateVenue(applied.venueId);
      }
    }

    return {
      received: true,
      duplicate: applied.duplicate,
      bookingId: externalPayment.externalReference,
      bookingStatus: applied.bookingStatus,
      paymentStatus: applied.paymentStatus,
    };
  }

  private isMpOAuthFullyConfigured(): boolean {
    return Boolean(this.oauthClient.isConfigured() && this.config.tokenEncryptionKey);
  }

  private async assertCanManageOrganizationMp(
    organizationId: string,
    actorUserId: string,
    actorPlatformRole: PlatformRole,
  ): Promise<OrganizationMpOAuthRecord> {
    const org = await this.repo.findOrganizationMpOAuth(organizationId);
    if (!org) {
      throw AppError.notFound('Organization not found', 'organization_not_found');
    }

    if (actorPlatformRole === PlatformRole.PLATFORM_ADMIN || org.ownerId === actorUserId) {
      return org;
    }

    if (this.rbacRepo) {
      const roles = await this.rbacRepo.findUserVenueRoles(
        actorUserId,
        organizationId,
        organizationId,
      );
      if (roles.includes(VenueRole.OWNER)) {
        return org;
      }
    }

    throw AppError.forbidden(
      'Only organization owners can manage Mercado Pago OAuth integration',
      'forbidden_organization',
    );
  }

  async getOrganizationMpOAuthStatus(input: {
    organizationId: string;
    actorUserId: string;
    actorPlatformRole: PlatformRole;
  }): Promise<MercadoPagoOAuthStatusDto> {
    const org = await this.assertCanManageOrganizationMp(
      input.organizationId,
      input.actorUserId,
      input.actorPlatformRole,
    );

    const connected = Boolean(org.mpAccessTokenEnc && org.mpUserId);
    return {
      organizationId: org.organizationId,
      oauthConfigured: this.isMpOAuthFullyConfigured(),
      sandboxMode: Boolean(this.config.sandboxMode),
      connected,
      mpUserId: connected ? org.mpUserId : null,
      liveMode: connected ? org.mpLiveMode : null,
      connectedAt: connected && org.mpConnectedAt ? org.mpConnectedAt.toISOString() : null,
      tokenExpiresAt: connected && org.mpTokenExpiresAt ? org.mpTokenExpiresAt.toISOString() : null,
      marketplaceFeePercent: this.config.marketplaceFeePercent,
    };
  }

  async createOrganizationMpOAuthUrl(input: {
    organizationId: string;
    actorUserId: string;
    actorPlatformRole: PlatformRole;
    returnPath?: string;
  }): Promise<MercadoPagoOAuthUrlDto> {
    await this.assertCanManageOrganizationMp(
      input.organizationId,
      input.actorUserId,
      input.actorPlatformRole,
    );

    if (!this.isMpOAuthFullyConfigured()) {
      throw AppError.serviceUnavailable(
        'Mercado Pago OAuth is not configured on this server',
        'mp_oauth_not_configured',
      );
    }

    const now = this.nowFn();
    const expiresAtMs = now.getTime() + MP_OAUTH_STATE_TTL_SECONDS * 1000;
    const stateId = randomBytes(24).toString('base64url');
    const { codeVerifier, codeChallenge } = generatePkcePair();
    const safeReturnPath = sanitizeOAuthReturnUrl(input.returnPath, '/gestion/sedes');

    await this.oauthStateStore.save(
      stateId,
      {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        codeVerifier,
        returnPath: safeReturnPath,
        expiresAtMs,
      },
      MP_OAUTH_STATE_TTL_SECONDS,
    );

    const authorizationUrl = this.oauthClient.buildAuthorizationUrl({
      state: stateId,
      codeChallenge,
    });

    return {
      authorizationUrl,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  async handleOrganizationMpOAuthCallback(input: {
    code?: string;
    state?: string;
    error?: string;
  }): Promise<{ redirectUrl: string }> {
    const stateData =
      typeof input.state === 'string' && input.state.trim().length > 0
        ? await this.oauthStateStore.consume(input.state.trim())
        : null;
    const returnPath = stateData?.returnPath ?? '/gestion/sedes';

    if (typeof input.error === 'string' && input.error.trim().length > 0) {
      return {
        redirectUrl: buildSafeOAuthWebRedirectUrl(this.config.webUrl, returnPath, 'cancelled'),
      };
    }

    if (
      !stateData ||
      typeof input.code !== 'string' ||
      input.code.trim().length === 0 ||
      !this.isMpOAuthFullyConfigured() ||
      !this.config.tokenEncryptionKey
    ) {
      return {
        redirectUrl: buildSafeOAuthWebRedirectUrl(this.config.webUrl, returnPath, 'error'),
      };
    }

    try {
      const now = this.nowFn();
      const credentials = await this.oauthClient.exchangeAuthorizationCode({
        code: input.code.trim(),
        codeVerifier: stateData.codeVerifier,
        testToken: Boolean(this.config.sandboxMode),
      });

      const mpAccessTokenEnc = encryptMpToken(
        credentials.accessToken,
        this.config.tokenEncryptionKey,
      );
      const mpRefreshTokenEnc = credentials.refreshToken
        ? encryptMpToken(credentials.refreshToken, this.config.tokenEncryptionKey)
        : null;
      const mpTokenExpiresAt = new Date(now.getTime() + credentials.expiresInSeconds * 1000);

      await this.repo.saveOrganizationMpOAuth({
        organizationId: stateData.organizationId,
        actorUserId: stateData.actorUserId,
        mpUserId: credentials.mpUserId,
        mpPublicKey: credentials.publicKey,
        mpAccessTokenEnc,
        mpRefreshTokenEnc,
        mpTokenExpiresAt,
        mpLiveMode: credentials.liveMode,
        connectedAt: now,
        recordAudit: true,
      });

      return {
        redirectUrl: buildSafeOAuthWebRedirectUrl(this.config.webUrl, returnPath, 'connected'),
      };
    } catch {
      this.logger?.warn(
        { organizationId: stateData.organizationId },
        'Failed to complete Mercado Pago OAuth authorization code exchange',
      );
      return {
        redirectUrl: buildSafeOAuthWebRedirectUrl(this.config.webUrl, returnPath, 'error'),
      };
    }
  }

  async disconnectOrganizationMpOAuth(input: {
    organizationId: string;
    actorUserId: string;
    actorPlatformRole: PlatformRole;
  }): Promise<MercadoPagoOAuthDisconnectDto> {
    await this.assertCanManageOrganizationMp(
      input.organizationId,
      input.actorUserId,
      input.actorPlatformRole,
    );

    await this.repo.clearOrganizationMpOAuth({
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
    });

    return {
      organizationId: input.organizationId,
      disconnected: true,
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
