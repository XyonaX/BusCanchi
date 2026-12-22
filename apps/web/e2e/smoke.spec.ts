import { expect, test } from '@playwright/test';

test.describe('Canchi Smoke E2E', () => {
  test('home page renders without runtime errors and navigates to /buscar on search submit', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().includes('status of 401')) {
        consoleErrors.push(message.text());
      }
    });

    await page.route('**/api/v1/auth/refresh', (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'No active session' }),
      }),
    );
    await page.route('**/api/v1/venues/search**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 20 }),
      }),
    );

    await page.goto('/');

    await expect(
      page.getByRole('heading', {
        level: 1,
        name: /Reservá tu cancha de pádel o fútbol al instante/i,
      }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Fútbol 5' }).click();
    await page.getByLabel('Zona o localidad').fill('Nueva Córdoba');
    await page.getByRole('button', { name: 'Techada' }).click();
    await page.getByRole('button', { name: 'Buscar canchas disponibles' }).click();

    await page.waitForURL(/\/buscar\?/);
    const currentUrl = new URL(page.url());
    expect(currentUrl.pathname).toBe('/buscar');
    expect(currentUrl.searchParams.get('sport')).toBe('FUTBOL_5');
    expect(currentUrl.searchParams.get('q')).toBe('Nueva Córdoba');
    expect(currentUrl.searchParams.get('filters')).toBe('techada');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('login page renders accessible form controls', async ({ page }) => {
    await page.route('**/api/v1/auth/refresh', (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'No active session' }),
      }),
    );
    await page.route('**/api/v1/venues/search**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 20 }),
      }),
    );

    await page.goto('/login');

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.getByRole('button', { name: /ingresar|iniciar sesión/i })).toBeVisible();
  });

  test('unauthenticated access to /gestion redirects to /login', async ({ page }) => {
    await page.route('**/api/v1/auth/refresh', (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'No active session' }),
      }),
    );
    await page.route('**/api/v1/venues/search**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 20 }),
      }),
    );

    await page.goto('/gestion');

    await page.waitForURL(/\/login/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});
