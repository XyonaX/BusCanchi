'use client';

import { AlertTriangle, Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatHoldCountdown, getRemainingHoldSeconds } from '@/lib/checkout';
import { cn } from '@/lib/cn';

export interface CheckoutCountdownProps {
  expiresAt: string;
  onExpire?: () => void;
}

export function CheckoutCountdown({ expiresAt, onExpire }: CheckoutCountdownProps) {
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    getRemainingHoldSeconds(expiresAt),
  );

  useEffect(() => {
    setRemainingSeconds(getRemainingHoldSeconds(expiresAt));

    const timer = window.setInterval(() => {
      const next = getRemainingHoldSeconds(expiresAt);
      setRemainingSeconds(next);
      if (next <= 0) {
        window.clearInterval(timer);
        onExpire?.();
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [expiresAt, onExpire]);

  const isExpired = remainingSeconds <= 0;
  const isUrgent = !isExpired && remainingSeconds <= 120;

  if (isExpired) {
    return (
      <div
        role="alert"
        className="flex items-start gap-3 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3.5 text-status-danger-text"
      >
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-sm font-bold">La reserva temporal venció</p>
          <p className="mt-0.5 text-xs sm:text-sm">
            El turno volvió a liberarse para otros jugadores. Elegí un horario nuevamente para
            confirmar.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex items-center justify-between gap-3 rounded-xl border px-4 py-3.5',
        isUrgent
          ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
          : 'border-brand-primary-border bg-brand-primary-soft text-brand-primary-text',
      )}
    >
      <div className="flex items-center gap-2.5">
        {isUrgent ? (
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
        ) : (
          <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
        )}
        <div>
          <p className="text-sm font-bold">
            {isUrgent ? 'Apurate, tu turno vence pronto' : 'Turno reservado temporalmente'}
          </p>
          <p className="text-xs opacity-90">Completá el pago antes de que expire el contador.</p>
        </div>
      </div>

      <span
        data-testid="hold-countdown"
        className="rounded-lg bg-surface-card/90 px-3 py-1.5 font-display text-lg font-bold tracking-tight text-text-primary tabular-nums shadow-xs"
      >
        {formatHoldCountdown(remainingSeconds)}
      </span>
    </div>
  );
}
