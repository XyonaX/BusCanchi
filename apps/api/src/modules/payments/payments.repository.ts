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
  status: PaymentStatus;
  paidAt: Date | null;
  createdAt: Date;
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
}

export interface PaymentsRepository {
  findBookingForCheckout(bookingId: string): Promise<PayableBookingRecord | null>;
  createPendingPreferencePayment(input: {
    bookingId: string;
    externalPreferenceId: string;
    amountCents: number;
    rawPayload: Record<string, unknown>;
  }): Promise<PaymentRecord>;
  findPaymentByExternalId(externalPaymentId: string): Promise<PaymentRecord | null>;
  applyWebhookPayment(input: ApplyWebhookPaymentInput): Promise<ApplyWebhookPaymentResult>;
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
      });

      if (!booking) {
        throw AppError.notFound('Booking referenced by webhook was not found');
      }

      if (existing && existing.status === input.mappedStatus) {
        return {
          duplicate: true,
          bookingStatus: booking.status as BookingStatus,
          paymentStatus: existing.status as PaymentStatus,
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

      if (
        input.mappedStatus === PaymentStatus.APPROVED &&
        booking.status === BookingStatus.PENDING_PAYMENT
      ) {
        nextBookingStatus = BookingStatus.CONFIRMED;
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
        await tx.booking.update({
          where: { id: booking.id },
          data: { status: BookingStatus.REFUNDED },
        });
      }

      return {
        duplicate: false,
        bookingStatus: nextBookingStatus,
        paymentStatus: input.mappedStatus,
      };
    });
  }
}

export class InMemoryPaymentsRepository implements PaymentsRepository {
  public readonly bookings = new Map<string, PayableBookingRecord>();
  public readonly payments: PaymentRecord[] = [];

  async findBookingForCheckout(bookingId: string): Promise<PayableBookingRecord | null> {
    return this.bookings.get(bookingId) ?? null;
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

    if (
      input.mappedStatus === PaymentStatus.APPROVED &&
      booking.status === BookingStatus.PENDING_PAYMENT
    ) {
      booking.status = BookingStatus.CONFIRMED;
      booking.paidOnlineCents += input.amountCents;
    } else if (
      input.mappedStatus === PaymentStatus.REFUNDED &&
      booking.status === BookingStatus.CONFIRMED
    ) {
      booking.status = BookingStatus.REFUNDED;
    }

    return {
      duplicate: false,
      bookingStatus: booking.status,
      paymentStatus: input.mappedStatus,
    };
  }
}
