import { formatArsFromCents } from '@canchi/shared';

export function formatSlotPrice(cents: number): string {
  return formatArsFromCents(cents);
}
