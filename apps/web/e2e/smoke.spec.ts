import { expect, test, type Page } from '@playwright/test';

async function mockUnauthenticatedApi(page: Page) {
  await page.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'No active session' }),
    }),
  );

  await page.route('**/api/v1/search/venues**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [], total: 0, page: 1, limit: 12 }),
    }),
  );
}

test.describe('Canchi Smoke E2E', () => {
  test('home page renders without runtime errors and navigates to /buscar on search submit', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const unexpectedConsoleErrors: string[] = [];

    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      const text = message.text();
      // Ignore expected 401 (unauthenticated refresh) and 404 (prefetched routes not yet implemented)
      if (text.includes('status of 401') || text.includes('status of 404')) return;
      unexpectedConsoleErrors.push(text);
    });

    await mockUnauthenticatedApi(page);
    await page.goto('/');

    await expect(
      page.getByRole('heading', {
        level: 1,
        name: /Reservá tu cancha de pádel o fútbol al instante/i,
      }),
    ).toBeVisible();

    const themeButton = page.getByRole('button', { name: 'Cambiar a modo oscuro' });
    await expect(themeButton).toBeVisible();
    await themeButton.click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.getByRole('button', { name: 'Cambiar a modo claro' }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);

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
    expect(unexpectedConsoleErrors).toEqual([]);
  });

  test('login page renders accessible form controls', async ({ page }) => {
    await mockUnauthenticatedApi(page);
    await page.goto('/login');

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.getByRole('button', { name: /ingresar|iniciar sesión/i })).toBeVisible();
  });

  test('unauthenticated access to /gestion redirects to /login', async ({ page }) => {
    await mockUnauthenticatedApi(page);
    await page.goto('/gestion');

    await page.waitForURL(/\/login/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});
