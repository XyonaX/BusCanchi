import { randomUUID } from 'node:crypto';
import { BookingStatus, PaymentMethod, PaymentProvider, PaymentStatus } from '@canchi/shared';
import type { Prisma, PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';
import { AppError } from '../../shared/errors/app-error';

export interface PayableBookingRecord {
  id: string;
  code: string;
  playerId: string | null;
  playerEmail: string | null;
  organizationId: string;
  venueId?: string;
  courtId?: string;
  startsAt?: Date;
  endsAt?: Date;
  cancelNoticeHours?: number;
  cancelledAt?: Date | null;
  cancelReason?: string | null;
  venueName: string;
  courtName: string;
  status: BookingStatus;
  payFullOnline: boolean;
  totalPriceCents: number;
  depositAmountCents: number;
  paidOnlineCents: number;
  expiresAt: Date | null;
}

export interface PaymentRecord {
  id: string;
  bookingId: string;
  provider: PaymentProvider;
  method: PaymentMethod;
  externalPaymentId: string | null;
  externalPreferenceId: string | null;
  amountCents: number;
  isRefund?: boolean;
  status: PaymentStatus;
  rawPayload?: Record<string, unknown> | null;
  paidAt: Date | null;
  createdAt: Date;
}

export interface BookingForRefundRecord {
  id: string;
  code: string;
  playerId: string | null;
  venueId: string;
  organizationId: string;
  courtId: string;
  startsAt: Date;
  endsAt: Date;
  cancelNoticeHours: number;
  status: BookingStatus;
  paidOnlineCents: number;
  cancelledAt: Date | null;
  payments: PaymentRecord[];
}

export interface RecordRefundInput {
  bookingId: string;
  venueId: string;
  organizationId: string;
  actorUserId: string;
  originalPaymentId: string;
  externalRefundPaymentId: string;
  amountCents: number;
  isPartial: boolean;
  reason: string | null;
  rawPayload: Record<string, unknown>;
  refundedAt: Date;
}

export interface RecordRefundResult {
  duplicate: boolean;
  bookingStatus: BookingStatus;
  totalRefundedCents: number;
  payment: PaymentRecord;
}

export interface ApplyWebhookPaymentInput {
  bookingId: string;
  externalPaymentId: string;
  mappedStatus: PaymentStatus;
  amountCents: number;
  rawPayload: Record<string, unknown>;
  paidAt: Date | null;
}

export interface ApplyWebhookPaymentResult {
  duplicate: boolean;
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
  statusChanged?: boolean;
  venueId?: string;
  courtId?: string;
  startsAt?: Date;
  endsAt?: Date;
}

export interface OrganizationMpOAuthRecord {
  organizationId: string;
  ownerId: string;
  mpUserId: string | null;
  mpPublicKey: string | null;
  mpAccessTokenEnc: string | null;
  mpRefreshTokenEnc: string | null;
  mpTokenExpiresAt: Date | null;
  mpLiveMode: boolean | null;
  mpConnectedAt: Date | null;
}

export interface SaveOrganizationMpOAuthInput {
  organizationId: string;
  actorUserId?: string;
  mpUserId: string;
  mpPublicKey: string | null;
  mpAccessTokenEnc: string;
  mpRefreshTokenEnc: string | null;
  mpTokenExpiresAt: Date;
  mpLiveMode: boolean | null;
  connectedAt?: Date;
  recordAudit?: boolean;
}

export interface PaymentsRepository {
  findBookingForCheckout(bookingId: string): Promise<PayableBookingRecord | null>;
  findBookingForRefund(bookingId: string): Promise<BookingForRefundRecord | null>;
  createPendingPreferencePayment(input: {
    bookingId: string;
    externalPreferenceId: string;
    amountCents: number;
    rawPayload: Record<string, unknown>;
  }): Promise<PaymentRecord>;
  findPaymentByExternalId(externalPaymentId: string): Promise<PaymentRecord | null>;
  applyWebhookPayment(input: ApplyWebhookPaymentInput): Promise<ApplyWebhookPaymentResult>;
  recordRefundTransaction(input: RecordRefundInput): Promise<RecordRefundResult>;
  findOrganizationMpOAuth(organizationId: string): Promise<OrganizationMpOAuthRecord | null>;
  findOrganizationMpOAuthByMpUserId(mpUserId: string): Promise<OrganizationMpOAuthRecord | null>;
  saveOrganizationMpOAuth(input: SaveOrganizationMpOAuthInput): Promise<OrganizationMpOAuthRecord>;
  clearOrganizationMpOAuth(input: { organizationId: string; actorUserId: string }): Promise<void>;
}

export class PrismaPaymentsRepository implements PaymentsRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient = getPrismaClient()) {
    this.prisma = prisma;
  }

  async findBookingForCheckout(bookingId: string): Promise<PayableBookingRecord | null> {
    const row = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        player: { select: { email: true } },
        court: {
          select: {
            name: true,
            venue: {
              select: {
                name: true,
                organizationId: true,
              },
            },
          },
        },
      },
    });

    if (!row) return null;

    return {
      id: row.id,
      code: row.code,
      playerId: row.playerId,
      playerEmail: row.player?.email ?? null,
      organizationId: row.court.venue.organizationId,
      venueName: row.court.venue.name,
      courtName: row.court.name,
      status: row.status as BookingStatus,
      payFullOnline: row.payFullOnline,
      totalPriceCents: row.totalPriceCents,
      depositAmountCents: row.depositAmountCents,
      paidOnlineCents: row.paidOnlineCents,
      expiresAt: row.expiresAt,
    };
  }

  async findBookingForRefund(bookingId: string): Promise<BookingForRefundRecord | null> {
    const row = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        court: {
          select: {
            id: true,
            venue: {
              select: {
                id: true,
                organizationId: true,
                cancelNoticeHours: true,
              },
            },
          },
        },
        payments: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!row) return null;

    return {
      id: row.id,
      code: row.code,
      playerId: row.playerId,
      venueId: row.court.venue.id,
      organizationId: row.court.venue.organizationId,
      courtId: row.court.id,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      cancelNoticeHours: row.court.venue.cancelNoticeHours,
      status: row.status as BookingStatus,
      paidOnlineCents: row.paidOnlineCents,
      cancelledAt: row.cancelledAt,
      payments: row.payments.map((p) => ({
        id: p.id,
        bookingId: p.bookingId,
        provider: p.provider as PaymentProvider,
        method: p.method as PaymentMethod,
        externalPaymentId: p.externalPaymentId,
        externalPreferenceId: p.externalPreferenceId,
        amountCents: p.amountCents,
        isRefund: p.isRefund,
        status: p.status as PaymentStatus,
        rawPayload:
          p.rawPayload && typeof p.rawPayload === 'object' && !Array.isArray(p.rawPayload)
            ? (p.rawPayload as Record<string, unknown>)
            : null,
        paidAt: p.paidAt,
        createdAt: p.createdAt,
      })),
    };
  }

  async createPendingPreferencePayment(input: {
    bookingId: string;
    externalPreferenceId: string;
    amountCents: number;
    rawPayload: Record<string, unknown>;
  }): Promise<PaymentRecord> {
    const row = await this.prisma.payment.create({
      data: {
        bookingId: input.bookingId,
        provider: PaymentProvider.MERCADO_PAGO,
        method: PaymentMethod.MERCADO_PAGO,
        externalPreferenceId: input.externalPreferenceId,
        amountCents: input.amountCents,
        status: PaymentStatus.PENDING,
        rawPayload: input.rawPayload as Prisma.InputJsonValue,
      },
    });

    return {
      id: row.id,
      bookingId: row.bookingId,
      provider: row.provider as PaymentProvider,
      method: row.method as PaymentMethod,
      externalPaymentId: row.externalPaymentId,
      externalPreferenceId: row.externalPreferenceId,
      amountCents: row.amountCents,
      status: row.status as PaymentStatus,
      paidAt: row.paidAt,
      createdAt: row.createdAt,
    };
  }

  async findPaymentByExternalId(externalPaymentId: string): Promise<PaymentRecord | null> {
    const row = await this.prisma.payment.findUnique({
      where: { externalPaymentId },
    });
    if (!row) return null;
    return {
      id: row.id,
      bookingId: row.bookingId,
      provider: row.provider as PaymentProvider,
      method: row.method as PaymentMethod,
      externalPaymentId: row.externalPaymentId,
      externalPreferenceId: row.externalPreferenceId,
      amountCents: row.amountCents,
      status: row.status as PaymentStatus,
      paidAt: row.paidAt,
      createdAt: row.createdAt,
    };
  }

  async applyWebhookPayment(input: ApplyWebhookPaymentInput): Promise<ApplyWebhookPaymentResult> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.payment.findUnique({
        where: { externalPaymentId: input.externalPaymentId },
      });

      const booking = await tx.booking.findUnique({
        where: { id: input.bookingId },
        include: {
          court: {
            select: {
              id: true,
              venueId: true,
            },
          },
        },
      });

      if (!booking) {
        throw AppError.notFound('Booking referenced by webhook was not found');
      }

      if (existing && existing.status === input.mappedStatus) {
        return {
          duplicate: true,
          bookingStatus: booking.status as BookingStatus,
          paymentStatus: existing.status as PaymentStatus,
          statusChanged: false,
          venueId: booking.court.venueId,
          courtId: booking.court.id,
          startsAt: booking.startsAt,
          endsAt: booking.endsAt,
        };
      }

      if (existing) {
        await tx.payment.update({
          where: { id: existing.id },
          data: {
            status: input.mappedStatus,
            rawPayload: input.rawPayload as Prisma.InputJsonValue,
            ...(input.paidAt ? { paidAt: input.paidAt } : {}),
          },
        });
      } else {
        await tx.payment.create({
          data: {
            bookingId: input.bookingId,
            provider: PaymentProvider.MERCADO_PAGO,
            method: PaymentMethod.MERCADO_PAGO,
            externalPaymentId: input.externalPaymentId,
            amountCents: input.amountCents,
            status: input.mappedStatus,
            rawPayload: input.rawPayload as Prisma.InputJsonValue,
            paidAt: input.paidAt,
          },
        });
      }

      let nextBookingStatus = booking.status as BookingStatus;
      let statusChanged = false;

      if (
        input.mappedStatus === PaymentStatus.APPROVED &&
        booking.status === BookingStatus.PENDING_PAYMENT
      ) {
        nextBookingStatus = BookingStatus.CONFIRMED;
        statusChanged = true;
        await tx.booking.update({
          where: { id: booking.id },
          data: {
            status: BookingStatus.CONFIRMED,
            paidOnlineCents: booking.paidOnlineCents + input.amountCents,
          },
        });
      } else if (
        input.mappedStatus === PaymentStatus.REFUNDED &&
        booking.status === BookingStatus.CONFIRMED
      ) {
        nextBookingStatus = BookingStatus.REFUNDED;
        statusChanged = true;
        await tx.booking.update({
          where: { id: booking.id },
          data: { status: BookingStatus.REFUNDED },
        });
      }

      return {
        duplicate: false,
        bookingStatus: nextBookingStatus,
        paymentStatus: input.mappedStatus,
        statusChanged,
        venueId: booking.court.venueId,
        courtId: booking.court.id,
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
      };
    });
  }

  async recordRefundTransaction(input: RecordRefundInput): Promise<RecordRefundResult> {
    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({
        where: { id: input.bookingId },
        include: { payments: { orderBy: { createdAt: 'asc' } } },
      });

      if (!booking) {
        throw AppError.notFound('Booking not found', 'booking_not_found');
      }

      const mapRow = (p: (typeof booking.payments)[number]): PaymentRecord => ({
        id: p.id,
        bookingId: p.bookingId,
        provider: p.provider as PaymentProvider,
        method: p.method as PaymentMethod,
        externalPaymentId: p.externalPaymentId,
        externalPreferenceId: p.externalPreferenceId,
        amountCents: p.amountCents,
        isRefund: p.isRefund,
        status: p.status as PaymentStatus,
        rawPayload:
          p.rawPayload && typeof p.rawPayload === 'object' && !Array.isArray(p.rawPayload)
            ? (p.rawPayload as Record<string, unknown>)
            : null,
        paidAt: p.paidAt,
        createdAt: p.createdAt,
      });

      const refundPayments = booking.payments.filter(
        (p) => p.isRefund && p.status === PaymentStatus.REFUNDED,
      );
      const alreadyRefunded = refundPayments.reduce((sum, p) => sum + p.amountCents, 0);

      const existingByExternal = booking.payments.find(
        (p) => p.externalPaymentId === input.externalRefundPaymentId,
      );
      if (existingByExternal) {
        return {
          duplicate: true,
          bookingStatus: booking.status as BookingStatus,
          totalRefundedCents: alreadyRefunded,
          payment: mapRow(existingByExternal),
        };
      }

      if (
        !input.isPartial &&
        alreadyRefunded >= booking.paidOnlineCents &&
        refundPayments.length > 0
      ) {
        const lastRefund = refundPayments[refundPayments.length - 1]!;
        return {
          duplicate: true,
          bookingStatus: booking.status as BookingStatus,
          totalRefundedCents: alreadyRefunded,
          payment: mapRow(lastRefund),
        };
      }

      const createdRefund = await tx.payment.create({
        data: {
          bookingId: input.bookingId,
          recordedByUserId: input.actorUserId,
          provider: PaymentProvider.MERCADO_PAGO,
          method: PaymentMethod.MERCADO_PAGO,
          externalPaymentId: input.externalRefundPaymentId,
          amountCents: input.amountCents,
          isRefund: true,
          status: PaymentStatus.REFUNDED,
          rawPayload: input.rawPayload as Prisma.InputJsonValue,
          paidAt: input.refundedAt,
        },
      });

      const nextTotalRefunded = alreadyRefunded + input.amountCents;
      const originalStatus =
        nextTotalRefunded >= booking.paidOnlineCents
          ? PaymentStatus.REFUNDED
          : PaymentStatus.PARTIALLY_REFUNDED;

      await tx.payment.update({
        where: { id: input.originalPaymentId },
        data: { status: originalStatus },
      });

      await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: BookingStatus.REFUNDED,
          ...(booking.cancelledAt === null ? { cancelledAt: input.refundedAt } : {}),
          ...(booking.cancelReason === null && input.reason ? { cancelReason: input.reason } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: input.actorUserId,
          organizationId: input.organizationId,
          venueId: input.venueId,
          entityType: 'Booking',
          entityId: booking.id,
          action: input.isPartial ? 'BOOKING_PARTIAL_REFUND' : 'BOOKING_REFUND',
          previousState: {
            status: booking.status,
            paidOnlineCents: booking.paidOnlineCents,
            totalRefundedCents: alreadyRefunded,
          },
          newState: {
            status: BookingStatus.REFUNDED,
            paidOnlineCents: booking.paidOnlineCents,
            refundedAmountCents: input.amountCents,
            totalRefundedCents: nextTotalRefunded,
            originalPaymentStatus: originalStatus,
          },
          reason: input.reason,
        },
      });

      return {
        duplicate: false,
        bookingStatus: BookingStatus.REFUNDED,
        totalRefundedCents: nextTotalRefunded,
        payment: mapRow(createdRefund),
      };
    });
  }

  async findOrganizationMpOAuth(organizationId: string): Promise<OrganizationMpOAuthRecord | null> {
    const row = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true,
        ownerId: true,
        mpUserId: true,
        mpPublicKey: true,
        mpAccessTokenEnc: true,
        mpRefreshTokenEnc: true,
        mpTokenExpiresAt: true,
        mpLiveMode: true,
        mpConnectedAt: true,
      },
    });
    if (!row) return null;
    return {
      organizationId: row.id,
      ownerId: row.ownerId,
      mpUserId: row.mpUserId,
      mpPublicKey: row.mpPublicKey,
      mpAccessTokenEnc: row.mpAccessTokenEnc,
      mpRefreshTokenEnc: row.mpRefreshTokenEnc,
      mpTokenExpiresAt: row.mpTokenExpiresAt,
      mpLiveMode: row.mpLiveMode,
      mpConnectedAt: row.mpConnectedAt,
    };
  }

  async findOrganizationMpOAuthByMpUserId(
    mpUserId: string,
  ): Promise<OrganizationMpOAuthRecord | null> {
    const row = await this.prisma.organization.findFirst({
      where: { mpUserId },
      orderBy: { mpConnectedAt: 'desc' },
      select: {
        id: true,
        ownerId: true,
        mpUserId: true,
        mpPublicKey: true,
        mpAccessTokenEnc: true,
        mpRefreshTokenEnc: true,
        mpTokenExpiresAt: true,
        mpLiveMode: true,
        mpConnectedAt: true,
      },
    });
    if (!row) return null;
    return {
      organizationId: row.id,
      ownerId: row.ownerId,
      mpUserId: row.mpUserId,
      mpPublicKey: row.mpPublicKey,
      mpAccessTokenEnc: row.mpAccessTokenEnc,
      mpRefreshTokenEnc: row.mpRefreshTokenEnc,
      mpTokenExpiresAt: row.mpTokenExpiresAt,
      mpLiveMode: row.mpLiveMode,
      mpConnectedAt: row.mpConnectedAt,
    };
  }

  async saveOrganizationMpOAuth(
    input: SaveOrganizationMpOAuthInput,
  ): Promise<OrganizationMpOAuthRecord> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.organization.update({
        where: { id: input.organizationId },
        data: {
          mpUserId: input.mpUserId,
          mpPublicKey: input.mpPublicKey,
          mpAccessTokenEnc: input.mpAccessTokenEnc,
          mpRefreshTokenEnc: input.mpRefreshTokenEnc,
          mpTokenExpiresAt: input.mpTokenExpiresAt,
          mpLiveMode: input.mpLiveMode,
          ...(input.connectedAt ? { mpConnectedAt: input.connectedAt } : {}),
        },
        select: {
          id: true,
          ownerId: true,
          mpUserId: true,
          mpPublicKey: true,
          mpAccessTokenEnc: true,
          mpRefreshTokenEnc: true,
          mpTokenExpiresAt: true,
          mpLiveMode: true,
          mpConnectedAt: true,
        },
      });

      if (input.recordAudit !== false) {
        await tx.auditLog.create({
          data: {
            actorId: input.actorUserId ?? null,
            organizationId: input.organizationId,
            entityType: 'Organization',
            entityId: input.organizationId,
            action: 'ORGANIZATION_MP_OAUTH_CONNECTED',
            newState: {
              mpUserId: input.mpUserId,
              mpLiveMode: input.mpLiveMode,
              mpTokenExpiresAt: input.mpTokenExpiresAt.toISOString(),
            },
          },
        });
      }

      return {
        organizationId: updated.id,
        ownerId: updated.ownerId,
        mpUserId: updated.mpUserId,
        mpPublicKey: updated.mpPublicKey,
        mpAccessTokenEnc: updated.mpAccessTokenEnc,
        mpRefreshTokenEnc: updated.mpRefreshTokenEnc,
        mpTokenExpiresAt: updated.mpTokenExpiresAt,
        mpLiveMode: updated.mpLiveMode,
        mpConnectedAt: updated.mpConnectedAt,
      };
    });
  }

  async clearOrganizationMpOAuth(input: {
    organizationId: string;
    actorUserId: string;
  }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.organization.findUnique({
        where: { id: input.organizationId },
        select: { mpUserId: true, mpLiveMode: true },
      });

      await tx.organization.update({
        where: { id: input.organizationId },
        data: {
          mpUserId: null,
          mpPublicKey: null,
          mpAccessTokenEnc: null,
          mpRefreshTokenEnc: null,
          mpTokenExpiresAt: null,
          mpLiveMode: null,
          mpConnectedAt: null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: input.actorUserId,
          organizationId: input.organizationId,
          entityType: 'Organization',
          entityId: input.organizationId,
          action: 'ORGANIZATION_MP_OAUTH_DISCONNECTED',
          previousState: {
            mpUserId: existing?.mpUserId ?? null,
            mpLiveMode: existing?.mpLiveMode ?? null,
          },
          newState: {
            connected: false,
          },
        },
      });
    });
  }
}

