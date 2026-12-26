'use client';

import { ARGENTINA_TIMEZONE, type AdminAuditLogItemDto, type PaginationMeta } from '@canchi/shared';
import { AlertCircle, ClipboardList, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, Select, Skeleton, type BadgeVariant } from '@/components/ui';
import { adminApi } from '@/lib/admin-api';

const ENTITY_OPTIONS = [
  { value: '', label: 'Todas las entidades' },
  { value: 'Venue', label: 'Sedes (Venue)' },
  { value: 'Booking', label: 'Reservas (Booking)' },
];

const ACTION_OPTIONS = [
  { value: '', label: 'Todas las acciones' },
  { value: 'VENUE_STATUS_APPROVED', label: 'Sede aprobada' },
  { value: 'VENUE_STATUS_REJECTED', label: 'Sede rechazada' },
  { value: 'VENUE_STATUS_SUSPENDED', label: 'Sede suspendida' },
  { value: 'booking.status_changed', label: 'Estado de reserva' },
  { value: 'booking.balance_settled', label: 'Saldo cobrado en sede' },
];

const dateFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? '--' : dateFormatter.format(parsed);
}

function getActionBadgeVariant(action: string): BadgeVariant {
  if (action.includes('APPROVED') || action.includes('settled')) return 'success';
  if (action.includes('REJECTED') || action.includes('SUSPENDED')) return 'danger';
  return 'info';
}

function summarizeState(state: Record<string, unknown> | null): string {
  if (!state) return '—';
  if (typeof state.status === 'string') return state.status;
  if (typeof state.remainingAtClubCents === 'number') {
    return `saldo $${Math.round(state.remainingAtClubCents / 100).toLocaleString('es-AR')}`;
  }
  return Object.entries(state)
    .slice(0, 2)
    .map(([key, val]) => `${key}: ${String(val)}`)
    .join(', ');
}

export function AdminAuditLogView() {
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);

  const [entries, setEntries] = useState<AdminAuditLogItemDto[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const loadLogs = useCallback(
    async (signal: AbortSignal) => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const res = await adminApi.listAuditLogs(
          {
            entityType: entityType || undefined,
            action: action || undefined,
            page,
            limit: 20,
          },
          signal,
        );
        if (signal.aborted) return;
        setEntries(res.data);
        setMeta(res.meta);
      } catch (err) {
        if (signal.aborted) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'No pudimos cargar el registro de auditoría. Intentá nuevamente.',
        );
      } finally {
        if (!signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [action, entityType, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadLogs(controller.signal);
    return () => controller.abort();
  }, [loadLogs, reloadNonce]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Registro de Auditoría
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            Trazabilidad inmutable de moderaciones de sedes, cambios operativos y cobros en sede.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
          onClick={() => setReloadNonce((n) => n + 1)}
          className="min-h-12"
        >
          Actualizar
        </Button>
      </div>

      <Card className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5 lg:max-w-2xl">
        <Select
          label="Entidad"
          aria-label="Filtrar por entidad"
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          options={ENTITY_OPTIONS}
        />
        <Select
          label="Acción"
          aria-label="Filtrar por acción"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
          options={ACTION_OPTIONS}
        />
      </Card>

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
            onClick={() => setReloadNonce((n) => n + 1)}
            className="min-h-11"
          >
            Reintentar
          </Button>
        </div>
      )}

      {isLoading ? (
        <div role="status" aria-busy="true" className="space-y-3">
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
      ) : entries.length === 0 ? (
        <Card className="flex flex-col items-center justify-center p-10 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border-default bg-surface-muted text-text-secondary">
            <ClipboardList className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="font-display text-xl font-bold text-text-primary">
            Sin eventos registrados
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            No encontramos registros de auditoría para los filtros seleccionados.
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-border-default bg-surface-canvas text-xs font-semibold uppercase tracking-wider text-text-secondary">
                <tr>
                  <th className="px-4 py-3">Fecha (ART)</th>
                  <th className="px-4 py-3">Acción</th>
                  <th className="px-4 py-3">Sede / Entidad</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Transición</th>
                  <th className="px-4 py-3">Motivo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-surface-canvas/60">
                    <td className="px-4 py-3 whitespace-nowrap text-xs font-medium text-text-secondary tabular-nums">
                      {formatTimestamp(entry.createdAt)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge variant={getActionBadgeVariant(entry.action)}>{entry.action}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-text-primary">
                        {entry.venueName ?? entry.entityType}
                      </p>
                      <p className="font-mono text-xs text-text-secondary">
                        {entry.entityType} · {entry.entityId.slice(0, 8)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-text-primary">
                        {entry.actorFullName ?? entry.actorEmail ?? 'Sistema'}
                      </p>
                      {entry.actorEmail && entry.actorFullName && (
                        <p className="text-xs text-text-secondary">{entry.actorEmail}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-text-secondary tabular-nums">
                      {summarizeState(entry.previousState)} →{' '}
                      <strong className="text-text-primary">
                        {summarizeState(entry.newState)}
                      </strong>
                    </td>
                    <td className="px-4 py-3 text-xs text-text-secondary">{entry.reason ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border-default px-4 py-3">
              <Button
                type="button"
                variant="secondary"
                disabled={!meta.hasPrevPage}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-h-11"
              >
                Anterior
              </Button>
              <span className="text-xs font-semibold text-text-secondary tabular-nums">
                Página {meta.page} de {meta.totalPages} ({meta.total} eventos)
              </span>
              <Button
                type="button"
                variant="secondary"
                disabled={!meta.hasNextPage}
                onClick={() => setPage((p) => p + 1)}
                className="min-h-11"
              >
                Siguiente
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
