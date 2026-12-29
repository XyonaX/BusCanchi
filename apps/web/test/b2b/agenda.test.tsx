// @vitest-environment jsdom

import {
  BookingSource,
  BookingStatus,
  ManualBookingSource,
  ManualPaymentMethod,
  PaymentProvider,
  PaymentStatus,
  SportType,
  SurfaceType,
  VenueRole,
  VenueStatus,
  type AgendaBookingDto,
  type MyVenueDto,
  type OperatingHourDto,
  type PublicVenueCourtDto,
  type VenueAgendaDto,
} from '@canchi/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AgendaView } from '@/components/b2b/agenda-view';
import {
  addDaysIsoDate,
  buildArgentinaIsoTimestamp,
  buildDailyCourtCells,
  buildDailyGridRows,
  computeAgendaSummary,
  getAgendaVisualKind,
  getTodayArgentinaIsoDate,
  getWeekRangeForDate,
} from '@/lib/agenda-helpers';
import { b2bApi } from '@/lib/b2b-api';
import { useDashboardVenueStore } from '@/stores/dashboard-venue-store';

const VENUE_1: MyVenueDto = {
  id: 'venue-1',
  organizationId: 'org-1',
  organizationName: 'El Galpón',
  slug: 'el-galpon-palermo',
  name: 'El Galpón Palermo',
  description: null,
  province: 'CABA',
  city: 'Buenos Aires',
  neighborhood: 'Palermo',
  address: 'Honduras 4850',
  whatsappPhone: '+5491155551010',
  latitude: -34.5889,
  longitude: -58.4265,
  amenities: [],
  depositPercent: 30,
  cancelNoticeHours: 6,
  status: VenueStatus.APPROVED,
  rejectionReason: null,
  approvedAt: '2026-12-20T10:00:00.000Z',
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
  role: VenueRole.OWNER,
};

const VENUE_2: MyVenueDto = {
  ...VENUE_1,
  id: 'venue-2',
  slug: 'el-galpon-caballito',
  name: 'El Galpón Caballito',
  neighborhood: 'Caballito',
};

const COURT_1: PublicVenueCourtDto = {
  id: 'court-1',
  name: 'Cancha 1 Blindex',
  sport: SportType.PADEL,
  surface: SurfaceType.BLINDEX,
  isIndoor: true,
  hasLighting: true,
  slotDurationMin: 60,
  basePriceCents: 2_800_000,
};

const COURT_2: PublicVenueCourtDto = {
  id: 'court-2',
  name: 'Cancha 2 Fútbol 5',
  sport: SportType.FUTBOL_5,
  surface: SurfaceType.SINTETICO,
  isIndoor: false,
  hasLighting: true,
  slotDurationMin: 60,
  basePriceCents: 3_000_000,
};

const COURT_V2: PublicVenueCourtDto = {
  id: 'court-v2-1',
  name: 'Cancha Caballito Central',
  sport: SportType.PADEL,
  surface: SurfaceType.CRISTAL,
  isIndoor: true,
  hasLighting: true,
  slotDurationMin: 60,
  basePriceCents: 3_200_000,
};

const HOURS_V1: OperatingHourDto[] = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
  id: `h-${dayOfWeek}`,
  venueId: 'venue-1',
  dayOfWeek,
  openTime: '17:00',
  closeTime: '22:00',
  closesNextDay: false,
  isClosed: false,
}));

const TODAY = getTodayArgentinaIsoDate();

function makeBooking(overrides: Partial<AgendaBookingDto>): AgendaBookingDto {
  return {
    id: 'bk-1',
    code: 'CNH-1001',
    courtId: 'court-1',
    courtName: 'Cancha 1 Blindex',
    sport: SportType.PADEL,
    venueId: 'venue-1',
    venueName: 'El Galpón Palermo',
    venueSlug: 'el-galpon-palermo',
    venueAddress: 'Honduras 4850',
    startsAt: `${TODAY}T18:00:00-03:00`,
    endsAt: `${TODAY}T19:00:00-03:00`,
    source: BookingSource.ONLINE,
    status: BookingStatus.CONFIRMED,
    payFullOnline: false,
    totalPriceCents: 2_800_000,
    depositAmountCents: 840_000,
    paidOnlineCents: 840_000,
    paidAtClubCents: 0,
    remainingAtClubCents: 1_960_000,
    expiresAt: null,
    cancelledAt: null,
    cancelReason: null,
    qrPayload: 'canchi:booking:CNH-1001',
    createdAt: `${TODAY}T10:00:00-03:00`,
    playerId: 'player-1',
    playerName: 'Lucía Gómez',
    playerPhone: '1144445555',
    guestName: null,
    guestPhone: null,
    notes: null,
    ...overrides,
  };
}

