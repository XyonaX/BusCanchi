import { createHmac, timingSafeEqual } from 'node:crypto';

export interface VerifyMercadoPagoSignatureInput {
  signatureHeader: string | undefined;
  requestIdHeader: string | undefined;
  dataId: string | undefined;
  webhookSecret: string;
}

export interface VerifyMercadoPagoSignatureResult {
  valid: boolean;
  reason?: string;
}

/**
 * Parses Mercado Pago `x-signature` header formatted as `ts=1704908010,v1=abc123...`.
 */
export function parseMercadoPagoSignatureHeader(header: string): {
  ts?: string;
  v1?: string;
} {
  const result: { ts?: string; v1?: string } = {};
  for (const part of header.split(',')) {
    const [rawKey, ...rest] = part.split('=');
    const key = rawKey?.trim();
    const value = rest.join('=').trim();
    if (key === 'ts' && value) result.ts = value;
    if (key === 'v1' && value) result.v1 = value;
  }
  return result;
}

/**
 * Verifies a Mercado Pago webhook signature per the official manifest specification:
 * `id:[data.id_url];request-id:[x-request-id_header];ts:[ts_header];`
 *
 * Uses constant-time comparison (`timingSafeEqual`) to prevent timing attacks.
 */
export function verifyMercadoPagoWebhookSignature(
  input: VerifyMercadoPagoSignatureInput,
): VerifyMercadoPagoSignatureResult {
  if (!input.signatureHeader) {
    return { valid: false, reason: 'missing_signature_header' };
  }

  const { ts, v1 } = parseMercadoPagoSignatureHeader(input.signatureHeader);
  if (!ts || !v1) {
    return { valid: false, reason: 'malformed_signature_header' };
  }

  const manifestParts: string[] = [];
  if (input.dataId) {
    manifestParts.push(`id:${input.dataId.toLowerCase()};`);
  }
  if (input.requestIdHeader) {
    manifestParts.push(`request-id:${input.requestIdHeader};`);
  }
  manifestParts.push(`ts:${ts};`);
  const manifest = manifestParts.join('');

  const expectedHex = createHmac('sha256', input.webhookSecret).update(manifest).digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  let providedBuf: Buffer;
  try {
    providedBuf = Buffer.from(v1, 'hex');
  } catch {
    return { valid: false, reason: 'invalid_signature_encoding' };
  }

  if (expectedBuf.length === 0 || expectedBuf.length !== providedBuf.length) {
    return { valid: false, reason: 'signature_mismatch' };
  }

  const matches = timingSafeEqual(expectedBuf, providedBuf);
  return matches ? { valid: true } : { valid: false, reason: 'signature_mismatch' };
}
