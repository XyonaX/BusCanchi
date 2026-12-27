'use client';

import {
  formatArsFromCents,
  OpenMatchStatus,
  SportType,
  type OpenMatchDto,
  type PaginationMeta,
  type SkillLevel,
} from '@canchi/shared';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  FilterX,
  LogOut,
  MapPin,
  RefreshCw,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { SPORT_LABELS } from '@/components/search/search-demo-data';
import {
  Badge,
  Button,
  Card,
  Input,
  Select,
  Skeleton,
  Toast,
  type ToastVariant,
} from '@/components/ui';
import { ApiError } from '@/lib/api-client';
import { useOptionalAuth } from '@/lib/auth-context';
import { cn } from '@/lib/cn';
import {
  formatOpenMatchDate,
  formatOpenMatchTimeRange,
  joinOpenMatch,
  leaveOpenMatch,
  listOpenMatches,
  OPEN_MATCH_STATUS_META,
  SKILL_LEVEL_LABELS,
  SKILL_LEVEL_OPTIONS,
} from '@/lib/open-matches-api';

interface ToastState {
  variant: ToastVariant;
  title: string;
  description?: string;
}

const SPORT_OPTIONS = [
  { value: '', label: 'Todos los deportes' },
  ...Object.values(SportType).map((sport) => ({
    value: sport,
    label: SPORT_LABELS[sport],
  })),
];

const LEVEL_OPTIONS = [
  { value: '', label: 'Todos los niveles' },
  ...SKILL_LEVEL_OPTIONS.map((opt) => ({
    value: opt.value,
    label: opt.label,
  })),
];

const PAGE_SIZE = 12;

