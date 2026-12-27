import webpush, { type PushSubscription as WebPushSubscription } from 'web-push';

export interface WebPushTransport {
  isConfigured(): boolean;
  getPublicKey(): string | null;
  send(subscription: WebPushSubscription, payloadJson: string): Promise<void>;
}

export function isPushSubscriptionGoneError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const statusCode = (err as { statusCode?: unknown }).statusCode;
  return statusCode === 410 || statusCode === 404;
}

export interface VapidWebPushTransportConfig {
  publicKey?: string;
  privateKey?: string;
  subject: string;
}

export class VapidWebPushTransport implements WebPushTransport {
  private readonly publicKey?: string;
  private readonly privateKey?: string;
  private readonly subject: string;

  constructor(config: VapidWebPushTransportConfig) {
    this.publicKey = config.publicKey;
    this.privateKey = config.privateKey;
    this.subject = config.subject;
  }

  isConfigured(): boolean {
    return Boolean(this.publicKey && this.privateKey);
  }

  getPublicKey(): string | null {
    return this.isConfigured() ? (this.publicKey ?? null) : null;
  }

  async send(subscription: WebPushSubscription, payloadJson: string): Promise<void> {
    if (!this.publicKey || !this.privateKey) {
      return;
    }

    await webpush.sendNotification(subscription, payloadJson, {
      vapidDetails: {
        subject: this.subject,
        publicKey: this.publicKey,
        privateKey: this.privateKey,
      },
      TTL: 3600,
    });
  }
}

export interface DeliveredPushRecord {
  endpoint: string;
  payload: string;
}

export class InMemoryWebPushTransport implements WebPushTransport {
  readonly delivered: DeliveredPushRecord[] = [];
  private readonly publicKey: string | null;
  private readonly configured: boolean;
  private readonly goneEndpoints = new Map<string, number>();

  constructor(publicKey: string | null = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFg') {
    this.publicKey = publicKey;
    this.configured = Boolean(publicKey);
  }

  isConfigured(): boolean {
    return this.configured;
  }

  getPublicKey(): string | null {
    return this.configured ? this.publicKey : null;
  }

  markEndpointGone(endpoint: string, statusCode = 410): void {
    this.goneEndpoints.set(endpoint, statusCode);
  }

  async send(subscription: WebPushSubscription, payloadJson: string): Promise<void> {
    if (!this.configured) {
      return;
    }
    const goneStatus = this.goneEndpoints.get(subscription.endpoint);
    if (goneStatus !== undefined) {
      const err = new Error(`Push subscription expired (${goneStatus})`) as Error & {
        statusCode: number;
      };
      err.statusCode = goneStatus;
      throw err;
    }

    this.delivered.push({
      endpoint: subscription.endpoint,
      payload: payloadJson,
    });
  }

  reset(): void {
    this.delivered.length = 0;
    this.goneEndpoints.clear();
  }
}
