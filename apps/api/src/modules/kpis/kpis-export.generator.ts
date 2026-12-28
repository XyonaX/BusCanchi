import { Readable } from 'node:stream';
import {
  ARGENTINA_TIMEZONE,
  formatArsFromCents,
  type KpisCourtsRankingDto,
  type KpisExportFormat,
  type KpisHeatmapCellDto,
  type KpisHeatmapDto,
  type KpisOverviewDto,
  type KpisRevenueByMethodDto,
  type SportType,
} from '@canchi/shared';
import PDFDocument from 'pdfkit';

export interface KpisExportReportData {
  overview: KpisOverviewDto;
  heatmap: KpisHeatmapDto;
  ranking: KpisCourtsRankingDto;
  venueNames: string[];
  generatedAt: Date;
}

const SPORT_LABELS: Readonly<Record<SportType, string>> = {
  PADEL: 'Pádel',
  FUTBOL_5: 'Fútbol 5',
  FUTBOL_7: 'Fútbol 7',
  FUTBOL_9: 'Fútbol 9',
  FUTBOL_11: 'Fútbol 11',
};

const DAY_OF_WEEK_LABELS: Readonly<Record<number, string>> = {
  0: 'Dom',
  1: 'Lun',
  2: 'Mar',
  3: 'Mié',
  4: 'Jue',
  5: 'Vie',
  6: 'Sáb',
};

const PAYMENT_METHOD_ORDER: ReadonlyArray<keyof KpisRevenueByMethodDto> = [
  'MERCADO_PAGO',
  'CASH',
  'TRANSFER',
  'CARD',
];

const PAYMENT_METHOD_LABELS: Readonly<Record<keyof KpisRevenueByMethodDto, string>> = {
  MERCADO_PAGO: 'Mercado Pago',
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  CARD: 'Tarjeta',
};

const argTimestampFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatArsExport(cents: number): string {
  return formatArsFromCents(cents).replace(/\u00A0/g, ' ');
}

export function formatPercentExport(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded.toLocaleString('es-AR', { maximumFractionDigits: 1 })}%`;
}

export function formatArgentinaIsoDate(isoYmd: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoYmd);
  if (!match) return isoYmd;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatArgentinaTimestamp(date: Date): string {
  return `${argTimestampFormatter.format(date).replace(',', '')} hs (ART)`;
}

function formatSlotCellLabel(cell: KpisHeatmapCellDto | null): string {
  if (!cell) return 'Sin datos';
  const day = DAY_OF_WEEK_LABELS[cell.dayOfWeek] ?? '';
  const hour = `${String(cell.hour).padStart(2, '0')}:00`;
  return `${day} ${hour} hs (${formatPercentExport(cell.occupancyRatePercent)}, ${cell.bookingsCount} turnos, ${formatArsExport(cell.revenueCents)})`;
}

/**
 * Escapes a single CSV cell per RFC 4180 and neutralizes spreadsheet formula injection.
 */
export function escapeCsvCell(value: string | number): string {
  if (typeof value === 'number') {
    return String(value);
  }
  const str = String(value);
  const startsWithFormulaChar = /^[=+\-@\t\r]/.test(str);
  const isPlainNumber = /^-?\d+([.,]\d+)?$/.test(str);
  const sanitized = startsWithFormulaChar && !isPlainNumber ? `'${str}` : str;
  if (/[,;"\r\n]/.test(sanitized)) {
    return `"${sanitized.replace(/"/g, '""')}"`;
  }
  return sanitized;
}

function csvLine(cells: ReadonlyArray<string | number>): string {
  return `${cells.map(escapeCsvCell).join(',')}\r\n`;
}

export function buildKpisExportFilename(
  from: string,
  to: string,
  format: KpisExportFormat,
): string {
  const safeFrom = from.replace(/[^0-9-]/g, '') || 'inicio';
  const safeTo = to.replace(/[^0-9-]/g, '') || 'fin';
  return `canchi-kpis-${safeFrom}_${safeTo}.${format}`;
}

