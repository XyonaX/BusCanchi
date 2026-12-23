import { BookingStatus } from '@canchi/shared';
import { Ban, CheckCircle2, Clock, RotateCcw, UserCheck, UserX, XCircle } from 'lucide-react';
import { Badge, type BadgeVariant } from '@/components/ui';

interface StatusConfig {
  label: string;
  variant: BadgeVariant;
  Icon: typeof CheckCircle2;
}

const STATUS_MAP: Record<BookingStatus, StatusConfig> = {
  [BookingStatus.CONFIRMED]: {
    label: 'Confirmada',
    variant: 'success',
    Icon: CheckCircle2,
  },
  [BookingStatus.PENDING_PAYMENT]: {
    label: 'Pendiente de pago',
    variant: 'warning',
    Icon: Clock,
  },
  [BookingStatus.CHECKED_IN]: {
    label: 'Check-in',
    variant: 'info',
    Icon: UserCheck,
  },
  [BookingStatus.COMPLETED]: {
    label: 'Completada',
    variant: 'success',
    Icon: CheckCircle2,
  },
  [BookingStatus.CANCELLED]: {
    label: 'Cancelada',
    variant: 'danger',
    Icon: XCircle,
  },
  [BookingStatus.EXPIRED]: {
    label: 'Expirada',
    variant: 'neutral',
    Icon: Ban,
  },
  [BookingStatus.NO_SHOW]: {
    label: 'No asistió',
    variant: 'danger',
    Icon: UserX,
  },
  [BookingStatus.REFUNDED]: {
    label: 'Reembolsada',
    variant: 'info',
    Icon: RotateCcw,
  },
};

export interface BookingStatusBadgeProps {
  status: BookingStatus;
}

export function BookingStatusBadge({ status }: BookingStatusBadgeProps) {
  const config = STATUS_MAP[status];
  const { Icon } = config;

  return (
    <Badge variant={config.variant}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{config.label}</span>
    </Badge>
  );
}