export class InMemoryPaymentsRepository implements PaymentsRepository {
  public readonly bookings = new Map<string, PayableBookingRecord>();
  public readonly payments: PaymentRecord[] = [];
  public readonly auditLogs: Array<Record<string, unknown>> = [];
  public readonly organizationMpOAuth = new Map<string, OrganizationMpOAuthRecord>();

  async findBookingForCheckout(bookingId: string): Promise<PayableBookingRecord | null> {
    return this.bookings.get(bookingId) ?? null;
  }

  async findBookingForRefund(bookingId: string): Promise<BookingForRefundRecord | null> {
    const booking = this.bookings.get(bookingId);
    if (!booking) return null;

    return {
      id: booking.id,
      code: booking.code,
      playerId: booking.playerId,
      venueId: booking.venueId ?? booking.organizationId,
      organizationId: booking.organizationId,
      courtId: booking.courtId ?? booking.id,
      startsAt: booking.startsAt ?? new Date(Date.now() + 24 * 3_600_000),
      endsAt: booking.endsAt ?? new Date(Date.now() + 25 * 3_600_000),
      cancelNoticeHours: booking.cancelNoticeHours ?? 6,
      status: booking.status,
      paidOnlineCents: booking.paidOnlineCents,
      cancelledAt: booking.cancelledAt ?? null,
      payments: this.payments
        .filter((p) => p.bookingId === bookingId)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((p) => ({ ...p })),
    };
  }