export function* generateKpisCsvChunks(data: KpisExportReportData): Generator<Buffer, void, void> {
  const { overview, heatmap, ranking, venueNames, generatedAt } = data;
  const bookedHours = Math.round((overview.bookedSlotMinutes / 60) * 10) / 10;
  const availableHours = Math.round((overview.availableSlotMinutes / 60) * 10) / 10;
  const venuesLabel = venueNames.length > 0 ? venueNames.join(' | ') : 'Sin sedes';
  const sportLabel = overview.scope.sport ? SPORT_LABELS[overview.scope.sport] : 'Todos';

  // Emit UTF-8 BOM first so Microsoft Excel (es-AR) opens accented characters cleanly.
  yield Buffer.from('\uFEFF', 'utf8');

  const metadataLines = [
    csvLine(['Reporte', 'KPIs e Ingresos - Canchi']),
    csvLine([
      'Período',
      `${formatArgentinaIsoDate(overview.scope.from)} - ${formatArgentinaIsoDate(overview.scope.to)}`,
    ]),
    csvLine(['Zona horaria', ARGENTINA_TIMEZONE]),
    csvLine(['Sedes', venuesLabel]),
    csvLine(['Deporte', sportLabel]),
    csvLine(['Generado el', formatArgentinaTimestamp(generatedAt)]),
    '\r\n',
  ];
  yield Buffer.from(metadataLines.join(''), 'utf8');

  const summaryLines = [
    csvLine(['Resumen General']),
    csvLine(['Métrica', 'Valor']),
    csvLine(['Ocupación promedio (%)', formatPercentExport(overview.occupancyRatePercent)]),
    csvLine([
      'Horas reservadas',
      bookedHours.toLocaleString('es-AR', { maximumFractionDigits: 1 }),
    ]),
    csvLine([
      'Horas disponibles',
      availableHours.toLocaleString('es-AR', { maximumFractionDigits: 1 }),
    ]),
    csvLine(['Turnos totales', overview.totalBookings]),
    csvLine(['Turnos confirmados', overview.confirmedBookings]),
    csvLine(['Cancelaciones', overview.cancelledBookings]),
    csvLine(['Tasa de cancelación (%)', formatPercentExport(overview.cancellationRatePercent)]),
    csvLine(['Ausencias (No-Show)', overview.noShowBookings]),
    csvLine(['Tasa de No-Show (%)', formatPercentExport(overview.noShowRatePercent)]),
    csvLine(['Ingresos confirmados (ARS)', formatArsExport(overview.confirmedRevenueCents)]),
    csvLine(['Cobrado online MP (ARS)', formatArsExport(overview.collectedOnlineCents)]),
    csvLine(['Cobrado en sede (ARS)', formatArsExport(overview.collectedAtClubCents)]),
    csvLine(['Saldo pendiente en sede (ARS)', formatArsExport(overview.pendingBalanceCents)]),
    csvLine(['Ticket promedio (ARS)', formatArsExport(overview.averageTicketCents)]),
    csvLine(['Franja pico', formatSlotCellLabel(heatmap.peakCell)]),
    csvLine(['Franja valle', formatSlotCellLabel(heatmap.valleyCell)]),
    '\r\n',
  ];
  yield Buffer.from(summaryLines.join(''), 'utf8');

  const methodLines = [
    csvLine(['Cobros por Medio de Pago']),
    csvLine(['Medio de pago', 'Monto (ARS)']),
    ...PAYMENT_METHOD_ORDER.map((method) =>
      csvLine([
        PAYMENT_METHOD_LABELS[method],
        formatArsExport(overview.revenueByMethodCents[method]),
      ]),
    ),
    '\r\n',
  ];
  yield Buffer.from(methodLines.join(''), 'utf8');

  yield Buffer.from(
    csvLine(['Rendimiento por Cancha']) +
      csvLine([
        'Sede',
        'Cancha',
        'Deporte',
        'Turnos confirmados',
        'Ocupación (%)',
        'Ingresos (ARS)',
      ]),
    'utf8',
  );

  for (const court of ranking.courts) {
    yield Buffer.from(
      csvLine([
        court.venueName,
        court.courtName,
        SPORT_LABELS[court.sport],
        court.bookingsCount,
        formatPercentExport(court.occupancyRatePercent),
        formatArsExport(court.revenueCents),
      ]),
      'utf8',
    );
  }
}

