// @vitest-environment jsdom

import {
  BookingSeriesStatus,
  SportType,
  SurfaceType,
  VenueRole,
  type CreateRecurringSeriesResultDto,
  type PublicVenueCourtDto,
  type RecurringSeriesDto,
} from '@canchi/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecurringSeriesModal } from '@/components/b2b/recurring-series-modal';
import { ApiError } from '@/lib/api-client';
import { b2bApi } from '@/lib/b2b-api';

const COURTS: PublicVenueCourtDto[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Cancha 1 Blindex',
    sport: SportType.PADEL,
    surface: SurfaceType.BLINDEX,
    isIndoor: true,
    hasLighting: true,
    slotDurationMin: 60,
    basePriceCents: 2_800_000,
  },
];

const ACTIVE_SERIES: RecurringSeriesDto = {
  id: '22222222-2222-4222-8222-222222222222',
  venueId: 'venue-1',
  courtId: COURTS[0]!.id,
  courtName: 'Cancha 1 Blindex',
  sport: SportType.PADEL,
  createdByUserId: 'user-owner',
  guestName: 'Liga Pádel Jueves',
  guestPhone: '1155554444',
  notes: null,
  dayOfWeek: 4,
  startDate: '2027-01-07',
  startTime: '19:00',
  durationMin: 60,
  weeksCount: 8,
  exceptionDates: ['2027-01-21'],
  status: BookingSeriesStatus.ACTIVE,
  activeOccurrencesCount: 7,
  cancelledOccurrencesCount: 0,
  createdAt: '2026-12-27T12:00:00.000Z',
  updatedAt: '2026-12-27T12:00:00.000Z',
};

