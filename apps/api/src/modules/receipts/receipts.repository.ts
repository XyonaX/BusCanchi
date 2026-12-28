import type { BookingStatus, SportType } from '@canchi/shared';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';

export interface ReceiptBookingRecord {
  id: string;
  code: string;
  courtId: string;
  venueId: string;
  playerId: string | null;
  status: BookingStatus;
  startsAt: Date;
  endsAt: Date;
  totalPriceCents: number;
  paidOnlineCents: number;
  paidAtClubCents: number;
  receiptPdfKey: string | null;
  venueName: string;
  venueAddress: string;
  venueCity: string;
  venueProvince: string;
  courtName: string;
  sport: SportType;
  playerName: string | null;
  guestName: string | null;
}

export interface ReceiptsRepository {
  findBookingForReceipt(bookingId: string): Promise<ReceiptBookingRecord | null>;
  setReceiptPdfKey(bookingId: string, receiptPdfKey: string): Promise<void>;
}

export class PrismaReceiptsRepository implements ReceiptsRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  async findBookingForReceipt(bookingId: string): Promise<ReceiptBookingRecord | null> {
    const row = await this.client.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        code: true,
        courtId: true,
        playerId: true,
        status: true,
        startsAt: true,
        endsAt: true,
        totalPriceCents: true,
        paidOnlineCents: true,
        paidAtClubCents: true,
        receiptPdfKey: true,
        guestName: true,
        player: { select: { fullName: true } },
        court: {
          select: {
            name: true,
            sport: true,
            venueId: true,
            venue: {
              select: {
                name: true,
                address: true,
                city: true,
                province: true,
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
      courtId: row.courtId,
      venueId: row.court.venueId,
      playerId: row.playerId,
      status: row.status,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      totalPriceCents: row.totalPriceCents,
      paidOnlineCents: row.paidOnlineCents,
      paidAtClubCents: row.paidAtClubCents,
      receiptPdfKey: row.receiptPdfKey,
      venueName: row.court.venue.name,
      venueAddress: row.court.venue.address,
      venueCity: row.court.venue.city,
      venueProvince: row.court.venue.province,
      courtName: row.court.name,
      sport: row.court.sport,
      playerName: row.player?.fullName ?? null,
      guestName: row.guestName,
    };
  }

  async setReceiptPdfKey(bookingId: string, receiptPdfKey: string): Promise<void> {
    await this.client.booking.update({
      where: { id: bookingId },
      data: { receiptPdfKey },
    });
  }
}

export class InMemoryReceiptsRepository implements ReceiptsRepository {
  private readonly records = new Map<string, ReceiptBookingRecord>();

  seed(record: ReceiptBookingRecord): void {
    this.records.set(record.id, { ...record });
  }

  get(bookingId: string): ReceiptBookingRecord | undefined {
    const found = this.records.get(bookingId);
    return found ? { ...found } : undefined;
  }

  async findBookingForReceipt(bookingId: string): Promise<ReceiptBookingRecord | null> {
    const found = this.records.get(bookingId);
    return found ? { ...found } : null;
  }

  async setReceiptPdfKey(bookingId: string, receiptPdfKey: string): Promise<void> {
    const found = this.records.get(bookingId);
    if (found) {
      found.receiptPdfKey = receiptPdfKey;
    }
  }
}