const CONFIRMED_PENDING_BALANCE = makeBooking({
  id: 'bk-online',
  code: 'CNH-1001',
  courtId: 'court-1',
  startsAt: `${TODAY}T18:00:00-03:00`,
  endsAt: `${TODAY}T19:00:00-03:00`,
});

const SETTLED_WALK_IN = makeBooking({
  id: 'bk-walkin',
  code: 'CNH-1002',
  courtId: 'court-2',
  courtName: 'Cancha 2 Fútbol 5',
  sport: SportType.FUTBOL_5,
  source: BookingSource.WALK_IN,
  status: BookingStatus.CONFIRMED,
  startsAt: `${TODAY}T19:00:00-03:00`,
  endsAt: `${TODAY}T20:00:00-03:00`,
  totalPriceCents: 3_000_000,
  depositAmountCents: 0,
  paidOnlineCents: 0,
  paidAtClubCents: 3_000_000,
  remainingAtClubCents: 0,
  playerId: null,
  playerName: null,
  guestName: 'Carlos Ruiz',
  guestPhone: '1166667777',
});

const AGENDA_V1: VenueAgendaDto = {
  venueId: 'venue-1',
  from: TODAY,
  to: TODAY,
  timezone: 'America/Argentina/Buenos_Aires',
  courts: [COURT_1, COURT_2],
  bookings: [CONFIRMED_PENDING_BALANCE, SETTLED_WALK_IN],
};

const AGENDA_V2: VenueAgendaDto = {
  venueId: 'venue-2',
  from: TODAY,
  to: TODAY,
  timezone: 'America/Argentina/Buenos_Aires',
  courts: [COURT_V2],
  bookings: [
    makeBooking({
      id: 'bk-v2-1',
      code: 'CNH-2001',
      venueId: 'venue-2',
      venueName: 'El Galpón Caballito',
      courtId: 'court-v2-1',
      courtName: 'Cancha Caballito Central',
      playerName: 'Sofía Díaz',
      startsAt: `${TODAY}T18:00:00-03:00`,
      endsAt: `${TODAY}T19:00:00-03:00`,
    }),
  ],
};

beforeEach(() => {
  vi.restoreAllMocks();
  useDashboardVenueStore.setState({ activeVenueId: 'venue-1' });
});

