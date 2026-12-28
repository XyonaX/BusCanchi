'use client';

import {
  BookingSource,
  BookingStatus,
  formatArsFromCents,
  ManualBookingSource,
  type AgendaBookingDto,
  type MyVenueDto,
  type OperatingHourDto,
  type SettleBookingBalanceResultDto,
  type UpdateBookingStatusResultDto,
  type VenueAgendaDto,
} from '@canchi/shared';
import {
  AlertCircle,
  Ban,
  Banknote,
  Building2,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  Plus,
  RefreshCw,
  Repeat,
  User,
  UserCheck,
  UserX,
  Wallet,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { WebPushOptInCard } from '@/components/pwa/web-push-opt-in-card';
import { SPORT_LABELS, SURFACE_LABELS } from '@/components/search/search-demo-data';
import { Badge, Button, Card, Select, Skeleton, Toast } from '@/components/ui';
import {
  addDaysIsoDate,
  AGENDA_LEGEND_KINDS,
  AGENDA_STATUS_META,
  buildDailyCourtCells,
  buildDailyGridRows,
  computeAgendaSummary,
  formatAgendaDateHeading,
  formatAgendaDayChip,
  formatBookingTimeSpan,
  getAgendaVisualKind,
  getBookingDisplayName,
  getTodayArgentinaIsoDate,
  getWeekRangeForDate,
  groupBookingsByArgentinaDate,
  isBookingInactiveOnGrid,
  MANUAL_PAYMENT_METHOD_LABELS,
  type AgendaVisualKind,
} from '@/lib/agenda-helpers';
import { b2bApi } from '@/lib/b2b-api';
import { cn } from '@/lib/cn';
import { useDashboardVenueStore } from '@/stores/dashboard-venue-store';
import { AgendaBookingDetailPanel } from './agenda-booking-detail-panel';
import { AgendaSettleModal } from './agenda-settle-modal';
import { AgendaSlotModal, type AgendaSlotSelection } from './agenda-slot-modal';
import { RecurringSeriesModal } from './recurring-series-modal';

type AgendaViewMode = 'day' | 'week';

interface ToastState {
  variant: 'success' | 'info' | 'warning' | 'danger';
  title: string;
  description?: string;
}

const STATUS_SMALL_ICONS: Record<AgendaVisualKind, ReactNode> = {
  CONFIRMED: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  WALK_IN: <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  PENDING_PAYMENT: <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  CHECKED_IN: <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  BLOCKED: <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  NO_SHOW: <UserX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  COMPLETED: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  CANCELLED: <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
};

export function AgendaView() {
  const storeVenueId = useDashboardVenueStore((s) => s.activeVenueId);
  const setStoreVenueId = useDashboardVenueStore((s) => s.setActiveVenueId);

  const [venues, setVenues] = useState<MyVenueDto[]>([]);
  const [isLoadingVenues, setIsLoadingVenues] = useState(true);
  const [venuesError, setVenuesError] = useState<string | null>(null);
  const [venuesReloadNonce, setVenuesReloadNonce] = useState(0);

  const [viewMode, setViewMode] = useState<AgendaViewMode>('day');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayArgentinaIsoDate());
  const [courtFilter, setCourtFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<AgendaVisualKind | 'ALL'>('ALL');
  const [showCancelled, setShowCancelled] = useState(false);

  const [agenda, setAgenda] = useState<VenueAgendaDto | null>(null);
  const [operatingHours, setOperatingHours] = useState<OperatingHourDto[]>([]);
  const [isLoadingAgenda, setIsLoadingAgenda] = useState(false);
  const [agendaError, setAgendaError] = useState<string | null>(null);
  const [agendaReloadNonce, setAgendaReloadNonce] = useState(0);

  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [slotModalSelection, setSlotModalSelection] = useState<AgendaSlotSelection | null>(null);
  const [recurringModalOpen, setRecurringModalOpen] = useState(false);
  const [settleBooking, setSettleBooking] = useState<AgendaBookingDto | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadVenues() {
      setIsLoadingVenues(true);
      setVenuesError(null);
      try {
        const list = await b2bApi.listMyVenues(controller.signal);
        if (controller.signal.aborted) return;
        setVenues(list);
      } catch (err) {
        if (controller.signal.aborted) return;
        setVenuesError(
          err instanceof Error
            ? err.message
            : 'No pudimos cargar las sedes disponibles. Intentá nuevamente.',
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingVenues(false);
        }
      }
    }

    void loadVenues();
    return () => controller.abort();
  }, [venuesReloadNonce]);

  useEffect(() => {
    if (venues.length === 0) return;
    if (!storeVenueId || !venues.some((v) => v.id === storeVenueId)) {
      setStoreVenueId(venues[0]!.id);
    }
  }, [venues, storeVenueId, setStoreVenueId]);

  const activeVenue = useMemo(
    () => venues.find((v) => v.id === storeVenueId) ?? venues[0] ?? null,
    [venues, storeVenueId],
  );

  // Reset contextual selections whenever active venue switches globally
  useEffect(() => {
    setSelectedBookingId(null);
    setSlotModalSelection(null);
    setRecurringModalOpen(false);
    setSettleBooking(null);
    setCourtFilter('ALL');
    setStatusFilter('ALL');
    setShowCancelled(false);
    setAgenda(null);
  }, [activeVenue?.id]);

  const weekRange = useMemo(() => getWeekRangeForDate(selectedDate), [selectedDate]);

  useEffect(() => {
    if (!activeVenue) return;
    const controller = new AbortController();
    const currentVenueId = activeVenue.id;

    async function loadAgendaData() {
      setIsLoadingAgenda(true);
      setAgendaError(null);
      try {
        const agendaQuery =
          viewMode === 'day' ? { date: selectedDate } : { from: weekRange.from, to: weekRange.to };

        const [agendaData, hoursData] = await Promise.all([
          b2bApi.getVenueAgenda(currentVenueId, agendaQuery, controller.signal),
          b2bApi.getVenueHours(currentVenueId, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setAgenda(agendaData);
        setOperatingHours(hoursData);
      } catch (err) {
        if (controller.signal.aborted) return;
        setAgendaError(
          err instanceof Error
            ? err.message
            : 'No pudimos cargar la agenda de la sede seleccionada.',
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingAgenda(false);
        }
      }
    }

    void loadAgendaData();
    return () => controller.abort();
  }, [activeVenue, viewMode, selectedDate, weekRange.from, weekRange.to, agendaReloadNonce]);

  const courts = useMemo(() => agenda?.courts ?? [], [agenda?.courts]);
  const allBookings = useMemo(() => agenda?.bookings ?? [], [agenda?.bookings]);

  const visibleCourts = useMemo(() => {
    if (courtFilter === 'ALL') return courts;
    return courts.filter((c) => c.id === courtFilter);
  }, [courts, courtFilter]);

  const filteredBookingsForSummary = useMemo(() => {
    if (courtFilter === 'ALL') return allBookings;
    return allBookings.filter((b) => b.courtId === courtFilter);
  }, [allBookings, courtFilter]);

  const summary = useMemo(
    () => computeAgendaSummary(filteredBookingsForSummary),
    [filteredBookingsForSummary],
  );

  const cancelledBookings = useMemo(
    () => filteredBookingsForSummary.filter((b) => isBookingInactiveOnGrid(b)),
    [filteredBookingsForSummary],
  );

  const dailyGrid = useMemo(
    () =>
      buildDailyGridRows({
        isoDate: selectedDate,
        courts: visibleCourts,
        operatingHours,
        bookings: filteredBookingsForSummary,
      }),
    [selectedDate, visibleCourts, operatingHours, filteredBookingsForSummary],
  );

  const cellsByCourtId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof buildDailyCourtCells>>();
    for (const court of visibleCourts) {
      map.set(
        court.id,
        buildDailyCourtCells({
          isoDate: selectedDate,
          courtId: court.id,
          rows: dailyGrid.rows,
          bookings: filteredBookingsForSummary,
        }),
      );
    }
    return map;
  }, [visibleCourts, selectedDate, dailyGrid.rows, filteredBookingsForSummary]);

  const weeklyBookingsByDay = useMemo(
    () => groupBookingsByArgentinaDate(filteredBookingsForSummary, weekRange.days),
    [filteredBookingsForSummary, weekRange.days],
  );

  const selectedBooking = useMemo(
    () => allBookings.find((b) => b.id === selectedBookingId) ?? null,
    [allBookings, selectedBookingId],
  );

  const selectedBookingCourtSurface = useMemo(() => {
    if (!selectedBooking) return undefined;
    return courts.find((c) => c.id === selectedBooking.courtId)?.surface;
  }, [courts, selectedBooking]);

  const handleOpenQuickCreate = useCallback(() => {
    if (courts.length === 0) return;
    const defaultCourtId = courtFilter !== 'ALL' ? courtFilter : courts[0]!.id;
    setSlotModalSelection({
      courtId: defaultCourtId,
      isoDate: selectedDate,
      startMin: 18 * 60,
      mode: ManualBookingSource.WALK_IN,
    });
  }, [courts, courtFilter, selectedDate]);

  const handleNavigateDate = useCallback(
    (direction: -1 | 1) => {
      const delta = viewMode === 'week' ? direction * 7 : direction;
      setSelectedDate((prev) => addDaysIsoDate(prev, delta));
    },
    [viewMode],
  );

  const handleManualCreated = useCallback((created: AgendaBookingDto) => {
    setAgenda((prev) => {
      if (!prev) return prev;
      const nextBookings = [...prev.bookings, created].sort(
        (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
      );
      return { ...prev, bookings: nextBookings };
    });
    setToast({
      variant: 'success',
      title: created.source === BookingSource.BLOCKED ? 'Horario bloqueado' : 'Turno cargado',
      description:
        created.source === BookingSource.BLOCKED
          ? `${created.courtName} · ${formatBookingTimeSpan(created.startsAt, created.endsAt)} hs.`
          : `${getBookingDisplayName(created)} en ${created.courtName} · ${formatBookingTimeSpan(created.startsAt, created.endsAt)} hs.`,
    });
  }, []);

  const handleStatusUpdated = useCallback(
    (result: UpdateBookingStatusResultDto) => {
      setAgenda((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          bookings: prev.bookings.map((b) => (b.id === result.booking.id ? result.booking : b)),
        };
      });

      if (result.booking.status === BookingStatus.CANCELLED && !showCancelled) {
        setSelectedBookingId(null);
      }

      if (result.booking.status === BookingStatus.CHECKED_IN) {
        setToast({
          variant: 'success',
          title: 'Check-in registrado',
          description: `${getBookingDisplayName(result.booking)} ya figura en cancha.`,
        });
      } else if (result.booking.status === BookingStatus.NO_SHOW) {
        setToast({
          variant: 'warning',
          title: 'Ausencia registrada (No-Show)',
          description: `${getBookingDisplayName(result.booking)} quedó marcado como ausente.`,
        });
      } else {
        setToast({
          variant: 'info',
          title: 'Turno cancelado',
          description: result.refundEligible
            ? 'El horario volvió a quedar libre. El pago online queda elegible para reembolso.'
            : 'El horario volvió a quedar disponible en la agenda.',
        });
      }
    },
    [showCancelled],
  );

  const handleSettled = useCallback((result: SettleBookingBalanceResultDto) => {
    setAgenda((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        bookings: prev.bookings.map((b) => (b.id === result.booking.id ? result.booking : b)),
      };
    });
    const methodLabel = MANUAL_PAYMENT_METHOD_LABELS[result.payment.method];
    setToast({
      variant: 'success',
      title: 'Cobro registrado en sede',
      description: `${formatArsFromCents(result.payment.amountCents)} (${methodLabel}) para ${getBookingDisplayName(result.booking)}.`,
    });
  }, []);

  const handleBlockReleased = useCallback((bookingId: string) => {
    setAgenda((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        bookings: prev.bookings.map((b) =>
          b.id === bookingId ? { ...b, status: BookingStatus.CANCELLED } : b,
        ),
      };
    });
    setSelectedBookingId(null);
    setToast({
      variant: 'success',
      title: 'Bloqueo liberado',
      description: 'La cancha volvió a quedar disponible para reservas.',
    });
  }, []);

  const periodHeading = useMemo(() => {
    if (viewMode === 'day') {
      return formatAgendaDateHeading(selectedDate);
    }
    const startChip = formatAgendaDayChip(weekRange.from);
    const endChip = formatAgendaDayChip(weekRange.to);
    return `${startChip.dayNumber} ${startChip.monthShort} – ${endChip.dayNumber} ${endChip.monthShort}`;
  }, [viewMode, selectedDate, weekRange.from, weekRange.to]);

  const todayIso = useMemo(() => getTodayArgentinaIsoDate(), []);

  if (isLoadingVenues) {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-5">
        <Skeleton className="h-12 w-72 rounded-xl" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  if (venuesError && venues.length === 0) {
    return (
      <Card className="mx-auto flex max-w-xl flex-col items-center justify-center p-8 text-center">
        <AlertCircle className="mb-3 h-8 w-8 text-status-danger-text" aria-hidden="true" />
        <h1 className="font-display text-xl font-bold text-text-primary">
          No pudimos cargar tus sedes
        </h1>
        <p className="mt-2 text-sm text-text-secondary">{venuesError}</p>
        <Button
          type="button"
          variant="primary"
          leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
          onClick={() => setVenuesReloadNonce((n) => n + 1)}
          className="mt-5 min-h-12"
        >
          Reintentar
        </Button>
      </Card>
    );
  }

  if (!activeVenue) {
    return (
      <Card className="mx-auto flex max-w-xl flex-col items-center justify-center p-10 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border-default bg-surface-muted text-text-secondary">
          <Building2 className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-bold text-text-primary">
          Primero creá tu primera sede
        </h1>
        <p className="mt-2 text-sm text-text-secondary">
          Para operar la agenda diaria y semanal necesitás al menos una sede registrada con canchas
          activas.
        </p>
        <Link href="/gestion/onboarding" className="mt-6">
          <Button type="button" variant="primary" className="min-h-12">
            Ir al onboarding
          </Button>
        </Link>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {activeVenue.name}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Agenda Operativa
          </h1>
          <p className="text-sm text-text-secondary">
            Tocá un horario libre para cargar un turno mostrador o bloquear la cancha, o seleccioná
            un turno para registrar cobros y check-in.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="secondary"
            disabled={courts.length === 0}
            leftIcon={<Repeat className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setRecurringModalOpen(true)}
            className="min-h-12"
          >
            Turnos fijos
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={courts.length === 0}
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={handleOpenQuickCreate}
            className="min-h-12"
          >
            Cargar turno / Bloquear
          </Button>
        </div>
      </div>

      {/* Toast feedback */}
      {toast && (
        <Toast
          variant={toast.variant}
          title={toast.title}
          description={toast.description}
          onDismiss={() => setToast(null)}
        />
      )}

      {/* Error banner */}
      {agendaError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-sm text-status-danger-text"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{agendaError}</span>
          </div>
          <Button
            type="button"
            variant="secondary"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setAgendaReloadNonce((n) => n + 1)}
            className="min-h-11"
          >
            Reintentar
          </Button>
        </div>
      )}

      <WebPushOptInCard context="b2b_agenda" />

      {/* Operational toolbar */}
      <Card className="p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Date navigator */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleNavigateDate(-1)}
              aria-label={viewMode === 'day' ? 'Día anterior' : 'Semana anterior'}
              className="inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-lg border border-border-default bg-surface-card text-text-primary hover:border-border-strong hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>

            <Button
              type="button"
              variant="secondary"
              onClick={() => setSelectedDate(todayIso)}
              className="min-h-12"
            >
              Hoy
            </Button>

            <input
              type="date"
              aria-label="Fecha de la agenda"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="min-h-12 rounded-lg border border-border-default bg-surface-card px-3 text-sm font-medium text-text-primary tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            />

            <button
              type="button"
              onClick={() => handleNavigateDate(1)}
              aria-label={viewMode === 'day' ? 'Día siguiente' : 'Semana siguiente'}
              className="inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-lg border border-border-default bg-surface-card text-text-primary hover:border-border-strong hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>

            <span className="px-1 text-sm font-semibold text-text-primary tabular-nums">
              {periodHeading}
            </span>
          </div>

          {/* Right controls: view switcher + court filter + refresh */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Vista de la agenda"
              className="inline-flex rounded-lg border border-border-default bg-surface-muted p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'day'}
                onClick={() => setViewMode('day')}
                className={cn(
                  'inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm font-semibold transition-colors',
                  viewMode === 'day'
                    ? 'bg-surface-card text-text-primary shadow-xs'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                <span>Día</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'week'}
                onClick={() => setViewMode('week')}
                className={cn(
                  'inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm font-semibold transition-colors',
                  viewMode === 'week'
                    ? 'bg-surface-card text-text-primary shadow-xs'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                <CalendarRange className="h-4 w-4" aria-hidden="true" />
                <span>Semana</span>
              </button>
            </div>

            {courts.length > 0 && (
              <div className="w-48">
                <Select
                  aria-label="Filtrar por cancha"
                  value={courtFilter}
                  onChange={(e) => setCourtFilter(e.target.value)}
                  options={[
                    { value: 'ALL', label: 'Todas las canchas' },
                    ...courts.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => setAgendaReloadNonce((n) => n + 1)}
              aria-label="Actualizar agenda"
              className="inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-lg border border-border-default bg-surface-card text-text-secondary hover:border-border-strong hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              <RefreshCw
                className={cn('h-4 w-4', isLoadingAgenda && 'animate-spin')}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </Card>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-border-default bg-surface-card p-4">
          <div className="flex items-center justify-between text-text-secondary">
            <span className="text-xs font-semibold uppercase tracking-wide">Turnos activos</span>
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-text-primary tabular-nums">
            {summary.activeBookingsCount}
          </p>
          <p className="mt-1 text-xs text-text-secondary tabular-nums">
            {summary.onlineCount} online · {summary.walkInCount} mostrador
          </p>
        </div>

        <div
          className={cn(
            'rounded-2xl border p-4',
            summary.totalRemainingAtClubCents > 0
              ? 'border-status-warning-border bg-status-warning-bg'
              : 'border-border-default bg-surface-card',
          )}
        >
          <div
            className={cn(
              'flex items-center justify-between',
              summary.totalRemainingAtClubCents > 0
                ? 'text-status-warning-text'
                : 'text-text-secondary',
            )}
          >
            <span className="text-xs font-semibold uppercase tracking-wide">
              Falta cobrar en sede
            </span>
            <Wallet className="h-4 w-4" aria-hidden="true" />
          </div>
          <p
            className={cn(
              'mt-2 font-display text-2xl font-bold tabular-nums',
              summary.totalRemainingAtClubCents > 0
                ? 'text-status-warning-text'
                : 'text-text-primary',
            )}
          >
            {formatArsFromCents(summary.totalRemainingAtClubCents)}
          </p>
          <p
            className={cn(
              'mt-1 text-xs tabular-nums',
              summary.totalRemainingAtClubCents > 0
                ? 'text-status-warning-text/90'
                : 'text-text-secondary',
            )}
          >
            {summary.pendingPaymentCount} pago pendiente
          </p>
        </div>

        <div className="rounded-2xl border border-border-default bg-surface-card p-4">
          <div className="flex items-center justify-between text-text-secondary">
            <span className="text-xs font-semibold uppercase tracking-wide">Cobrado en sede</span>
            <Banknote className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-text-primary tabular-nums">
            {formatArsFromCents(summary.totalPaidAtClubCents)}
          </p>
          <p className="mt-1 text-xs text-text-secondary tabular-nums">
            Online MP: {formatArsFromCents(summary.totalPaidOnlineCents)}
          </p>
        </div>

        <div className="rounded-2xl border border-border-default bg-surface-card p-4">
          <div className="flex items-center justify-between text-text-secondary">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Check-in / Bloqueos
            </span>
            <UserCheck className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-text-primary tabular-nums">
            {summary.checkedInCount} / {summary.blockedCount}
          </p>
          <p className="mt-1 text-xs text-text-secondary tabular-nums">
            {summary.noShowCount} ausentes · {summary.cancelledCount} cancelados
          </p>
        </div>
      </div>

      {/* Interactive Status Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filtrar por estado"
        >
          <button
            type="button"
            aria-pressed={statusFilter === 'ALL'}
            onClick={() => setStatusFilter('ALL')}
            className={cn(
              'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors',
              statusFilter === 'ALL'
                ? 'border-brand-primary bg-brand-primary text-white'
                : 'border-border-default bg-surface-card text-text-secondary hover:border-border-strong hover:text-text-primary',
            )}
          >
            Todos
          </button>

          {AGENDA_LEGEND_KINDS.map((kind) => {
            const meta = AGENDA_STATUS_META[kind];
            const active = statusFilter === kind;
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter((prev) => (prev === kind ? 'ALL' : kind))}
                className={cn(
                  'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors',
                  active
                    ? 'border-brand-primary bg-brand-primary-soft text-brand-primary-text'
                    : 'border-border-default bg-surface-card text-text-secondary hover:border-border-strong hover:text-text-primary',
                )}
              >
                <span
                  className={cn('h-2.5 w-2.5 rounded-full', meta.dotClass)}
                  aria-hidden="true"
                />
                <span>{meta.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {summary.cancelledCount > 0 && (
          <button
            type="button"
            aria-pressed={showCancelled}
            onClick={() => setShowCancelled((prev) => !prev)}
            className={cn(
              'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition-colors tabular-nums',
              showCancelled
                ? 'border-border-strong bg-surface-muted text-text-primary'
                : 'border-border-default bg-surface-card text-text-secondary hover:border-border-strong hover:text-text-primary',
            )}
          >
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {showCancelled ? 'Ocultar' : 'Mostrar'} cancelados ({summary.cancelledCount})
            </span>
          </button>
        )}
      </div>

      {/* Main Content Area: Grid + Detail Panel */}
      {isLoadingAgenda && !agenda ? (
        <div role="status" aria-busy="true">
          <Skeleton className="h-[460px] w-full rounded-2xl" />
        </div>
      ) : courts.length === 0 ? (
        <Card className="flex flex-col items-center justify-center p-10 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border-default bg-surface-muted text-text-secondary">
            <LayoutGrid className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="font-display text-xl font-bold text-text-primary">
            Esta sede todavía no tiene canchas activas
          </h2>
          <p className="mt-2 max-w-md text-sm text-text-secondary">
            Creá y activá tus canchas para comenzar a visualizar turnos y recibir reservas desde la
            agenda.
          </p>
          <Link href="/gestion/canchas" className="mt-5">
            <Button type="button" variant="primary" className="min-h-12">
              Ir a Canchas y Fotos
            </Button>
          </Link>
        </Card>
      ) : (
        <div className="flex items-start gap-5">
          <div className="min-w-0 flex-1 space-y-5">
            {viewMode === 'day' ? (
              <>
                {dailyGrid.isVenueClosedOnDay && (
                  <div
                    role="status"
                    className="rounded-xl border border-status-info-border bg-status-info-bg px-4 py-3 text-sm text-status-info-text"
                  >
                    Según tus horarios operativos, la sede figura cerrada este día. Igual podés
                    cargar turnos excepcionales o revisar reservas existentes.
                  </div>
                )}

                <div className="overflow-x-auto rounded-2xl border border-border-default bg-surface-card">
                  <table className="w-full min-w-[680px] border-collapse">
                    <thead>
                      <tr className="border-b border-border-default bg-surface-canvas">
                        <th
                          scope="col"
                          className="sticky left-0 z-10 w-20 border-r border-border-default bg-surface-canvas px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-text-secondary"
                        >
                          Hora
                        </th>
                        {visibleCourts.map((court) => (
                          <th
                            key={court.id}
                            scope="col"
                            className="min-w-[210px] border-r border-border-default px-3 py-3 text-left last:border-r-0"
                          >
                            <p className="font-display text-sm font-bold text-text-primary">
                              {court.name}
                            </p>
                            <p className="mt-0.5 text-xs font-medium text-text-secondary tabular-nums">
                              {SPORT_LABELS[court.sport]} · {SURFACE_LABELS[court.surface]} ·{' '}
                              {court.slotDurationMin}m · {formatArsFromCents(court.basePriceCents)}
                            </p>
                          </th>
                        ))}
                      </tr>
                    </thead>

                    <tbody>
                      {dailyGrid.rows.map((row, rowIdx) => (
                        <tr
                          key={row.startMin}
                          className="border-b border-border-default last:border-b-0"
                        >
                          <th
                            scope="row"
                            className="sticky left-0 z-10 border-r border-border-default bg-surface-card px-3 py-2 text-left align-top text-xs font-semibold text-text-secondary tabular-nums"
                          >
                            <span>{row.label}</span>
                            {row.isNextDay && (
                              <span className="block text-[10px] font-medium text-text-muted">
                                +1 día
                              </span>
                            )}
                          </th>

                          {visibleCourts.map((court) => {
                            const cell = cellsByCourtId.get(court.id)?.[rowIdx];
                            if (!cell || cell.kind === 'covered') return null;

                            if (cell.kind === 'free') {
                              return (
                                <td
                                  key={court.id}
                                  className="border-r border-border-default p-1.5 align-top last:border-r-0"
                                >
                                  <button
                                    type="button"
                                    aria-label={`Agendar o bloquear ${court.name} ${row.label} hs`}
                                    onClick={() =>
                                      setSlotModalSelection({
                                        courtId: court.id,
                                        isoDate: selectedDate,
                                        startMin: row.startMin,
                                        mode: ManualBookingSource.WALK_IN,
                                      })
                                    }
                                    className={cn(
                                      'group flex min-h-12 w-full cursor-pointer items-center justify-center rounded-lg border border-dashed border-transparent px-2 text-xs font-medium text-text-muted transition-colors',
                                      'hover:border-brand-primary hover:bg-brand-primary-soft hover:text-brand-primary-text',
                                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                                    )}
                                  >
                                    <span className="inline-flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Disponible</span>
                                    </span>
                                  </button>
                                </td>
                              );
                            }

                            const booking = cell.booking;
                            const kind = getAgendaVisualKind(booking);
                            const meta = AGENDA_STATUS_META[kind];
                            const isSelected = booking.id === selectedBookingId;
                            const isDimmed = statusFilter !== 'ALL' && statusFilter !== kind;
                            const isBlock = booking.source === BookingSource.BLOCKED;
                            const balanceText = isBlock
                              ? 'Bloqueo interno'
                              : booking.remainingAtClubCents > 0
                                ? `Falta cobrar ${formatArsFromCents(booking.remainingAtClubCents)}`
                                : 'Saldado';

                            return (
                              <td
                                key={court.id}
                                rowSpan={cell.rowSpan}
                                className="border-r border-border-default p-1.5 align-top last:border-r-0"
                              >
                                <button
                                  type="button"
                                  aria-label={`${getBookingDisplayName(booking)}, ${court.name}, ${formatBookingTimeSpan(booking.startsAt, booking.endsAt)} hs, ${meta.shortLabel}, ${balanceText}`}
                                  aria-pressed={isSelected}
                                  onClick={() => setSelectedBookingId(booking.id)}
                                  className={cn(
                                    'flex h-full min-h-12 w-full cursor-pointer flex-col justify-between gap-1.5 rounded-xl border p-2.5 text-left transition-all',
                                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                                    meta.cardClasses,
                                    isSelected && 'ring-2 ring-brand-primary ring-offset-1',
                                    isDimmed && 'opacity-35',
                                  )}
                                >
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center justify-between gap-1">
                                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold">
                                        {STATUS_SMALL_ICONS[kind]}
                                        <span>{meta.shortLabel}</span>
                                      </span>
                                      <span className="text-[11px] font-semibold tabular-nums opacity-90">
                                        {formatBookingTimeSpan(booking.startsAt, booking.endsAt)}
                                      </span>
                                    </div>
                                    <p className="truncate text-sm font-bold text-text-primary">
                                      {getBookingDisplayName(booking)}
                                    </p>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                                    {isBlock ? (
                                      <span className="text-[11px] font-medium opacity-85">
                                        Sin cobro
                                      </span>
                                    ) : booking.remainingAtClubCents > 0 ? (
                                      <span className="rounded-md border border-status-warning-border bg-status-warning-bg px-1.5 py-0.5 text-[11px] font-bold text-status-warning-text tabular-nums">
                                        Falta cobrar{' '}
                                        {formatArsFromCents(booking.remainingAtClubCents)}
                                      </span>
                                    ) : (
                                      <span className="rounded-md border border-status-success-border bg-status-success-bg px-1.5 py-0.5 text-[11px] font-bold text-status-success-text">
                                        Saldado
                                      </span>
                                    )}

                                    {cell.secondaryBookings.length > 0 && (
                                      <span className="rounded-md border border-border-default bg-surface-card px-1.5 py-0.5 text-[10px] font-semibold text-text-secondary tabular-nums">
                                        +{cell.secondaryBookings.length}
                                      </span>
                                    )}
                                  </div>
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              /* Weekly View */
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
                {weekRange.days.map((dayIso) => {
                  const chip = formatAgendaDayChip(dayIso);
                  const isToday = dayIso === todayIso;
                  const rawDayBookings = (weeklyBookingsByDay.get(dayIso) ?? []).filter(
                    (b) => !isBookingInactiveOnGrid(b),
                  );
                  const visibleDayBookings =
                    statusFilter === 'ALL'
                      ? rawDayBookings
                      : rawDayBookings.filter((b) => getAgendaVisualKind(b) === statusFilter);
                  const dayPendingCents = rawDayBookings.reduce(
                    (acc, b) =>
                      b.source !== BookingSource.BLOCKED && b.status !== BookingStatus.NO_SHOW
                        ? acc + b.remainingAtClubCents
                        : acc,
                    0,
                  );

                  return (
                    <section
                      key={dayIso}
                      aria-label={`Turnos del ${formatAgendaDateHeading(dayIso)}`}
                      className={cn(
                        'flex flex-col rounded-2xl border bg-surface-card p-3',
                        isToday ? 'border-brand-primary' : 'border-border-default',
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(dayIso);
                          setViewMode('day');
                        }}
                        className="mb-3 flex min-h-12 w-full cursor-pointer flex-col items-start rounded-xl border border-transparent p-2 text-left transition-colors hover:border-border-default hover:bg-surface-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
                            {chip.weekday}
                          </span>
                          {isToday && <Badge variant="success">Hoy</Badge>}
                        </div>
                        <span className="font-display text-lg font-bold text-text-primary tabular-nums">
                          {chip.dayNumber} {chip.monthShort}
                        </span>
                        <span className="text-[11px] font-medium text-text-secondary tabular-nums">
                          {rawDayBookings.length} turnos
                          {dayPendingCents > 0
                            ? ` · Pend. ${formatArsFromCents(dayPendingCents)}`
                            : ''}
                        </span>
                      </button>

                      <div className="flex flex-1 flex-col gap-2">
                        {visibleDayBookings.length === 0 ? (
                          <p className="rounded-lg border border-dashed border-border-default px-2 py-4 text-center text-xs text-text-muted">
                            Sin turnos
                          </p>
                        ) : (
                          visibleDayBookings.map((booking) => {
                            const kind = getAgendaVisualKind(booking);
                            const meta = AGENDA_STATUS_META[kind];
                            const isSelected = booking.id === selectedBookingId;
                            return (
                              <button
                                key={booking.id}
                                type="button"
                                aria-pressed={isSelected}
                                onClick={() => setSelectedBookingId(booking.id)}
                                className={cn(
                                  'flex min-h-12 w-full cursor-pointer flex-col gap-1 rounded-xl border p-2 text-left transition-colors',
                                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                                  meta.cardClasses,
                                  isSelected && 'ring-2 ring-brand-primary',
                                )}
                              >
                                <div className="flex items-center justify-between gap-1 text-[11px] font-semibold tabular-nums">
                                  <span>
                                    {formatBookingTimeSpan(booking.startsAt, booking.endsAt)}
                                  </span>
                                  {STATUS_SMALL_ICONS[kind]}
                                </div>
                                <p className="truncate text-xs font-bold text-text-primary">
                                  {getBookingDisplayName(booking)}
                                </p>
                                <p className="truncate text-[11px] opacity-90">
                                  {booking.courtName}
                                </p>
                                {booking.source !== BookingSource.BLOCKED &&
                                  (booking.remainingAtClubCents > 0 ? (
                                    <span className="mt-0.5 text-[11px] font-bold text-status-warning-text tabular-nums">
                                      Falta {formatArsFromCents(booking.remainingAtClubCents)}
                                    </span>
                                  ) : (
                                    <span className="mt-0.5 text-[11px] font-bold text-status-success-text">
                                      Saldado
                                    </span>
                                  ))}
                              </button>
                            );
                          })
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const defaultCourtId =
                            courtFilter !== 'ALL' ? courtFilter : courts[0]!.id;
                          setSlotModalSelection({
                            courtId: defaultCourtId,
                            isoDate: dayIso,
                            startMin: 18 * 60,
                            mode: ManualBookingSource.WALK_IN,
                          });
                        }}
                        className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1 rounded-lg border border-dashed border-border-strong px-2 text-xs font-semibold text-text-secondary transition-colors hover:border-brand-primary hover:bg-brand-primary-soft hover:text-brand-primary-text"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Turno</span>
                      </button>
                    </section>
                  );
                })}
              </div>
            )}

            {/* Cancelled / Expired Drawer Section */}
            {showCancelled && cancelledBookings.length > 0 && (
              <Card className="p-4">
                <h2 className="font-display text-base font-bold text-text-primary">
                  Cancelados y expirados del período ({cancelledBookings.length})
                </h2>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {cancelledBookings.map((booking) => (
                    <button
                      key={booking.id}
                      type="button"
                      onClick={() => setSelectedBookingId(booking.id)}
                      className="flex min-h-12 cursor-pointer flex-col gap-1 rounded-xl border border-border-default bg-surface-canvas p-3 text-left transition-colors hover:border-border-strong"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-text-primary">
                          {getBookingDisplayName(booking)}
                        </span>
                        <Badge variant="neutral">{booking.status}</Badge>
                      </div>
                      <p className="text-xs text-text-secondary tabular-nums">
                        {booking.courtName} ·{' '}
                        {formatBookingTimeSpan(booking.startsAt, booking.endsAt)} hs
                      </p>
                    </button>
                  ))}
                </div>
              </Card>
            )}
          </div>

          {/* Detail Side Panel */}
          {selectedBooking && (
            <AgendaBookingDetailPanel
              venueId={activeVenue.id}
              booking={selectedBooking}
              courtSurfaceLabel={selectedBookingCourtSurface}
              onClose={() => setSelectedBookingId(null)}
              onOpenSettle={(b) => setSettleBooking(b)}
              onStatusUpdated={handleStatusUpdated}
              onBlockReleased={handleBlockReleased}
            />
          )}
        </div>
      )}

      {/* Create Manual Booking / Block Modal */}
      <AgendaSlotModal
        open={slotModalSelection !== null}
        venueId={activeVenue.id}
        courts={courts}
        initialSelection={slotModalSelection}
        onClose={() => setSlotModalSelection(null)}
        onCreated={handleManualCreated}
      />

      {/* Settle Balance Modal */}
      <AgendaSettleModal
        open={settleBooking !== null}
        venueId={activeVenue.id}
        booking={settleBooking}
        onClose={() => setSettleBooking(null)}
        onSettled={handleSettled}
      />

      {/* Recurring Series Modal */}
      <RecurringSeriesModal
        open={recurringModalOpen}
        venueId={activeVenue.id}
        venueRole={activeVenue.role}
        courts={courts}
        defaultDate={selectedDate}
        onClose={() => setRecurringModalOpen(false)}
        onSeriesChanged={(feedback) => {
          setAgendaReloadNonce((n) => n + 1);
          setToast({
            variant: feedback.variant ?? 'success',
            title: feedback.title,
            description: feedback.description,
          });
        }}
      />
    </div>
  );
}
