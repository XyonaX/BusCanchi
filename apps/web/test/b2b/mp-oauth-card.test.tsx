// @vitest-environment jsdom

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MercadoPagoOAuthCard } from '@/components/b2b/mp-oauth-card';
import { b2bApi } from '@/lib/b2b-api';

describe('MercadoPagoOAuthCard (BE-027 / Marketplace Split B2B)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/gestion/sedes');
  });

  it('shows sandbox badge, initiates OAuth flow, and blocks unsafe non-MercadoPago URLs', async () => {
    const user = userEvent.setup();
    vi.spyOn(b2bApi, 'getOrganizationMpOAuthStatus').mockResolvedValueOnce({
      organizationId: 'org-1',
      oauthConfigured: true,
      sandboxMode: true,
      connected: false,
      mpUserId: null,
      liveMode: null,
      connectedAt: null,
      tokenExpiresAt: null,
      marketplaceFeePercent: 5,
    });
    vi.spyOn(b2bApi, 'createOrganizationMpOAuthUrl').mockResolvedValueOnce({
      authorizationUrl: 'https://evil-phishing.example.com/oauth',
      expiresAt: '2026-12-28T21:00:00.000Z',
    });

    render(<MercadoPagoOAuthCard organizationId="org-1" organizationName="El Galpón Deportes" />);

    expect(await screen.findByText('Sin vincular')).toBeTruthy();
    expect(screen.getByText('Modo Sandbox')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /vincular mercado pago/i }));

    await waitFor(() => {
      expect(b2bApi.createOrganizationMpOAuthUrl).toHaveBeenCalledWith('org-1', '/gestion/sedes');
    });
    expect((await screen.findByRole('alert')).textContent).toContain(
      'No pudimos validar la URL oficial de autorización',
    );
  });

  it('renders connected seller account details, displays OAuth return banner, and allows disconnecting', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/gestion/sedes?mp_oauth=connected');

    vi.spyOn(b2bApi, 'getOrganizationMpOAuthStatus').mockResolvedValueOnce({
      organizationId: 'org-1',
      oauthConfigured: true,
      sandboxMode: true,
      connected: true,
      mpUserId: '241983636',
      liveMode: false,
      connectedAt: '2026-12-28T19:00:00.000Z',
      tokenExpiresAt: '2027-06-26T19:00:00.000Z',
      marketplaceFeePercent: 5,
    });
    const disconnectSpy = vi.spyOn(b2bApi, 'disconnectOrganizationMpOAuth').mockResolvedValueOnce({
      organizationId: 'org-1',
      disconnected: true,
    });

    render(<MercadoPagoOAuthCard organizationId="org-1" organizationName="El Galpón Deportes" />);

    expect(await screen.findByText('Cuenta vinculada')).toBeTruthy();
    expect(screen.getByText('#241983636')).toBeTruthy();
    expect(screen.getByText('Vinculaste tu cuenta de Mercado Pago correctamente.')).toBeTruthy();
    expect(window.location.search).toBe('');

    await user.click(screen.getByRole('button', { name: /desvincular cuenta/i }));

    await waitFor(() => {
      expect(disconnectSpy).toHaveBeenCalledWith('org-1');
    });
    expect(await screen.findByText('Sin vincular')).toBeTruthy();
  });
});