export function createKpisCsvStream(data: KpisExportReportData): Readable {
  return Readable.from(generateKpisCsvChunks(data), { objectMode: false });
}

function drawCourtTableHeader(doc: PDFKit.PDFDocument, y: number): number {
  doc.roundedRect(48, y, 499, 24, 4).fill('#071A14');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
  doc.text('Sede', 56, y + 8, { width: 112 });
  doc.text('Cancha', 172, y + 8, { width: 120 });
  doc.text('Deporte', 296, y + 8, { width: 62 });
  doc.text('Turnos', 362, y + 8, { width: 45, align: 'right' });
  doc.text('Ocupación', 411, y + 8, { width: 58, align: 'right' });
  doc.text('Ingresos (ARS)', 473, y + 8, { width: 66, align: 'right' });
  return y + 28;
}

/**
 * Generates a branded A4 PDF KPIs & revenue summary report with payment breakdown,
 * peak/valley time slots, and per-court performance table with automatic pagination.
 */
export async function generateKpisReportPdf(data: KpisExportReportData): Promise<Buffer> {
  const { overview, heatmap, ranking, venueNames, generatedAt } = data;
  const periodLabel = `${formatArgentinaIsoDate(overview.scope.from)} – ${formatArgentinaIsoDate(overview.scope.to)}`;
  const venuesLabel = venueNames.length > 0 ? venueNames.join(', ') : 'Sin sedes';
  const sportLabel = overview.scope.sport
    ? SPORT_LABELS[overview.scope.sport]
    : 'Todos los deportes';
  const bookedHours = Math.round((overview.bookedSlotMinutes / 60) * 10) / 10;
  const availableHours = Math.round((overview.availableSlotMinutes / 60) * 10) / 10;
  const totalCollectedCents = PAYMENT_METHOD_ORDER.reduce(
    (sum, method) => sum + overview.revenueByMethodCents[method],
    0,
  );

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      bufferPages: true,
      info: {
        Title: `Reporte KPIs ${overview.scope.from} a ${overview.scope.to} - Canchi`,
        Author: 'Canchi',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header band (#071A14 dark emerald + #BEF264 wordmark)
    doc.rect(0, 0, doc.page.width, 92).fill('#071A14');
    doc.fillColor('#BEF264').font('Helvetica-Bold').fontSize(24).text('canchi.', 48, 26);
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica')
      .fontSize(11)
      .text('Reporte de KPIs e Ingresos', 48, 56);
    doc
      .fillColor('#BEF264')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text(periodLabel, 320, 38, { align: 'right', width: 227 });
    doc
      .fillColor('#CBD5E1')
      .font('Helvetica')
      .fontSize(8.5)
      .text(`Generado: ${formatArgentinaTimestamp(generatedAt)}`, 320, 56, {
        align: 'right',
        width: 227,
      });

    // Scope metadata card
    let y = 112;
    doc.roundedRect(48, y, 499, 52, 8).fillAndStroke('#F8FAFC', '#E2E8F0');
    doc.fillColor('#475569').font('Helvetica').fontSize(9);
    doc.text(`Sedes: `, 62, y + 12, { continued: true });
    doc.fillColor('#0F172A').font('Helvetica-Bold').text(venuesLabel, { width: 470 });
    doc.fillColor('#475569').font('Helvetica').fontSize(9);
    doc.text(`Deporte: `, 62, y + 30, { continued: true });
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .text(`${sportLabel}   ·   `, { continued: true });
    doc.fillColor('#475569').font('Helvetica').text('Zona horaria: ', { continued: true });
    doc.fillColor('#0F172A').font('Helvetica-Bold').text(ARGENTINA_TIMEZONE);

    // 2x3 KPI summary cards
    y += 70;
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(12).text('Resumen general', 48, y);
    y += 18;

    const cards: ReadonlyArray<{
      label: string;
      value: string;
      detail: string;
      accent?: string;
    }> = [
      {
        label: 'Ocupación promedio',
        value: formatPercentExport(overview.occupancyRatePercent),
        detail: `${bookedHours.toLocaleString('es-AR', { maximumFractionDigits: 1 })} hs / ${availableHours.toLocaleString('es-AR', { maximumFractionDigits: 1 })} hs disp.`,
        accent: '#047857',
      },
      {
        label: 'Ingresos confirmados',
        value: formatArsExport(overview.confirmedRevenueCents),
        detail: `${overview.confirmedBookings} turnos confirmados`,
        accent: '#047857',
      },
      {
        label: 'Online vs En sede',
        value: formatArsExport(overview.collectedOnlineCents),
        detail: `En sede: ${formatArsExport(overview.collectedAtClubCents)}`,
      },
      {
        label: 'Saldo pendiente en sede',
        value: formatArsExport(overview.pendingBalanceCents),
        detail: 'A cobrar al check-in',
      },
      {
        label: 'Ticket promedio',
        value: formatArsExport(overview.averageTicketCents),
        detail: `${overview.totalBookings} turnos registrados`,
      },
      {
        label: 'Cancelación / No-Show',
        value: `${formatPercentExport(overview.cancellationRatePercent)} / ${formatPercentExport(overview.noShowRatePercent)}`,
        detail: `${overview.cancelledBookings} cancel. · ${overview.noShowBookings} ausencias`,
      },
    ];

    const cardWidth = 158;
    const cardHeight = 64;
    const cardGapX = 12.5;
    const cardGapY = 12;

    cards.forEach((card, index) => {
      const col = index % 3;
      const row = Math.floor(index / 3);
      const cx = 48 + col * (cardWidth + cardGapX);
      const cy = y + row * (cardHeight + cardGapY);

      doc.roundedRect(cx, cy, cardWidth, cardHeight, 8).fillAndStroke('#F8FAFC', '#E2E8F0');
      doc
        .fillColor('#475569')
        .font('Helvetica')
        .fontSize(8.5)
        .text(card.label, cx + 12, cy + 10, { width: cardWidth - 24 });
      doc
        .fillColor(card.accent ?? '#0F172A')
        .font('Helvetica-Bold')
        .fontSize(13)
        .text(card.value, cx + 12, cy + 25, { width: cardWidth - 24 });
      doc
        .fillColor('#64748B')
        .font('Helvetica')
        .fontSize(7.8)
        .text(card.detail, cx + 12, cy + 46, { width: cardWidth - 24 });
    });

    // Payment method table
    y += cardHeight * 2 + cardGapY + 22;
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('Cobros por medio de pago (ARS)', 48, y);
    y += 18;

    doc.roundedRect(48, y, 499, 22, 4).fill('#071A14');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
    doc.text('Medio de pago', 60, y + 7, { width: 220 });
    doc.text('Participación', 290, y + 7, { width: 100, align: 'right' });
    doc.text('Monto (ARS)', 400, y + 7, { width: 135, align: 'right' });
    y += 22;

    PAYMENT_METHOD_ORDER.forEach((method, idx) => {
      const amountCents = overview.revenueByMethodCents[method];
      const share = totalCollectedCents > 0 ? (amountCents / totalCollectedCents) * 100 : 0;
      const bg = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
      doc.rect(48, y, 499, 22).fillAndStroke(bg, '#E2E8F0');
      doc.fillColor('#0F172A').font('Helvetica').fontSize(9.5);
      doc.text(PAYMENT_METHOD_LABELS[method], 60, y + 6, { width: 220 });
      doc.fillColor('#475569').text(formatPercentExport(share), 290, y + 6, {
        width: 100,
        align: 'right',
      });
      doc
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .text(formatArsExport(amountCents), 400, y + 6, { width: 135, align: 'right' });
      y += 22;
    });

    doc.rect(48, y, 499, 24).fillAndStroke('#ECFDF5', '#A7F3D0');
    doc.fillColor('#065F46').font('Helvetica-Bold').fontSize(9.5);
    doc.text('Total cobrado', 60, y + 7, { width: 220 });
    doc.text('100%', 290, y + 7, { width: 100, align: 'right' });
    doc.text(formatArsExport(totalCollectedCents), 400, y + 7, { width: 135, align: 'right' });
    y += 40;

    // Peak and valley highlight cards
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('Franja pico y franja valle', 48, y);
    y += 18;

    const halfWidth = 243.5;
    doc.roundedRect(48, y, halfWidth, 48, 8).fillAndStroke('#ECFDF5', '#A7F3D0');
    doc
      .fillColor('#047857')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('FRANJA PICO', 60, y + 10);
    doc
      .fillColor('#0F172A')
      .font('Helvetica')
      .fontSize(8.5)
      .text(formatSlotCellLabel(heatmap.peakCell), 60, y + 24, { width: halfWidth - 24 });

    doc.roundedRect(48 + halfWidth + 12, y, halfWidth, 48, 8).fillAndStroke('#F8FAFC', '#E2E8F0');
    doc
      .fillColor('#475569')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('FRANJA VALLE', 48 + halfWidth + 24, y + 10);
    doc
      .fillColor('#0F172A')
      .font('Helvetica')
      .fontSize(8.5)
      .text(formatSlotCellLabel(heatmap.valleyCell), 48 + halfWidth + 24, y + 24, {
        width: halfWidth - 24,
      });

    y += 66;

    // Per-court ranking table with pagination
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('Rendimiento y ocupación por cancha', 48, y);
    y += 18;

    if (y > doc.page.height - 96) {
      doc.addPage();
      y = 48;
    }

    y = drawCourtTableHeader(doc, y);

    if (ranking.courts.length === 0) {
      doc.rect(48, y, 499, 28).fillAndStroke('#F8FAFC', '#E2E8F0');
      doc
        .fillColor('#64748B')
        .font('Helvetica')
        .fontSize(9.5)
        .text('No hay canchas registradas para los filtros seleccionados.', 60, y + 9, {
          width: 475,
          align: 'center',
        });
    } else {
      ranking.courts.forEach((court, idx) => {
        if (y > doc.page.height - 96) {
          doc.addPage();
          y = 48;
          y = drawCourtTableHeader(doc, y);
        }

        const bg = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
        doc.rect(48, y, 499, 24).fillAndStroke(bg, '#E2E8F0');
        doc.fillColor('#0F172A').font('Helvetica').fontSize(8.5);
        doc.text(court.venueName, 56, y + 8, { width: 112, ellipsis: true, lineBreak: false });
        doc
          .font('Helvetica-Bold')
          .text(court.courtName, 172, y + 8, { width: 120, ellipsis: true, lineBreak: false });
        doc
          .font('Helvetica')
          .fillColor('#475569')
          .text(SPORT_LABELS[court.sport], 296, y + 8, {
            width: 62,
            lineBreak: false,
          });
        doc.fillColor('#0F172A').text(String(court.bookingsCount), 362, y + 8, {
          width: 45,
          align: 'right',
          lineBreak: false,
        });
        doc.text(formatPercentExport(court.occupancyRatePercent), 411, y + 8, {
          width: 58,
          align: 'right',
          lineBreak: false,
        });
        doc
          .font('Helvetica-Bold')
          .fillColor('#047857')
          .text(formatArsExport(court.revenueCents), 473, y + 8, {
            width: 66,
            align: 'right',
            lineBreak: false,
          });
        y += 24;
      });
    }

    // Stamp consistent footer across all buffered pages
    const pageRange = doc.bufferedPageRange();
    for (let i = 0; i < pageRange.count; i += 1) {
      doc.switchToPage(pageRange.start + i);
      doc
        .fillColor('#64748B')
        .font('Helvetica')
        .fontSize(8)
        .text(
          `Documento generado por Canchi · Moneda: ARS · Zona horaria: ${ARGENTINA_TIMEZONE} · Página ${i + 1} de ${pageRange.count}`,
          48,
          doc.page.height - 40,
          { align: 'center', width: 499, lineBreak: false },
        );
    }

    doc.end();
  });
}