describe('RecurringSeriesModal (FE-036)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('previews recurring dates with conflicts and holiday exceptions before creating', async () => {
    const user = userEvent.setup();
    const previewResult: CreateRecurringSeriesResultDto = {
      preview: true,
      series: null,
      occurrences: [
        {
          date: '2027-01-07',
          startsAt: '2027-01-07T19:00:00-03:00',
          endsAt: '2027-01-07T20:00:00-03:00',
          status: 'AVAILABLE',
          priceCents: 2_800_000,
        },
        {
          date: '2027-01-14',
          startsAt: '2027-01-14T19:00:00-03:00',
          endsAt: '2027-01-14T20:00:00-03:00',
          status: 'CONFLICT',
          priceCents: 0,
        },
        {
          date: '2027-01-21',
          startsAt: '2027-01-21T19:00:00-03:00',
          endsAt: '2027-01-21T20:00:00-03:00',
          status: 'SKIPPED_EXCEPTION',
          priceCents: 0,
        },
      ],
      conflicts: [
        {
          date: '2027-01-14',
          startsAt: '2027-01-14T19:00:00-03:00',
          endsAt: '2027-01-14T20:00:00-03:00',
          reason: 'Overlaps with an existing active booking',
        },
      ],
      totalEstimatedPriceCents: 2_800_000,
    };

    const createSpy = vi
      .spyOn(b2bApi, 'createRecurringSeries')
      .mockResolvedValueOnce(previewResult);

    render(
      <RecurringSeriesModal
        open
        venueId="venue-1"
        venueRole={VenueRole.OWNER}
        courts={COURTS}
        defaultDate="2027-01-07"
        onClose={vi.fn()}
        onSeriesChanged={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText(/jugador o grupo/i), 'Equipo Norte');
    const weeksInput = screen.getByLabelText(/cantidad de semanas/i);
    await user.clear(weeksInput);
    await user.type(weeksInput, '3');

    const exceptionInput = screen.getByLabelText(/fecha excepción/i);
    await user.type(exceptionInput, '2027-01-21');
    await user.click(screen.getByRole('button', { name: /agregar feriado/i }));
    expect(screen.getByText('2027-01-21')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /vista previa de fechas/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        'venue-1',
        expect.objectContaining({
          courtId: COURTS[0]!.id,
          startDate: '2027-01-07',
          weeksCount: 3,
          exceptionDates: ['2027-01-21'],
          guestName: 'Equipo Norte',
          previewOnly: true,
        }),
      );
    });

    const previewPanel = await screen.findByTestId('recurring-preview-panel');
    expect(within(previewPanel).getByText('Disponible')).toBeInTheDocument();
    expect(within(previewPanel).getByText('Conflicto')).toBeInTheDocument();
    expect(within(previewPanel).getByText('Feriado omitido')).toBeInTheDocument();
    expect(within(previewPanel).getByText(/1 disponibles/i)).toBeInTheDocument();
    expect(within(previewPanel).getByText(/1 con conflicto/i)).toBeInTheDocument();
    expect(within(previewPanel).getByText(/1 excepciones/i)).toBeInTheDocument();
    expect(within(previewPanel).getAllByText(/\$\s*28\.000/).length).toBeGreaterThanOrEqual(1);
    expect(within(previewPanel).getByRole('alert')).toHaveTextContent(/fecha\(s\) ocupadas/i);
  });

  it('handles 409 conflicts and allows confirming with skipConflicts=true', async () => {
    const user = userEvent.setup();
    const onSeriesChanged = vi.fn();
    const onClose = vi.fn();

    const createSpy = vi
      .spyOn(b2bApi, 'createRecurringSeries')
      .mockRejectedValueOnce(
        new ApiError(
          'One or more recurring dates conflict with existing bookings',
          409,
          'recurring_series_conflicts',
          {
            conflicts: [
              {
                date: '2027-01-14',
                startsAt: '2027-01-14T19:00:00-03:00',
                endsAt: '2027-01-14T20:00:00-03:00',
                reason: 'Overlaps with an existing active booking',
              },
            ],
          },
        ),
      )
      .mockResolvedValueOnce({
        preview: false,
        series: ACTIVE_SERIES,
        occurrences: [
          {
            date: '2027-01-07',
            startsAt: '2027-01-07T19:00:00-03:00',
            endsAt: '2027-01-07T20:00:00-03:00',
            status: 'AVAILABLE',
            priceCents: 2_800_000,
          },
          {
            date: '2027-01-14',
            startsAt: '2027-01-14T19:00:00-03:00',
            endsAt: '2027-01-14T20:00:00-03:00',
            status: 'CONFLICT',
            priceCents: 0,
          },
        ],
        conflicts: [
          {
            date: '2027-01-14',
            startsAt: '2027-01-14T19:00:00-03:00',
            endsAt: '2027-01-14T20:00:00-03:00',
            reason: 'Overlaps with an existing active booking',
          },
        ],
        totalEstimatedPriceCents: 2_800_000,
      });

    render(
      <RecurringSeriesModal
        open
        venueId="venue-1"
        venueRole={VenueRole.MANAGER}
        courts={COURTS}
        defaultDate="2027-01-07"
        onClose={onClose}
        onSeriesChanged={onSeriesChanged}
      />,
    );

    await user.type(screen.getByLabelText(/jugador o grupo/i), 'Liga Pádel Jueves');
    await user.click(screen.getByRole('button', { name: /confirmar turno fijo/i }));

    expect(await screen.findByText(/2027-01-14/)).toBeInTheDocument();
    const skipConfirmBtn = screen.getByRole('button', { name: /omitir conflictos y confirmar/i });
    await user.click(skipConfirmBtn);

    await waitFor(() => {
      expect(createSpy).toHaveBeenNthCalledWith(
        2,
        'venue-1',
        expect.objectContaining({
          previewOnly: false,
          skipConflicts: true,
        }),
      );
    });

    expect(onSeriesChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'success',
        title: 'Turno fijo creado',
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('lists and cancels active series in 2 steps, and renders read-only for RECEPTIONIST', async () => {
    const user = userEvent.setup();
    const onSeriesChanged = vi.fn();

    const listSpy = vi.spyOn(b2bApi, 'listRecurringSeries').mockResolvedValue([ACTIVE_SERIES]);
    const cancelSpy = vi.spyOn(b2bApi, 'cancelRecurringSeries').mockResolvedValueOnce({
      seriesId: ACTIVE_SERIES.id,
      status: BookingSeriesStatus.CANCELLED,
      cancelledOccurrencesCount: 6,
      preservedPastOccurrencesCount: 1,
    });

    const { rerender } = render(
      <RecurringSeriesModal
        open
        venueId="venue-1"
        venueRole={VenueRole.OWNER}
        courts={COURTS}
        defaultDate="2027-01-07"
        onClose={vi.fn()}
        onSeriesChanged={onSeriesChanged}
      />,
    );

    await user.click(screen.getByRole('tab', { name: /series activas/i }));

    expect(await screen.findByText('Liga Pádel Jueves')).toBeInTheDocument();
    expect(listSpy).toHaveBeenCalledWith('venue-1', expect.any(AbortSignal));
    expect(screen.getByText(/7\/8 turnos activos/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cancelar serie/i }));
    await user.click(screen.getByRole('button', { name: /confirmar cancelación/i }));

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith(ACTIVE_SERIES.id);
    });
    expect(onSeriesChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Serie recurrente cancelada',
      }),
    );
    expect(await screen.findByText('Cancelada')).toBeInTheDocument();

    // Receptionist sees active list read-only without create/cancel controls
    rerender(
      <RecurringSeriesModal
        open
        venueId="venue-1"
        venueRole={VenueRole.RECEPTIONIST}
        courts={COURTS}
        defaultDate="2027-01-07"
        onClose={vi.fn()}
        onSeriesChanged={onSeriesChanged}
      />,
    );

    expect(await screen.findByText('Liga Pádel Jueves')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancelar serie/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /nuevo turno fijo/i }));
    expect(screen.getByText(/solo lectura/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /confirmar turno fijo/i })).not.toBeInTheDocument();
  });
});
