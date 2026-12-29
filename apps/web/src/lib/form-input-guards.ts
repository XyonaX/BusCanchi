import { isGmailTypoDomain, isValidPhoneNumberFormat, isValidStrictEmail } from '@canchi/shared';
import { isValidPhoneNumber, parsePhoneNumber } from 'react-phone-number-input';

/**
 * Strips digits and disallowed symbols from person-name inputs so numbers cannot be typed or pasted.
 */
export function sanitizePersonNameInput(raw: string): string {
  return raw.replace(/[^\p{L}\s'\u2019.-]/gu, '');
}

/**
 * Strips whitespace from email inputs as users type or paste.
 */
export function sanitizeEmailInput(raw: string): string {
  return raw.replace(/\s+/g, '');
}

/**
 * Returns a specific Spanish validation error for invalid emails (including common Gmail typos
 * and Gmail local-part character rules), or `null` when valid.
 */
export function getEmailValidationError(raw: string): string | null {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return 'Ingresá un email válido (ej: nombre@gmail.com).';
  }
  if (isGmailTypoDomain(normalized)) {
    return 'Revisá el dominio del correo: ¿quisiste escribir @gmail.com?';
  }
  const atIndex = normalized.lastIndexOf('@');
  if (atIndex !== -1) {
    const local = normalized.slice(0, atIndex);
    const domain = normalized.slice(atIndex + 1);
    if (
      (domain === 'gmail.com' || domain === 'googlemail.com') &&
      (/[^a-z0-9.+_-]/.test(local) ||
        local.includes('_') ||
        local.includes('-') ||
        local.includes('..') ||
        local.startsWith('.') ||
        local.endsWith('.'))
    ) {
      return 'En Gmail solo se permiten letras, números y puntos (sin guiones ni puntos seguidos).';
    }
  }
  if (!isValidStrictEmail(normalized)) {
    return 'Ingresá un email válido (ej: nombre@gmail.com).';
  }
  return null;
}

/**
 * Normalizes stored phone numbers (including local AR numbers without `+54`) into E.164
 * so `react-phone-number-input` can render the matching country flag and formatting.
 */
export function normalizePhoneToE164(raw: string | null | undefined): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return '';

  const parsed = parsePhoneNumber(trimmed, 'AR');
  if (parsed?.number) {
    return parsed.number;
  }

  return trimmed.startsWith('+') ? trimmed : '';
}

/**
 * Validates an optional phone field in E.164 / formatted string.
 * Returns `null` when empty or valid; otherwise returns a Spanish error message.
 */
export function validateOptionalPhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/[a-zA-Z]/.test(trimmed)) {
    return 'Ingresá solo números en el teléfono (sin letras).';
  }
  if (!isValidPhoneNumberFormat(trimmed) || !isValidPhoneNumber(trimmed)) {
    return 'Ingresá un número de teléfono válido para el país seleccionado.';
  }
  return null;
}
