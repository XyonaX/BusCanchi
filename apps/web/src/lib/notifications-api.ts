import type {
  DeletePushSubscriptionInput,
  PushSubscriptionDto,
  RegisterPushSubscriptionInput,
  VapidPublicKeyDto,
} from '@canchi/shared';
import { apiClient } from './api-client';

export const notificationsApi = {
  getVapidPublicKey(signal?: AbortSignal): Promise<VapidPublicKeyDto> {
    return apiClient.get<VapidPublicKeyDto>('/notifications/vapid-public-key', { signal });
  },

  registerPushSubscription(input: RegisterPushSubscriptionInput): Promise<PushSubscriptionDto> {
    return apiClient.post<PushSubscriptionDto>('/notifications/push-subscriptions', input);
  },

  removePushSubscription(input: DeletePushSubscriptionInput): Promise<{ deleted: boolean }> {
    return apiClient.delete<{ deleted: boolean }>('/notifications/push-subscriptions', {
      body: input,
    });
  },
};
