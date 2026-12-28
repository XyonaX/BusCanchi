import { notificationsApi } from './notifications-api';
import { registerServiceWorker } from './pwa';

export type WebPushOptInContext = 'post_booking' | 'b2b_agenda';

export type WebPushSubscribeResult =
  | { status: 'subscribed'; endpoint: string }
  | { status: 'unsupported' }
  | { status: 'vapid_disabled' }
  | { status: 'permission_denied' }
  | { status: 'permission_dismissed' };

const DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

function getDismissStorageKey(context: WebPushOptInContext): string {
  return `canchi_web_push_optin_dismissed_${context}`;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const normalized = base64String.trim();
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  const base64 = (normalized + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);

  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }

  return outputArray;
}

function arrayBufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function isWebPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'serviceWorker' in window.navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    typeof window.Notification?.requestPermission === 'function'
  );
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isWebPushSupported()) return 'unsupported';
  return window.Notification.permission;
}

export function isPushOptInDismissed(
  context: WebPushOptInContext,
  nowMs: number = Date.now(),
): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(getDismissStorageKey(context));
    if (!raw) return false;
    const dismissedAt = Number(raw);
    if (!Number.isFinite(dismissedAt) || dismissedAt <= 0) return false;
    return nowMs - dismissedAt < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export function dismissPushOptIn(context: WebPushOptInContext, nowMs: number = Date.now()): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getDismissStorageKey(context), String(nowMs));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export async function getActiveBrowserPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  try {
    const registration =
      (await window.navigator.serviceWorker.getRegistration('/')) ??
      (await window.navigator.serviceWorker.getRegistration());
    if (!registration?.pushManager) return null;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export function extractSubscriptionKeys(subscription: PushSubscription): {
  p256dh: string;
  auth: string;
} {
  const json = typeof subscription.toJSON === 'function' ? subscription.toJSON() : undefined;
  let p256dh = json?.keys?.p256dh;
  let auth = json?.keys?.auth;

  if (!p256dh && typeof subscription.getKey === 'function') {
    const rawKey = subscription.getKey('p256dh');
    if (rawKey) {
      p256dh = arrayBufferToBase64Url(rawKey);
    }
  }

  if (!auth && typeof subscription.getKey === 'function') {
    const rawAuth = subscription.getKey('auth');
    if (rawAuth) {
      auth = arrayBufferToBase64Url(rawAuth);
    }
  }

  if (!p256dh || !auth) {
    throw new Error('No pudimos leer las claves de cifrado de la suscripción push.');
  }

  return { p256dh, auth };
}

export async function subscribeBrowserToWebPush(): Promise<WebPushSubscribeResult> {
  if (!isWebPushSupported()) {
    return { status: 'unsupported' };
  }

  const vapid = await notificationsApi.getVapidPublicKey();
  if (!vapid.enabled || !vapid.publicKey) {
    return { status: 'vapid_disabled' };
  }

  let permission = window.Notification.permission;
  if (permission === 'denied') {
    return { status: 'permission_denied' };
  }

  if (permission === 'default') {
    permission = await window.Notification.requestPermission();
    if (permission === 'denied') {
      return { status: 'permission_denied' };
    }
    if (permission !== 'granted') {
      return { status: 'permission_dismissed' };
    }
  }

  const registration =
    (await window.navigator.serviceWorker.getRegistration('/')) ??
    (await registerServiceWorker()) ??
    (await window.navigator.serviceWorker.ready);

  if (!registration?.pushManager) {
    return { status: 'unsupported' };
  }

  const existingSubscription = await registration.pushManager.getSubscription();
  const subscription =
    existingSubscription ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapid.publicKey),
    }));

  const keys = extractSubscriptionKeys(subscription);
  const userAgent = window.navigator.userAgent?.trim() || undefined;

  await notificationsApi.registerPushSubscription({
    endpoint: subscription.endpoint,
    keys,
    userAgent,
  });

  return { status: 'subscribed', endpoint: subscription.endpoint };
}

export async function unsubscribeBrowserFromWebPush(): Promise<{
  unsubscribed: boolean;
  endpoint: string | null;
}> {
  if (!isWebPushSupported()) {
    return { unsubscribed: false, endpoint: null };
  }

  const subscription = await getActiveBrowserPushSubscription();
  if (!subscription) {
    return { unsubscribed: false, endpoint: null };
  }

  const endpoint = subscription.endpoint;
  await notificationsApi.removePushSubscription({ endpoint });
  await subscription.unsubscribe();

  return { unsubscribed: true, endpoint };
}
