import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type BadgeVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  icon?: ReactNode;
}

const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  success: 'bg-status-success-bg border-status-success-border text-status-success-text',
  warning: 'bg-status-warning-bg border-status-warning-border text-status-warning-text',
  danger: 'bg-status-danger-bg border-status-danger-border text-status-danger-text',
  info: 'bg-status-info-bg border-status-info-border text-status-info-text',
  neutral: 'bg-status-neutral-bg border-status-neutral-border text-status-neutral-text',
};

export function Badge({ className, variant = 'neutral', icon, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold leading-4',
        BADGE_VARIANTS[variant],
        className,
      )}
      {...props}
    >
      {icon && (
        <span className="inline-flex shrink-0" aria-hidden="true">
          {icon}
        </span>
      )}
      <span>{children}</span>
    </span>
  );
}
