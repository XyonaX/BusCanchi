const arsFormatter = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * Converts an amount in ARS pesos to integer cents.
 */
export function arsToCents(amountArs: number): number {
  if (!Number.isFinite(amountArs) || amountArs < 0) {
    throw new RangeError('amountArs must be a non-negative finite number');
  }
  return Math.round(amountArs * 100);
}

/**
 * Converts integer cents to ARS pesos.
 */
export function centsToArs(cents: number): number {
  if (!Number.isInteger(cents) || cents < 0) {
    throw new RangeError('cents must be a non-negative integer');
  }
  return cents / 100;
}

/**
 * Formats integer cents as an Argentine Peso string (e.g. "$ 15.000").
 */
export function formatArsFromCents(cents: number): string {
  return arsFormatter.format(centsToArs(cents));
}

/**
 * Calculates the deposit amount in integer cents from a total price and deposit percentage (0-100).
 */
export function calculateDepositCents(totalPriceCents: number, depositPercent: number): number {
  if (!Number.isInteger(totalPriceCents) || totalPriceCents < 0) {
    throw new RangeError('totalPriceCents must be a non-negative integer');
  }
  if (!Number.isFinite(depositPercent) || depositPercent < 0 || depositPercent > 100) {
    throw new RangeError('depositPercent must be between 0 and 100');
  }
  return Math.round((totalPriceCents * depositPercent) / 100);
}
