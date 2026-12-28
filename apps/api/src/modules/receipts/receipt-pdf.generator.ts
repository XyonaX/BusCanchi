import {
  ARGENTINA_TIMEZONE,
  formatArsFromCents,
  type BookingStatus,
  type SportType,
} from '@canchi/shared';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export interface ReceiptPdfInput {
  bookingCode: string;
  status: BookingStatus;
  venueName: string;
  venueAddress: string;
  venueCity: string;
  venueProvince: string;
  courtName: string;
  sport: SportType;
  startsAt: Date;
  endsAt: Date;
  totalPriceCents: number;
  paidOnlineCents: number;
  paidAtClubCents: number;
  playerName: string | null;
  guestName: string | null;
}

const SPORT_LABELS: Readonly<Record<SportType, string>> = {
  PADEL: 'Pádel',
  FUTBOL_5: 'Fútbol 5',
  FUTBOL_7: 'Fútbol 7',
  FUTBOL_9: 'Fútbol 9',
  FUTBOL_11: 'Fútbol 11',
};

const dateTimeFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  dateStyle: 'full',
});

const timeFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * Generates a branded A4 PDF booking receipt containing venue/court details,
 * ARS payment breakdown, booking code, and a scannable verification QR code.
 */
export async function generateBookingReceiptPdf(input: ReceiptPdfInput): Promise<Buffer> {
  const qrPayload = `canchi:booking:${input.bookingCode}`;
  const qrBuffer = await QRCode.toBuffer(qrPayload, {
    type: 'png',
    width: 240,
    margin: 1,
    color: {
      dark: '#071A14',
      light: '#FFFFFF',
    },
  });

  const remainingCents = Math.max(
    0,
    input.totalPriceCents - input.paidOnlineCents - input.paidAtClubCents,
  );
  const dateLabel = dateTimeFormatter.format(input.startsAt);
  const timeRange = `${timeFormatter.format(input.startsAt)} – ${timeFormatter.format(input.endsAt)} hs (ARG)`;
  const holderName = input.playerName ?? input.guestName ?? 'Titular de reserva';

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      info: {
        Title: `Comprobante ${input.bookingCode} - Canchi`,
        Author: 'Canchi',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header band (#071A14 dark emerald + #BEF264 brand wordmark)
    doc.rect(0, 0, doc.page.width, 96).fill('#071A14');
    doc.fillColor('#BEF264').font('Helvetica-Bold').fontSize(26).text('canchi.', 48, 30);
    doc.fillColor('#FFFFFF').font('Helvetica').fontSize(12).text('Comprobante de Reserva', 48, 62);
    doc
      .fillColor('#BEF264')
      .font('Helvetica-Bold')
      .fontSize(14)
      .text(input.bookingCode, 340, 42, { align: 'right', width: 207 });

    // Body title & venue info
    let y = 128;
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(20).text(input.venueName, 48, y);
    y += 28;
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(11)
      .text(`${input.venueAddress} · ${input.venueCity}, ${input.venueProvince}`, 48, y);

    // Divider
    y += 26;
    doc.moveTo(48, y).lineTo(547, y).strokeColor('#E2E8F0').lineWidth(1).stroke();
    y += 20;

    // Booking details left column + QR right column
    const leftX = 48;
    const rows: Array<[string, string]> = [
      ['Código', input.bookingCode],
      ['Estado', input.status],
      ['Titular', holderName],
      ['Cancha', `${input.courtName} (${SPORT_LABELS[input.sport]})`],
      ['Fecha', dateLabel],
      ['Horario', timeRange],
    ];

    for (const [label, value] of rows) {
      doc.fillColor('#475569').font('Helvetica').fontSize(10).text(label, leftX, y);
      doc
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .fontSize(11)
        .text(value, leftX + 75, y, { width: 260 });
      y += 26;
    }

    // QR card on right
    doc.roundedRect(402, 182, 145, 168, 8).fillAndStroke('#F8FAFC', '#E2E8F0');
    doc.image(qrBuffer, 417, 196, { width: 115, height: 115 });
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(8)
      .text('Presentá este QR en recepción', 406, 319, {
        width: 137,
        align: 'center',
      });
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9).text(input.bookingCode, 406, 332, {
      width: 137,
      align: 'center',
    });

    // Payment breakdown card
    y = Math.max(y, 376);
    doc.roundedRect(48, y, 499, 132, 10).fillAndStroke('#F8FAFC', '#E2E8F0');
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(13)
      .text('Detalle de pagos (ARS)', 68, y + 18);

    const moneyRows: Array<[string, string, string]> = [
      ['Precio total del turno', formatArsFromCents(input.totalPriceCents), '#0F172A'],
      ['Pagado online', formatArsFromCents(input.paidOnlineCents), '#047857'],
      ['Abonado en sede', formatArsFromCents(input.paidAtClubCents), '#047857'],
      ['Saldo pendiente en club', formatArsFromCents(remainingCents), '#0F172A'],
    ];

    let my = y + 44;
    for (const [label, amount, color] of moneyRows) {
      doc.fillColor('#475569').font('Helvetica').fontSize(11).text(label, 68, my);
      doc
        .fillColor(color)
        .font('Helvetica-Bold')
        .fontSize(11)
        .text(amount, 340, my, { width: 187, align: 'right' });
      my += 21;
    }

    // Footer
    doc
      .fillColor('#64748B')
      .font('Helvetica')
      .fontSize(9)
      .text(
        `Documento generado por Canchi · Verificación QR: ${qrPayload}`,
        48,
        doc.page.height - 64,
        { align: 'center', width: 499 },
      );

    doc.end();
  });
}
