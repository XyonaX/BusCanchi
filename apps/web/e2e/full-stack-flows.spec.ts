import { createHmac, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const E2E_PASSWORD = process.env.E2E_USER_PASSWORD ?? 'CanchiE2E!2026';
const WEBHOOK_SECRET = process.env.MP_WEBHOOK_SECRET ?? 'e2e_mp_webhook_secret_32_chars_min';
const BASE_URL =
  process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT ?? 3000}`;

function signMercadoPagoWebhook(dataId: string, requestId: string, ts: string): string {
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const v1 = createHmac('sha256', WEBHOOK_SECRET).update(manifest).digest('hex');
  return `ts=${ts},v1=${v1}`;
}

function getArgentinaTomorrowIsoDate(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const todayIso = formatter.format(new Date());
  const tomorrowNoon = new Date(Date.parse(`${todayIso}T12:00:00-03:00`) + 86_400_000);
  return formatter.format(tomorrowNoon);
}

function getTomorrowArgentinaIsoDate(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const todayIso = formatter.format(new Date());
  const tomorrowNoon = new Date(new Date(`${todayIso}T12:00:00-03:00`).getTime() + 86_400_000);
  return formatter.format(tomorrowNoon);
}

test.describe.configure({ mode: 'serial' });

test.describe('Full-stack B2C & B2B E2E flows (FE-034)', () => {
  test.skip(
    process.env.E2E_FULL_STACK !== 'true',
    'Requires full-stack API + PostGIS + Redis (set E2E_FULL_STACK=true)',
  );

  test('B2C: player searches via PostGIS, creates hold, completes mock MP payment via webhook, and opens QR ticket in /mis-reservas', async ({
    page,
  }) => {
    // 1. Login as seeded player
    await page.goto('/login');
    await page.locator('input[type="email"]').fill('martin.gomez@email.com');
    await page.locator('input[type="password"]').fill(E2E_PASSWORD);
    await page.getByRole('button', { name: /ingresar|iniciar sesión/i }).click();
    await page.waitForURL((url) => url.pathname !== '/login', { timeout: 15_000 });

    // 2. Search Palermo padel venues against real PostGIS API (no demo fallback)
    await page.goto('/buscar?q=Palermo&sport=PADEL');
    const venueCard = page
      .locator('article')
      .filter({ hasText: 'El Galpón Pádel & Fútbol - Sede Palermo' })
      .first();
    await expect(
      venueCard.getByRole('link', {
        name: 'El Galpón Pádel & Fútbol - Sede Palermo',
        exact: true,
      }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/datos de ejemplo/i)).not.toBeVisible();

    await venueCard.getByRole('link', { name: 'Ver horarios' }).click();
    await page.waitForURL(/\/canchas\/el-galpon-palermo/, { timeout: 15_000 });

    // 3. Select tomorrow's first available slot and start checkout hold
    const tomorrowIso = getTomorrowArgentinaIsoDate();
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/availability') &&
          res.url().includes(`date=${tomorrowIso}`) &&
          res.request().method() === 'GET' &&
          res.ok(),
        { timeout: 15_000 },
      ),
      page.getByRole('button', { name: /Mañana/i }).click(),
    ]);
    await page
      .getByRole('button', { name: /Disponible/i })
      .first()
      .click();
    await expect(page.getByText(/Turno seleccionado/i)).toBeVisible();
    await page.getByRole('button', { name: 'Reservar turno' }).click();

    await page.waitForURL(/\/checkout\/([0-9a-f-]{36})/, { timeout: 15_000 });
    const bookingIdMatch = page.url().match(/\/checkout\/([0-9a-f-]{36})/);
    expect(bookingIdMatch?.[1]).toBeTruthy();
    const bookingId = bookingIdMatch![1]!;

    // 4. Intercept redirect to Mercado Pago, fire signed webhook to API, and redirect to /reservas/retorno
    const handleMercadoPagoRedirect = async (
      route: Parameters<Parameters<typeof page.route>[1]>[0],
    ) => {
      const paymentDataId = `mock_approved_${bookingId}`;
      const requestId = `e2e-${randomUUID()}`;
      const ts = String(Math.floor(Date.now() / 1000));
      const signature = signMercadoPagoWebhook(paymentDataId, requestId, ts);

      const webhookResponse = await page.request.post(
        `${BASE_URL}/api/v1/webhooks/mercadopago?data.id=${encodeURIComponent(paymentDataId)}&type=payment`,
        {
          headers: {
            'x-signature': signature,
            'x-request-id': requestId,
            'Content-Type': 'application/json',
          },
          data: {
            type: 'payment',
            data: { id: paymentDataId },
          },
        },
      );
      expect(webhookResponse.status()).toBe(200);

      const returnUrl = `${BASE_URL}/reservas/retorno?result=success&bookingId=${encodeURIComponent(bookingId)}&payment_id=${encodeURIComponent(paymentDataId)}`;
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><body><script>window.location.replace(${JSON.stringify(returnUrl)});</script></body></html>`,
      });
    };

    await page.route('https://www.mercadopago.com.ar/**', handleMercadoPagoRedirect);
    await page.route('https://sandbox.mercadopago.com.ar/**', handleMercadoPagoRedirect);

    await page.getByRole('button', { name: 'Pagar con Mercado Pago' }).click();

    // 5. Verify authoritative confirmation on /reservas/retorno
    await page.waitForURL(/\/reservas\/retorno/, { timeout: 20_000 });
    await expect(page.getByText('¡Tu cancha ya está reservada!')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('img', { name: /Código QR de la reserva/i })).toBeVisible();

    // 6. Navigate to /mis-reservas and open the QR ticket
    await page.getByRole('link', { name: 'Ir a Mis reservas' }).click();
    await page.waitForURL(/\/mis-reservas$/, { timeout: 15_000 });
    await expect(
      page.getByRole('heading', { name: 'El Galpón Pádel & Fútbol - Sede Palermo' }).first(),
    ).toBeVisible({
      timeout: 15_000,
    });
    await page.locator(`a[href="/mis-reservas/${bookingId}"]`).click();

    await page.waitForURL(new RegExp(`/mis-reservas/${bookingId}`), { timeout: 15_000 });
    await expect(page.getByText(/CNH-[A-F0-9]+/).first()).toBeVisible();
    await expect(page.getByRole('img', { name: /Código QR de la reserva/i })).toBeVisible();
  });

  test('B2B: venue owner creates WALK_IN booking, settles club balance in cash, and verifies KPIs update', async ({
    page,
  }) => {
    // 1. Login as seeded venue owner
    await page.goto('/login');
    await page.locator('input[type="email"]').fill('dueno@elgalponpadel.com.ar');
    await page.locator('input[type="password"]').fill(E2E_PASSWORD);
    await page.getByRole('button', { name: /ingresar|iniciar sesión/i }).click();
    await page.waitForURL((url) => url.pathname !== '/login', { timeout: 15_000 });

    // 2. Navigate to B2B agenda, select Palermo venue deterministically, and open WALK_IN modal
    await page.goto('/gestion/agenda');
    await expect(page.getByRole('heading', { name: 'Agenda Operativa' })).toBeVisible({
      timeout: 15_000,
    });
    const venueSelect = page.getByLabel('Sede activa');
    if (await venueSelect.isVisible()) {
      await venueSelect.selectOption({ label: 'El Galpón Pádel & Fútbol - Sede Palermo' });
    }
    await expect(
      page.getByRole('columnheader', { name: /Cancha 3 · Fútbol 5 Sintético/i }),
    ).toBeVisible({ timeout: 15_000 });

    await page.getByRole('button', { name: /Cargar turno \/ Bloquear/i }).click();
    const createDialog = page.getByRole('dialog');
    await expect(createDialog).toBeVisible();

    await createDialog
      .getByLabel('Cancha')
      .selectOption({ label: 'Cancha 3 · Fútbol 5 Sintético' });
    await createDialog.getByLabel('Hora de inicio').selectOption('14:00');
    await createDialog.getByLabel(/Nombre del jugador/i).fill('Jugador E2E Mostrador');
    await createDialog.getByRole('button', { name: /Confirmar turno/i }).click();

    // 3. Verify booking appears with pending club balance, then settle it in CASH
    const bookingCell = page.getByRole('button', { name: /Jugador E2E Mostrador/i });
    await expect(bookingCell).toBeVisible({ timeout: 15_000 });
    await expect(bookingCell).toContainText(/Falta cobrar/i);
    await bookingCell.click();

    const detailPanel = page.getByRole('complementary', { name: 'Detalle del turno' });
    await expect(detailPanel).toBeVisible();
    await detailPanel.getByRole('button', { name: /Cobrar saldo/i }).click();

    const settleDialog = page.getByRole('dialog');
    await expect(settleDialog).toBeVisible();
    await settleDialog.getByRole('button', { name: /Confirmar cobro/i }).click();

    await expect(detailPanel.getByText(/Saldo saldado/i)).toBeVisible({ timeout: 15_000 });

    // 4. Verify live KPIs reflect confirmed revenue and club settlement
    await page.goto('/gestion/kpis');
    await expect(page.getByRole('heading', { name: 'KPIs y Reportes' })).toBeVisible({
      timeout: 15_000,
    });

    const revenueCard = page.locator('article').filter({ hasText: 'Ingresos confirmados' });
    await expect(revenueCard).toBeVisible({ timeout: 15_000 });
    await expect(revenueCard).toContainText(/32\.000|40\.000/);
    await expect(revenueCard).toContainText(/[1-9]\d*\s+turnos confirmados en el período/i);

    const channelCard = page
      .locator('article')
      .filter({ hasText: 'Señas online vs Cobros en sede' });
    await expect(channelCard).toContainText(/En sede/i);
    await expect(channelCard).toContainText(/32\.000|40\.000/);
  });
});