export function OpenMatchesView() {
  const router = useRouter();
  const auth = useOptionalAuth();
  const isAuthenticated = Boolean(auth?.isAuthenticated && auth.user);
  const currentUserId = auth?.user?.id ?? null;

  const [sportFilter, setSportFilter] = useState<string>('');
  const [skillLevelFilter, setSkillLevelFilter] = useState<string>('');
  const [cityInput, setCityInput] = useState<string>('');
  const [debouncedCity, setDebouncedCity] = useState<string>('');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [onlyAvailable, setOnlyAvailable] = useState<boolean>(true);
  const [page, setPage] = useState<number>(1);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const [matches, setMatches] = useState<OpenMatchDto[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedCity(cityInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [cityInput]);

  const loadMatches = useCallback(
    async (signal: AbortSignal) => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const result = await listOpenMatches(
          {
            ...(sportFilter ? { sport: sportFilter as SportType } : {}),
            ...(skillLevelFilter ? { skillLevel: skillLevelFilter as SkillLevel } : {}),
            ...(debouncedCity.length >= 2 ? { city: debouncedCity } : {}),
            ...(dateFilter ? { date: dateFilter } : {}),
            onlyAvailable,
            page,
            limit: PAGE_SIZE,
          },
          signal,
        );
        if (signal.aborted) return;
        setMatches(result.data);
        setMeta(result.meta);
      } catch (err) {
        if (signal.aborted) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'No pudimos cargar los partidos abiertos. Intentá nuevamente.',
        );
      } finally {
        if (!signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [sportFilter, skillLevelFilter, debouncedCity, dateFilter, onlyAvailable, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadMatches(controller.signal);
    return () => controller.abort();
  }, [loadMatches, reloadNonce]);

  const hasActiveFilters = useMemo(
    () =>
      Boolean(sportFilter || skillLevelFilter || cityInput.trim() || dateFilter || !onlyAvailable),
    [sportFilter, skillLevelFilter, cityInput, dateFilter, onlyAvailable],
  );

  function handleClearFilters() {
    setSportFilter('');
    setSkillLevelFilter('');
    setCityInput('');
    setDebouncedCity('');
    setDateFilter('');
    setOnlyAvailable(true);
    setPage(1);
  }

  async function handleJoin(match: OpenMatchDto) {
    if (!isAuthenticated) {
      router.push('/login?returnUrl=%2Fpartidos-abiertos');
      return;
    }

    setActiveMatchId(match.id);
    setToast(null);
    try {
      const result = await joinOpenMatch(match.id, { payShareNow: true });
      setMatches((prev) => prev.map((item) => (item.id === match.id ? result.match : item)));
      setToast({
        variant: 'success',
        title: 'Te sumaste al partido',
        description: `${result.match.venueName} · Parte proporcional estimada: ${formatArsFromCents(result.proportionalShareCents)}.`,
      });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'match_full') {
        setToast({
          variant: 'warning',
          title: 'Cupo completo',
          description: 'Este partido ya completó todos sus cupos disponibles.',
        });
        setReloadNonce((n) => n + 1);
      } else if (err instanceof ApiError && err.code === 'already_joined') {
        setToast({
          variant: 'info',
          title: 'Ya formás parte del partido',
          description: 'Actualizamos la lista para reflejar tu estado.',
        });
        setReloadNonce((n) => n + 1);
      } else {
        setToast({
          variant: 'danger',
          title: 'No pudimos sumarte',
          description:
            err instanceof Error
              ? err.message
              : 'Ocurrió un error al intentar unirte. Intentá nuevamente.',
        });
      }
    } finally {
      setActiveMatchId(null);
    }
  }

  async function handleLeave(match: OpenMatchDto, isHost: boolean) {
    setActiveMatchId(match.id);
    setToast(null);
    try {
      await leaveOpenMatch(match.id);
      setToast({
        variant: 'info',
        title: isHost ? 'Convocatoria cancelada' : 'Saliste del partido',
        description: isHost
          ? 'El partido dejó de estar abierto a nuevos jugadores.'
          : `Liberaste tu lugar en ${match.venueName}.`,
      });
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setToast({
        variant: 'danger',
        title: 'No pudimos procesar tu baja',
        description:
          err instanceof Error
            ? err.message
            : 'Ocurrió un error al salir del partido. Intentá nuevamente.',
      });
    } finally {
      setActiveMatchId(null);
    }
  }

  return (
    <div className="flex flex-col">
      {/* Editorial Sports Banner */}
      <section className="bg-[#071A14] text-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-10 sm:px-6 sm:py-14 lg:flex-row lg:items-end lg:justify-between lg:px-8">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#BEF264]/40 bg-[#BEF264]/10 px-3 py-1 text-xs font-semibold text-[#BEF264]">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sumate a jugar</span>
            </span>
            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Partidos abiertos
            </h1>
            <p className="text-sm leading-relaxed text-slate-200 sm:text-base">
              Encontrá partidos de pádel y fútbol con cupos libres cerca tuyo. Reservás tu lugar al
              instante y dividís el valor de la cancha en partes iguales.
            </p>
          </div>

          <Link
            href="/mis-reservas"
            className="inline-flex min-h-12 w-fit items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BEF264]"
          >
            <span>¿Ya tenés reserva? Abrí tu partido</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Filters */}
        <Card className="flex flex-col gap-4 p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              label="Deporte"
              value={sportFilter}
              onChange={(e) => {
                setSportFilter(e.target.value);
                setPage(1);
              }}
              options={SPORT_OPTIONS}
              className="min-h-12"
            />
            <Select
              label="Nivel"
              value={skillLevelFilter}
              onChange={(e) => {
                setSkillLevelFilter(e.target.value);
                setPage(1);
              }}
              options={LEVEL_OPTIONS}
              className="min-h-12"
            />
            <Input
              label="Ciudad"
              placeholder="Ej: Buenos Aires, Córdoba"
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
              className="min-h-12"
            />
            <Input
              label="Fecha"
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              className="min-h-12 tabular-nums"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              aria-pressed={onlyAvailable}
              onClick={() => {
                setOnlyAvailable((prev) => !prev);
                setPage(1);
              }}
              className={cn(
                'inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                onlyAvailable
                  ? 'border-brand-primary bg-brand-primary text-white'
                  : 'border-border-default bg-surface-card text-text-secondary hover:border-border-strong hover:text-text-primary',
              )}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>Solo con cupos disponibles</span>
            </button>

            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                leftIcon={<FilterX className="h-4 w-4" aria-hidden="true" />}
                onClick={handleClearFilters}
                className="min-h-12"
              >
                Limpiar filtros
              </Button>
            )}
          </div>
        </Card>

        {toast && (
          <Toast
            variant={toast.variant}
            title={toast.title}
            description={toast.description}
            onDismiss={() => setToast(null)}
          />
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-sm text-status-danger-text"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
            <Button
              type="button"
              variant="secondary"
              leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setReloadNonce((n) => n + 1)}
              className="min-h-12"
            >
              Reintentar
            </Button>
          </div>
        )}

        {isLoading ? (
          <div
            role="status"
            aria-busy="true"
            className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
          >
            <Skeleton className="h-80 w-full rounded-2xl" />
            <Skeleton className="h-80 w-full rounded-2xl" />
            <Skeleton className="h-80 w-full rounded-2xl" />
          </div>
        ) : matches.length === 0 ? (
          <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border-default bg-surface-muted text-text-secondary">
              <Users className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="font-display text-xl font-bold text-text-primary">
              No encontramos partidos abiertos con esos filtros
            </h2>
            <p className="mt-2 max-w-md text-sm text-text-secondary">
              Probá ampliando la búsqueda o reservá una cancha para abrir tu propio partido y sumar
              jugadores.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleClearFilters}
                  className="min-h-12"
                >
                  Ver todos los partidos
                </Button>
              )}
              <Link href="/buscar">
                <Button type="button" variant="primary" className="min-h-12">
                  Explorar complejos
                </Button>
              </Link>
            </div>
          </Card>
        ) : (
          <>
            <div className="flex items-center justify-between text-sm text-text-secondary">
              <p className="tabular-nums">
                {meta?.total ?? matches.length}{' '}
                {(meta?.total ?? matches.length) === 1
                  ? 'partido encontrado'
                  : 'partidos encontrados'}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {matches.map((match) => {
                const statusMeta = OPEN_MATCH_STATUS_META[match.status];
                const myParticipation = currentUserId
                  ? match.participants.find((p) => p.userId === currentUserId)
                  : undefined;
                const occupancyPct =
                  match.maxPlayers > 0
                    ? Math.min(
                        100,
                        Math.round((match.currentPlayersCount / match.maxPlayers) * 100),
                      )
                    : 0;
                const isBusy = activeMatchId === match.id;
                const canJoin =
                  !myParticipation &&
                  match.status === OpenMatchStatus.OPEN &&
                  match.spotsRemaining > 0;
                const spotsLabel =
                  match.spotsRemaining === 1
                    ? 'Falta 1 cupo'
                    : `Faltan ${match.spotsRemaining} cupos`;

                return (
                  <article
                    key={match.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-border-default bg-surface-card p-5 transition-all duration-150 hover:border-border-strong hover:shadow-[var(--shadow-card-hover)]"
                  >
                    <div className="flex flex-col gap-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="info">{SPORT_LABELS[match.sport]}</Badge>
                        <Badge variant="neutral">{SKILL_LEVEL_LABELS[match.skillLevel]}</Badge>
                        {match.status === OpenMatchStatus.OPEN && match.spotsRemaining > 0 ? (
                          <Badge variant="success" className="tabular-nums">
                            {spotsLabel}
                          </Badge>
                        ) : (
                          <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                        )}
                      </div>

                      <div className="space-y-1">
                        <h2 className="font-display text-lg font-bold leading-snug text-text-primary">
                          {match.title ?? `Partido abierto de ${SPORT_LABELS[match.sport]}`}
                        </h2>
                        <Link
                          href={`/canchas/${match.venueSlug}`}
                          className="inline-block text-sm font-semibold text-brand-primary-text hover:underline"
                        >
                          {match.venueName}
                        </Link>
                        <p className="text-xs text-text-secondary">{match.courtName}</p>
                      </div>

                      <div className="space-y-1.5 text-sm text-text-secondary">
                        <p className="flex items-center gap-2">
                          <Calendar
                            className="h-4 w-4 shrink-0 text-brand-primary-text"
                            aria-hidden="true"
                          />
                          <span className="tabular-nums font-medium text-text-primary">
                            {formatOpenMatchDate(match.startsAt)}
                          </span>
                        </p>
                        <p className="flex items-center gap-2">
                          <Clock
                            className="h-4 w-4 shrink-0 text-brand-primary-text"
                            aria-hidden="true"
                          />
                          <span className="tabular-nums">
                            {formatOpenMatchTimeRange(match.startsAt, match.endsAt)}
                          </span>
                        </p>
                        <p className="flex items-center gap-2">
                          <MapPin
                            className="h-4 w-4 shrink-0 text-brand-primary-text"
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {match.venueAddress}, {match.venueCity}
                          </span>
                        </p>
                      </div>

                      {/* Occupancy progress bar */}
                      <div className="space-y-1.5 rounded-xl border border-border-default bg-surface-canvas p-3">
                        <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                          <span className="text-text-primary">
                            {match.currentPlayersCount}/{match.maxPlayers} jugadores
                          </span>
                          <span className="text-text-secondary">{occupancyPct}%</span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label={`Cupos ocupados en ${match.venueName}`}
                          aria-valuemin={0}
                          aria-valuemax={match.maxPlayers}
                          aria-valuenow={match.currentPlayersCount}
                          className="h-2 w-full overflow-hidden rounded-full bg-border-default"
                        >
                          <div
                            className="h-full rounded-full bg-brand-primary transition-all duration-200"
                            style={{ width: `${occupancyPct}%` }}
                          />
                        </div>

                        {match.participants.length > 0 && (
                          <ul
                            className="flex flex-wrap gap-1.5 pt-1"
                            aria-label="Jugadores anotados"
                          >
                            {match.participants.map((participant) => (
                              <li key={participant.id}>
                                <span className="inline-flex items-center gap-1 rounded-full border border-border-default bg-surface-card px-2.5 py-0.5 text-[11px] font-medium text-text-primary">
                                  <span>{participant.displayName}</span>
                                  {participant.isHost && (
                                    <span className="font-bold text-brand-primary-text">
                                      · Anfitrión
                                    </span>
                                  )}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {match.notes && (
                        <p className="line-clamp-2 text-xs text-text-secondary">{match.notes}</p>
                      )}
                    </div>

                    <div className="flex flex-col gap-3 border-t border-border-default pt-4">
                      <div className="flex items-end justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-medium text-text-secondary">
                            Estimado por jugador
                          </p>
                          <p className="font-display text-xl font-bold text-text-primary tabular-nums">
                            {formatArsFromCents(match.pricePerPlayerCents)}
                          </p>
                        </div>
                        <p className="text-right text-[11px] text-text-muted tabular-nums">
                          Total cancha
                          <br />
                          {formatArsFromCents(match.totalBookingPriceCents)}
                        </p>
                      </div>

                      {myParticipation ? (
                        <div className="flex flex-col gap-2">
                          <Badge variant="success" className="w-fit">
                            {myParticipation.isHost ? 'Sos el anfitrión' : 'Estás anotado'}
                          </Badge>
                          <Button
                            type="button"
                            variant="secondary"
                            fullWidth
                            isLoading={isBusy}
                            leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => void handleLeave(match, myParticipation.isHost)}
                            className="min-h-12 text-status-danger-text hover:border-status-danger-border hover:bg-status-danger-bg"
                          >
                            {myParticipation.isHost ? 'Cancelar convocatoria' : 'Salir del partido'}
                          </Button>
                        </div>
                      ) : canJoin ? (
                        <Button
                          type="button"
                          variant="primary"
                          fullWidth
                          isLoading={isBusy}
                          leftIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
                          onClick={() => void handleJoin(match)}
                          className="min-h-12"
                        >
                          Sumarme al partido
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="secondary"
                          fullWidth
                          disabled
                          className="min-h-12"
                        >
                          {match.status === OpenMatchStatus.CANCELLED
                            ? 'Partido cancelado'
                            : 'Cupo completo'}
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {meta && meta.totalPages > 1 && (
              <nav
                aria-label="Paginación de partidos abiertos"
                className="flex flex-wrap items-center justify-center gap-3 pt-2"
              >
                <Button
                  type="button"
                  variant="secondary"
                  disabled={page <= 1}
                  leftIcon={<ChevronLeft className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-12"
                >
                  Anterior
                </Button>
                <span className="text-sm font-semibold text-text-secondary tabular-nums">
                  Página {page} de {meta.totalPages}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={page >= meta.totalPages}
                  rightIcon={<ChevronRight className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                  className="min-h-12"
                >
                  Siguiente
                </Button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}