describe('agenda-helpers (FE-026)', () => {
  it('computes timezone-safe Argentina dates, weekly Mon-Sun range and overnight ISO timestamps', () => {
    // 2026-12-27 is Sunday -> week should be Mon 2026-12-21 .. Sun 2026-12-27
    const week = getWeekRangeForDate('2026-12-27');
    expect(week.from).toBe('2026-12-21');
    expect(week.to).toBe('2026-12-27');
    expect(week.days).toHaveLength(7);

    expect(addDaysIsoDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(buildArgentinaIsoTimestamp('2026-12-26', 25 * 60)).toBe('2026-12-27T01:00:00-03:00');
  });

  it('classifies all 6 operational statuses plus cancelled', () => {
    expect(
      getAgendaVisualKind({ source: BookingSource.ONLINE, status: BookingStatus.CONFIRMED }),
    ).toBe('CONFIRMED');
    expect(
      getAgendaVisualKind({ source: BookingSource.WALK_IN, status: BookingStatus.CONFIRMED }),
    ).toBe('WALK_IN');
    expect(
      getAgendaVisualKind({ source: BookingSource.ONLINE, status: BookingStatus.PENDING_PAYMENT }),
    ).toBe('PENDING_PAYMENT');
    expect(
      getAgendaVisualKind({ source: BookingSource.BLOCKED, status: BookingStatus.CONFIRMED }),
    ).toBe('BLOCKED');
    expect(
      getAgendaVisualKind({ source: BookingSource.ONLINE, status: BookingStatus.CHECKED_IN }),
    ).toBe('CHECKED_IN');
    expect(
      getAgendaVisualKind({ source: BookingSource.ONLINE, status: BookingStatus.NO_SHOW }),
    ).toBe('NO_SHOW');
    expect(
      getAgendaVisualKind({ source: BookingSource.ONLINE, status: BookingStatus.CANCELLED }),
    ).toBe('CANCELLED');
  });

  it('uses 30-min steps for 90-min courts, computes rowSpan and summarizes balances excluding blocks/cancelled', () => {
    const court90: PublicVenueCourtDto = { ...COURT_1, slotDurationMin: 90 };
    const bk90 = makeBooking({
      id: 'bk-90',
      startsAt: '2026-12-26T18:00:00-03:00',
      endsAt: '2026-12-26T19:30:00-03:00',
      remainingAtClubCents: 1_500_000,
      paidAtClubCents: 500_000,
    });
    const blocked = makeBooking({
      id: 'bk-block',
      source: BookingSource.BLOCKED,
      totalPriceCents: 0,
      remainingAtClubCents: 0,
      paidAtClubCents: 0,
    });
    const cancelled = makeBooking({
      id: 'bk-cancel',
      status: BookingStatus.CANCELLED,
      remainingAtClubCents: 999_999,
      paidAtClubCents: 111_111,
    });

    const grid = buildDailyGridRows({
      isoDate: '2026-12-26',
      courts: [court90],
      operatingHours: HOURS_V1,
      bookings: [bk90, blocked, cancelled],
    });
    expect(grid.stepMinutes).toBe(30);

    const cells = buildDailyCourtCells({
      isoDate: '2026-12-26',
      courtId: court90.id,
      rows: grid.rows,
      bookings: [bk90, cancelled],
    });
    const bookingCell = cells.find((c) => c.kind === 'booking');
    expect(bookingCell).toMatchObject({ kind: 'booking', rowSpan: 3 });
    expect(cells.filter((c) => c.kind === 'covered')).toHaveLength(2);

    const summary = computeAgendaSummary([bk90, blocked, cancelled]);
    expect(summary.activeBookingsCount).toBe(1);
    expect(summary.blockedCount).toBe(1);
    expect(summary.cancelledCount).toBe(1);
    expect(summary.totalRemainingAtClubCents).toBe(1_500_000);
    expect(summary.totalPaidAtClubCents).toBe(500_000);
  });
});

describe('AgendaView (FE-026 + FE-027)', () => {
  it('renders daily grid with remaining balance badges and reloads instantly on global venue change', async () => {
    vi.spyOn(b2bApi, 'listMyVenues').mockResolvedValue([VENUE_1, VENUE_2]);
    const agendaSpy = vi
      .spyOn(b2bApi, 'getVenueAgenda')
      .mockImplementation(async (venueId) => (venueId === 'venue-2' ? AGENDA_V2 : AGENDA_V1));
    const hoursSpy = vi.spyOn(b2bApi, 'getVenueHours').mockResolvedValue(HOURS_V1);

    render(<AgendaView />);

    expect(await screen.findByText('Lucía Gómez')).toBeInTheDocument();
    expect(screen.getByText('Carlos Ruiz')).toBeInTheDocument();
    expect(screen.getByText(/Falta cobrar.*19\.600/i)).toBeInTheDocument();
    expect(screen.getByText('Saldado')).toBeInTheDocument();

    // Switch venue in global store
    await act(async () => {
      useDashboardVenueStore.setState({ activeVenueId: 'venue-2' });
    });

    await waitFor(() => {
      expect(agendaSpy).toHaveBeenCalledWith('venue-2', { date: TODAY }, expect.any(AbortSignal));
      expect(hoursSpy).toHaveBeenCalledWith('venue-2', expect.any(AbortSignal));
    });

    expect(
      await screen.findByRole('columnheader', { name: /cancha caballito central/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Sofía Díaz')).toBeInTheDocument();
  });

  it('creates a WALK_IN booking with cash deposit from a free slot and updates the grid immediately', async () => {
    const user = userEvent.setup();
    vi.spyOn(b2bApi, 'listMyVenues').mockResolvedValue([VENUE_1]);
    vi.spyOn(b2bApi, 'getVenueAgenda').mockResolvedValue(AGENDA_V1);
    vi.spyOn(b2bApi, 'getVenueHours').mockResolvedValue(HOURS_V1);

    const createdWalkIn = makeBooking({
      id: 'bk-new-walkin',
      code: 'CNH-1099',
      courtId: 'court-1',
      source: BookingSource.WALK_IN,
      status: BookingStatus.CONFIRMED,
      startsAt: `${TODAY}T17:00:00-03:00`,
      endsAt: `${TODAY}T18:00:00-03:00`,
      totalPriceCents: 2_800_000,
      paidOnlineCents: 0,
      paidAtClubCents: 1_000_000,
      remainingAtClubCents: 1_800_000,
      playerId: null,
      playerName: null,
      guestName: 'Martín Pérez',
      guestPhone: '1155554444',
    });

    const createSpy = vi.spyOn(b2bApi, 'createManualBooking').mockResolvedValueOnce(createdWalkIn);

    render(<AgendaView />);
    expect(await screen.findByText('Lucía Gómez')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /agendar o bloquear cancha 1 blindex 17:00 hs/i }),
    );
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText(/nombre del jugador/i), 'Martín Pérez');
    await user.type(within(dialog).getByLabelText(/teléfono \/ whatsapp/i), '1155554444');
    await user.type(within(dialog).getByLabelText(/seña cobrada en sede/i), '10000');

    await user.click(within(dialog).getByRole('button', { name: /confirmar turno/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith('venue-1', {
        courtId: 'court-1',
        startsAt: `${TODAY}T17:00:00-03:00`,
        endsAt: `${TODAY}T18:00:00-03:00`,
        source: ManualBookingSource.WALK_IN,
        guestName: 'Martín Pérez',
        guestPhone: '+541155554444',
        depositPaidCents: 1_000_000,
        depositPaymentMethod: ManualPaymentMethod.CASH,
      });
    });

    expect(await screen.findByText('Martín Pérez')).toBeInTheDocument();
  });

  it('blocks a slot without deposit fields and releases the block from the detail panel', async () => {
    const user = userEvent.setup();
    vi.spyOn(b2bApi, 'listMyVenues').mockResolvedValue([VENUE_1]);
    vi.spyOn(b2bApi, 'getVenueAgenda').mockResolvedValue(AGENDA_V1);
    vi.spyOn(b2bApi, 'getVenueHours').mockResolvedValue(HOURS_V1);

    const createdBlock = makeBooking({
      id: 'bk-new-block',
      code: 'CNH-BLK1',
      courtId: 'court-2',
      courtName: 'Cancha 2 Fútbol 5',
      sport: SportType.FUTBOL_5,
      source: BookingSource.BLOCKED,
      status: BookingStatus.CONFIRMED,
      startsAt: `${TODAY}T17:00:00-03:00`,
      endsAt: `${TODAY}T18:00:00-03:00`,
      totalPriceCents: 0,
      depositAmountCents: 0,
      paidOnlineCents: 0,
      paidAtClubCents: 0,
      remainingAtClubCents: 0,
      playerId: null,
      playerName: null,
      notes: 'Mantenimiento',
    });

    const createSpy = vi.spyOn(b2bApi, 'createManualBooking').mockResolvedValueOnce(createdBlock);
    const releaseSpy = vi.spyOn(b2bApi, 'releaseBlock').mockResolvedValueOnce({
      id: 'bk-new-block',
      status: BookingStatus.CANCELLED,
      released: true,
    });

    render(<AgendaView />);
    expect(await screen.findByText('Lucía Gómez')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /agendar o bloquear cancha 2 fútbol 5 17:00 hs/i }),
    );
    const dialog = await screen.findByRole('dialog');

    await user.click(within(dialog).getByRole('tab', { name: /bloquear horario/i }));
    await user.click(within(dialog).getByRole('button', { name: 'Mantenimiento' }));
    await user.click(within(dialog).getByRole('button', { name: /bloquear cancha/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith('venue-1', {
        courtId: 'court-2',
        startsAt: `${TODAY}T17:00:00-03:00`,
        endsAt: `${TODAY}T18:00:00-03:00`,
        source: ManualBookingSource.BLOCKED,
        notes: 'Mantenimiento',
      });
    });

    const blockCellBtn = await screen.findByRole('button', { name: /mantenimiento, cancha 2/i });
    await user.click(blockCellBtn);

    const detailPanel = screen.getByRole('complementary', { name: /detalle del turno/i });
    await user.click(within(detailPanel).getByRole('button', { name: /liberar bloqueo/i }));

    await waitFor(() => {
      expect(releaseSpy).toHaveBeenCalledWith('venue-1', 'bk-new-block');
    });

    // Free slot is back immediately
    expect(
      await screen.findByRole('button', { name: /agendar o bloquear cancha 2 fútbol 5 17:00 hs/i }),
    ).toBeInTheDocument();
  });

  it('checks in a confirmed booking, settles remaining balance via TRANSFER, and supports inline cancellation', async () => {
    const user = userEvent.setup();
    vi.spyOn(b2bApi, 'listMyVenues').mockResolvedValue([VENUE_1]);
    vi.spyOn(b2bApi, 'getVenueAgenda').mockResolvedValue(AGENDA_V1);
    vi.spyOn(b2bApi, 'getVenueHours').mockResolvedValue(HOURS_V1);

    const checkedInBooking = { ...CONFIRMED_PENDING_BALANCE, status: BookingStatus.CHECKED_IN };
    const settledBooking = {
      ...checkedInBooking,
      paidAtClubCents: 1_960_000,
      remainingAtClubCents: 0,
    };

    const statusSpy = vi.spyOn(b2bApi, 'updateBookingStatus').mockResolvedValueOnce({
      booking: checkedInBooking,
      previousStatus: BookingStatus.CONFIRMED,
      refundEligible: false,
    });
    const settleSpy = vi.spyOn(b2bApi, 'settleBookingBalance').mockResolvedValueOnce({
      booking: settledBooking,
      payment: {
        id: 'pay-1',
        bookingId: checkedInBooking.id,
        recordedByUserId: 'staff-1',
        provider: PaymentProvider.CLUB_MANUAL,
        method: ManualPaymentMethod.TRANSFER,
        amountCents: 1_960_000,
        status: PaymentStatus.APPROVED,
        paidAt: `${TODAY}T18:05:00-03:00`,
      },
    });

    render(<AgendaView />);
    const bookingBtn = await screen.findByRole('button', { name: /lucía gómez/i });
    await user.click(bookingBtn);

    const panel = screen.getByRole('complementary', { name: /detalle del turno/i });
    await user.click(within(panel).getByRole('button', { name: /marcar check-in/i }));

    await waitFor(() => {
      expect(statusSpy).toHaveBeenCalledWith('venue-1', 'bk-online', { status: 'CHECKED_IN' });
    });
    expect(await within(panel).findByText('En cancha')).toBeInTheDocument();

    // Open settle modal, choose TRANSFER and confirm full remaining balance
    await user.click(within(panel).getByRole('button', { name: /cobrar saldo/i }));
    const settleDialog = await screen.findByRole('dialog');
    await user.click(within(settleDialog).getByRole('button', { name: /transferencia/i }));
    await user.click(within(settleDialog).getByRole('button', { name: /confirmar cobro/i }));

    await waitFor(() => {
      expect(settleSpy).toHaveBeenCalledWith('venue-1', 'bk-online', {
        amountCents: 1_960_000,
        method: ManualPaymentMethod.TRANSFER,
      });
    });

    expect(await within(panel).findByText(/saldo saldado/i)).toBeInTheDocument();
  });

  it('switches to weekly view querying from/to (Mon-Sun) and supports inline booking cancellation', async () => {
    const user = userEvent.setup();
    vi.spyOn(b2bApi, 'listMyVenues').mockResolvedValue([VENUE_1]);
    const agendaSpy = vi.spyOn(b2bApi, 'getVenueAgenda').mockResolvedValue(AGENDA_V1);
    vi.spyOn(b2bApi, 'getVenueHours').mockResolvedValue(HOURS_V1);

    const statusSpy = vi.spyOn(b2bApi, 'updateBookingStatus').mockResolvedValueOnce({
      booking: {
        ...CONFIRMED_PENDING_BALANCE,
        status: BookingStatus.CANCELLED,
        cancelReason: 'Lluvia intensa',
      },
      previousStatus: BookingStatus.CONFIRMED,
      refundEligible: true,
    });

    render(<AgendaView />);
    const bookingBtn = await screen.findByRole('button', { name: /lucía gómez/i });
    await user.click(bookingBtn);

    const panel = screen.getByRole('complementary', { name: /detalle del turno/i });
    await user.click(within(panel).getByRole('button', { name: /cancelar turno/i }));
    await user.type(within(panel).getByLabelText(/motivo \(opcional\)/i), 'Lluvia intensa');
    await user.click(within(panel).getByRole('button', { name: /confirmar cancelación/i }));

    await waitFor(() => {
      expect(statusSpy).toHaveBeenCalledWith('venue-1', 'bk-online', {
        status: 'CANCELLED',
        reason: 'Lluvia intensa',
      });
    });

    // Switch to Weekly View
    const expectedWeek = getWeekRangeForDate(TODAY);
    await user.click(screen.getByRole('tab', { name: /semana/i }));

    await waitFor(() => {
      expect(agendaSpy).toHaveBeenCalledWith(
        'venue-1',
        { from: expectedWeek.from, to: expectedWeek.to },
        expect.any(AbortSignal),
      );
    });
    expect(screen.getAllByRole('region', { name: /turnos del/i })).toHaveLength(7);
  });
});
