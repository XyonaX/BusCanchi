import { BookingStatus, PlatformRole } from '@canchi/shared';
import { AppError } from '../../shared/errors/app-error';
import type { RbacRepository } from '../../shared/middlewares/rbac.repository';
import { generateBookingReceiptPdf } from './receipt-pdf.generator';
import type { ReceiptStorage } from './receipt-storage';
import type { ReceiptBookingRecord, ReceiptsRepository } from './receipts.repository';

const ELIGIBLE_RECEIPT_STATUSES = new Set<BookingStatus>([
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.COMPLETED,
]);

export interface ReceiptPdfResult {
  bookingCode: string;
  filename: string;
  buffer: Buffer;
  fromStorage: boolean;
}

export class ReceiptsService {
  private readonly repo: ReceiptsRepository;
  private readonly storage: ReceiptStorage;
  private readonly rbacRepo: RbacRepository;

  constructor(repo: ReceiptsRepository, storage: ReceiptStorage, rbacRepo: RbacRepository) {
    this.repo = repo;
    this.storage = storage;
    this.rbacRepo = rbacRepo;
  }

  private async canAccessBooking(
    booking: ReceiptBookingRecord,
    actorUserId: string,
    actorPlatformRole: PlatformRole,
  ): Promise<boolean> {
    if (actorPlatformRole === PlatformRole.PLATFORM_ADMIN) return true;
    if (booking.playerId === actorUserId) return true;

    const venueAccess = await this.rbacRepo.findVenueAccess(booking.venueId);
    if (!venueAccess) return false;
    if (venueAccess.ownerId === actorUserId) return true;

    const roles = await this.rbacRepo.findUserVenueRoles(
      actorUserId,
      booking.venueId,
      venueAccess.organizationId,
    );
    return roles.length > 0;
  }

  private async createAndPersistPdf(booking: ReceiptBookingRecord): Promise<{
    key: string;
    buffer: Buffer;
  }> {
    const buffer = await generateBookingReceiptPdf({
      bookingCode: booking.code,
      status: booking.status,
      venueName: booking.venueName,
      venueAddress: booking.venueAddress,
      venueCity: booking.venueCity,
      venueProvince: booking.venueProvince,
      courtName: booking.courtName,
      sport: booking.sport,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      totalPriceCents: booking.totalPriceCents,
      paidOnlineCents: booking.paidOnlineCents,
      paidAtClubCents: booking.paidAtClubCents,
      playerName: booking.playerName,
      guestName: booking.guestName,
    });

    const key = `receipt-${booking.code}.pdf`;
    await this.storage.putPdf(key, buffer);
    await this.repo.setReceiptPdfKey(booking.id, key);

    return { key, buffer };
  }

  async generateAndStoreReceipt(bookingId: string): Promise<{ key: string; sizeBytes: number }> {
    const booking = await this.repo.findBookingForReceipt(bookingId);
    if (!booking) {
      throw AppError.notFound('Booking not found', 'booking_not_found');
    }
    if (!ELIGIBLE_RECEIPT_STATUSES.has(booking.status)) {
      throw AppError.conflict(
        `Receipt is not available for bookings with status ${booking.status}`,
        undefined,
        'receipt_not_available',
      );
    }

    const { key, buffer } = await this.createAndPersistPdf(booking);
    return { key, sizeBytes: buffer.byteLength };
  }

  async getReceiptPdf(
    bookingId: string,
    actorUserId: string,
    actorPlatformRole: PlatformRole,
  ): Promise<ReceiptPdfResult> {
    const booking = await this.repo.findBookingForReceipt(bookingId);
    if (!booking) {
      throw AppError.notFound('Booking not found', 'booking_not_found');
    }

    const allowed = await this.canAccessBooking(booking, actorUserId, actorPlatformRole);
    if (!allowed) {
      throw AppError.forbidden('You do not have access to this receipt', 'booking_forbidden');
    }

    if (!ELIGIBLE_RECEIPT_STATUSES.has(booking.status)) {
      throw AppError.conflict(
        `Receipt is not available for bookings with status ${booking.status}`,
        undefined,
        'receipt_not_available',
      );
    }

    if (booking.receiptPdfKey) {
      const stored = await this.storage.getPdf(booking.receiptPdfKey);
      if (stored) {
        return {
          bookingCode: booking.code,
          filename: `comprobante-${booking.code}.pdf`,
          buffer: stored,
          fromStorage: true,
        };
      }
    }

    const generated = await this.createAndPersistPdf(booking);
    return {
      bookingCode: booking.code,
      filename: `comprobante-${booking.code}.pdf`,
      buffer: generated.buffer,
      fromStorage: false,
    };
  }
}
