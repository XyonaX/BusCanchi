import type { Logger } from 'pino';
import { decryptMpToken, encryptMpToken } from './mp-token-crypto';
import type { MercadoPagoOAuthClient } from './mp-oauth';
import type { SellerTokenResolver } from './payment-gateway';
import type { OrganizationMpOAuthRecord, PaymentsRepository } from './payments.repository';

const REFRESH_BUFFER_MS = 24 * 60 * 60 * 1000;

export interface RepositorySellerTokenResolverOptions {
  repo: PaymentsRepository;
  oauthClient: MercadoPagoOAuthClient;
  encryptionKey?: string;
  nowFn?: () => Date;
  logger?: Logger;
}

export class RepositorySellerTokenResolver implements SellerTokenResolver {
  private readonly repo: PaymentsRepository;
  private readonly oauthClient: MercadoPagoOAuthClient;
  private readonly encryptionKey?: string;
  private readonly nowFn: () => Date;
  private readonly logger?: Logger;

  constructor(options: RepositorySellerTokenResolverOptions) {
    this.repo = options.repo;
    this.oauthClient = options.oauthClient;
    this.encryptionKey = options.encryptionKey;
    this.nowFn = options.nowFn ?? (() => new Date());
    this.logger = options.logger;
  }

  async resolveSellerAccessToken(organizationId: string): Promise<string | undefined> {
    if (!this.encryptionKey) {
      return undefined;
    }
    const record = await this.repo.findOrganizationMpOAuth(organizationId);
    if (!record) {
      return undefined;
    }
    return this.resolveFromRecord(record);
  }

  async resolveSellerAccessTokenByMpUserId(mpUserId: string): Promise<string | undefined> {
    if (!this.encryptionKey || !mpUserId.trim()) {
      return undefined;
    }
    const record = await this.repo.findOrganizationMpOAuthByMpUserId(mpUserId.trim());
    if (!record) {
      return undefined;
    }
    return this.resolveFromRecord(record);
  }

  private async resolveFromRecord(record: OrganizationMpOAuthRecord): Promise<string | undefined> {
    if (!this.encryptionKey || !record.mpAccessTokenEnc) {
      return undefined;
    }

    const nowMs = this.nowFn().getTime();
    const expiresAtMs = record.mpTokenExpiresAt ? record.mpTokenExpiresAt.getTime() : null;
    const isExpired = expiresAtMs !== null && expiresAtMs <= nowMs;
    const shouldProactivelyRefresh =
      expiresAtMs !== null && expiresAtMs <= nowMs + REFRESH_BUFFER_MS;

    if (
      shouldProactivelyRefresh &&
      record.mpRefreshTokenEnc &&
      record.mpUserId &&
      this.oauthClient.isConfigured()
    ) {
      try {
        const plainRefreshToken = decryptMpToken(record.mpRefreshTokenEnc, this.encryptionKey);
        const refreshed = await this.oauthClient.refreshAccessToken({
          refreshToken: plainRefreshToken,
        });
        const nextAccessEnc = encryptMpToken(refreshed.accessToken, this.encryptionKey);
        const nextRefreshEnc = refreshed.refreshToken
          ? encryptMpToken(refreshed.refreshToken, this.encryptionKey)
          : record.mpRefreshTokenEnc;
        const nextExpiresAt = new Date(nowMs + refreshed.expiresInSeconds * 1000);

        await this.repo.saveOrganizationMpOAuth({
          organizationId: record.organizationId,
          mpUserId: refreshed.mpUserId || record.mpUserId,
          mpPublicKey: refreshed.publicKey ?? record.mpPublicKey,
          mpAccessTokenEnc: nextAccessEnc,
          mpRefreshTokenEnc: nextRefreshEnc,
          mpTokenExpiresAt: nextExpiresAt,
          mpLiveMode: refreshed.liveMode ?? record.mpLiveMode,
          recordAudit: false,
        });

        return refreshed.accessToken;
      } catch {
        this.logger?.warn(
          { organizationId: record.organizationId },
          'Failed to refresh Mercado Pago seller OAuth token',
        );
        if (isExpired) {
          return undefined;
        }
      }
    } else if (isExpired) {
      return undefined;
    }

    try {
      return decryptMpToken(record.mpAccessTokenEnc, this.encryptionKey);
    } catch {
      this.logger?.error(
        { organizationId: record.organizationId },
        'Failed to decrypt stored Mercado Pago seller OAuth token',
      );
      return undefined;
    }
  }
}