  async createPendingPreferencePayment(input: {
    bookingId: string;
    externalPreferenceId: string;
    amountCents: number;
  }): Promise<PaymentRecord> {
    const record: PaymentRecord = {
      id: randomUUID(),
      bookingId: input.bookingId,
      provider: PaymentProvider.MERCADO_PAGO,
      method: PaymentMethod.MERCADO_PAGO,
      externalPaymentId: null,
      externalPreferenceId: input.externalPreferenceId,
      amountCents: input.amountCents,
      status: PaymentStatus.PENDING,
      paidAt: null,
      createdAt: new Date(),
    };
    this.payments.push(record);
    return record;
  }

  async findPaymentByExternalId(externalPaymentId: string): Promise<PaymentRecord | null> {
    return this.payments.find((p) => p.externalPaymentId === externalPaymentId) ?? null;
  }

  async applyWebhookPayment(input: ApplyWebhookPaymentInput): Promise<ApplyWebhookPaymentResult> {
    const booking = this.bookings.get(input.bookingId);
    if (!booking) {
      throw AppError.notFound('Booking referenced by webhook was not found');
    }

    const existing = this.payments.find((p) => p.externalPaymentId === input.externalPaymentId);
    if (existing && existing.status === input.mappedStatus) {
      return {
        duplicate: true,
        bookingStatus: booking.status,
        paymentStatus: existing.status,
        statusChanged: false,
        venueId: booking.venueId,
        courtId: booking.courtId,
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
      };
    }

    if (existing) {
      existing.status = input.mappedStatus;
      if (input.paidAt) existing.paidAt = input.paidAt;
    } else {
      this.payments.push({
        id: randomUUID(),
        bookingId: input.bookingId,
        provider: PaymentProvider.MERCADO_PAGO,
        method: PaymentMethod.MERCADO_PAGO,
        externalPaymentId: input.externalPaymentId,
        externalPreferenceId: null,
        amountCents: input.amountCents,
        status: input.mappedStatus,
        paidAt: input.paidAt,
        createdAt: new Date(),
      });
    }

    let statusChanged = false;
    if (
      input.mappedStatus === PaymentStatus.APPROVED &&
      booking.status === BookingStatus.PENDING_PAYMENT
    ) {
      booking.status = BookingStatus.CONFIRMED;
      booking.paidOnlineCents += input.amountCents;
      statusChanged = true;
    } else if (
      input.mappedStatus === PaymentStatus.REFUNDED &&
      booking.status === BookingStatus.CONFIRMED
    ) {
      booking.status = BookingStatus.REFUNDED;
      statusChanged = true;
    }

    return {
      duplicate: false,
      bookingStatus: booking.status,
      paymentStatus: input.mappedStatus,
      statusChanged,
      venueId: booking.venueId,
      courtId: booking.courtId,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
    };
  }

