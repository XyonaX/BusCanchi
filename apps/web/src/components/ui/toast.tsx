'use client';

import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type ToastVariant = 'success' | 'info' | 'warning' | 'danger';

export interface ToastProps {
  variant?: ToastVariant;
  title: string;
  description?: string;
  onDismiss?: () => void;
  className?: string;
}

const TOAST_STYLES: Record<
  ToastVariant,
  { container: string; icon: ReactNode; role: 'status' | 'alert' }
> = {
  success: {
    container: 'bg-status-success-bg border-status-success-border text-status-success-text',
    icon: <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />,
    role: 'status',
  },
  info: {
    container: 'bg-status-info-bg border-status-info-border text-status-info-text',
    icon: <Info className="h-5 w-5 shrink-0" aria-hidden="true" />,
    role: 'status',
  },
  warning: {
    container: 'bg-status-warning-bg border-status-warning-border text-status-warning-text',
    icon: <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />,
    role: 'status',
  },
  danger: {
    container: 'bg-status-danger-bg border-status-danger-border text-status-danger-text',
    icon: <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />,
    role: 'alert',
  },
};

export function Toast({ variant = 'info', title, description, onDismiss, className }: ToastProps) {
  const style = TOAST_STYLES[variant];

  return (
    <div
      role={style.role}
      aria-live={style.role === 'alert' ? 'assertive' : 'polite'}
      className={cn(
        'flex items-start gap-3 rounded-lg border p-3.5 shadow-[var(--shadow-card-hover)]',
        style.container,
        className,
      )}
    >
      <div className="mt-0.5">{style.icon}</div>
      <div className="flex flex-1 flex-col gap-0.5">
        <p className="text-sm font-semibold">{title}</p>
        {description && <p className="text-sm opacity-90">{description}</p>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Cerrar notificación"
          className={cn(
            'inline-flex min-h-11 min-w-11 shrink-0 -mr-1.5 -my-1.5 items-center justify-center rounded-md',
            'hover:bg-black/5 cursor-pointer transition-colors duration-150',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
          )}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