  async recordRefundTransaction(input: RecordRefundInput): Promise<RecordRefundResult> {
    const booking = this.bookings.get(input.bookingId);
    if (!booking) {
      throw AppError.notFound('Booking not found', 'booking_not_found');
    }

    const refundPayments = this.payments.filter(
      (p) =>
        p.bookingId === input.bookingId &&
        p.isRefund === true &&
        p.status === PaymentStatus.REFUNDED,
    );
    const alreadyRefunded = refundPayments.reduce((sum, p) => sum + p.amountCents, 0);

    const existingByExternal = this.payments.find(
      (p) => p.externalPaymentId === input.externalRefundPaymentId,
    );
    if (existingByExternal) {
      return {
        duplicate: true,
        bookingStatus: booking.status,
        totalRefundedCents: alreadyRefunded,
        payment: { ...existingByExternal },
      };
    }

    if (
      !input.isPartial &&
      alreadyRefunded >= booking.paidOnlineCents &&
      refundPayments.length > 0
    ) {
      const lastRefund = refundPayments[refundPayments.length - 1]!;
      return {
        duplicate: true,
        bookingStatus: booking.status,
        totalRefundedCents: alreadyRefunded,
        payment: { ...lastRefund },
      };
    }

    const createdRefund: PaymentRecord = {
      id: randomUUID(),
      bookingId: input.bookingId,
      provider: PaymentProvider.MERCADO_PAGO,
      method: PaymentMethod.MERCADO_PAGO,
      externalPaymentId: input.externalRefundPaymentId,
      externalPreferenceId: null,
      amountCents: input.amountCents,
      isRefund: true,
      status: PaymentStatus.REFUNDED,
      rawPayload: input.rawPayload,
      paidAt: input.refundedAt,
      createdAt: new Date(),
    };
    this.payments.push(createdRefund);

    const nextTotalRefunded = alreadyRefunded + input.amountCents;
    const originalStatus =
      nextTotalRefunded >= booking.paidOnlineCents
        ? PaymentStatus.REFUNDED
        : PaymentStatus.PARTIALLY_REFUNDED;

    const original = this.payments.find((p) => p.id === input.originalPaymentId);
    if (original) {
      original.status = originalStatus;
    }

    const previousStatus = booking.status;
    booking.status = BookingStatus.REFUNDED;
    if (!booking.cancelledAt) {
      booking.cancelledAt = input.refundedAt;
    }
    if (!booking.cancelReason && input.reason) {
      booking.cancelReason = input.reason;
    }

    this.auditLogs.push({
      actorId: input.actorUserId,
      organizationId: input.organizationId,
      venueId: input.venueId,
      entityType: 'Booking',
      entityId: booking.id,
      action: input.isPartial ? 'BOOKING_PARTIAL_REFUND' : 'BOOKING_REFUND',
      previousState: {
        status: previousStatus,
        paidOnlineCents: booking.paidOnlineCents,
        totalRefundedCents: alreadyRefunded,
      },
      newState: {
        status: BookingStatus.REFUNDED,
        paidOnlineCents: booking.paidOnlineCents,
        refundedAmountCents: input.amountCents,
        totalRefundedCents: nextTotalRefunded,
        originalPaymentStatus: originalStatus,
      },
      reason: input.reason,
    });

    return {
      duplicate: false,
      bookingStatus: BookingStatus.REFUNDED,
      totalRefundedCents: nextTotalRefunded,
      payment: { ...createdRefund },
    };
  }

  async findOrganizationMpOAuth(organizationId: string): Promise<OrganizationMpOAuthRecord | null> {
    const found = this.organizationMpOAuth.get(organizationId);
    return found ? { ...found } : null;
  }

  async findOrganizationMpOAuthByMpUserId(
    mpUserId: string,
  ): Promise<OrganizationMpOAuthRecord | null> {
    for (const record of this.organizationMpOAuth.values()) {
      if (record.mpUserId === mpUserId) {
        return { ...record };
      }
    }
    return null;
  }

  async saveOrganizationMpOAuth(
    input: SaveOrganizationMpOAuthInput,
  ): Promise<OrganizationMpOAuthRecord> {
    const existing = this.organizationMpOAuth.get(input.organizationId);
    const updated: OrganizationMpOAuthRecord = {
      organizationId: input.organizationId,
      ownerId: existing?.ownerId ?? input.actorUserId ?? randomUUID(),
      mpUserId: input.mpUserId,
      mpPublicKey: input.mpPublicKey,
      mpAccessTokenEnc: input.mpAccessTokenEnc,
      mpRefreshTokenEnc: input.mpRefreshTokenEnc,
      mpTokenExpiresAt: input.mpTokenExpiresAt,
      mpLiveMode: input.mpLiveMode,
      mpConnectedAt: input.connectedAt ?? existing?.mpConnectedAt ?? new Date(),
    };
    this.organizationMpOAuth.set(input.organizationId, updated);

    if (input.recordAudit !== false) {
      this.auditLogs.push({
        actorId: input.actorUserId ?? null,
        organizationId: input.organizationId,
        entityType: 'Organization',
        entityId: input.organizationId,
        action: 'ORGANIZATION_MP_OAUTH_CONNECTED',
        newState: {
          mpUserId: input.mpUserId,
          mpLiveMode: input.mpLiveMode,
          mpTokenExpiresAt: input.mpTokenExpiresAt.toISOString(),
        },
      });
    }

    return { ...updated };
  }

  async clearOrganizationMpOAuth(input: {
    organizationId: string;
    actorUserId: string;
  }): Promise<void> {
    const existing = this.organizationMpOAuth.get(input.organizationId);
    if (!existing) return;

    this.organizationMpOAuth.set(input.organizationId, {
      ...existing,
      mpUserId: null,
      mpPublicKey: null,
      mpAccessTokenEnc: null,
      mpRefreshTokenEnc: null,
      mpTokenExpiresAt: null,
      mpLiveMode: null,
      mpConnectedAt: null,
    });

    this.auditLogs.push({
      actorId: input.actorUserId,
      organizationId: input.organizationId,
      entityType: 'Organization',
      entityId: input.organizationId,
      action: 'ORGANIZATION_MP_OAUTH_DISCONNECTED',
      previousState: {
        mpUserId: existing.mpUserId,
        mpLiveMode: existing.mpLiveMode,
      },
      newState: { connected: false },
    });
  }
}
