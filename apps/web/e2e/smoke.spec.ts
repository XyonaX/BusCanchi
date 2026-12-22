import { expect, test } from '@playwright/test';

test.describe('Canchi Smoke E2E', () => {
  test('home page renders without console errors and navigates to /buscar on search submit', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push(message.text());
      }
    });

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

    expect(consoleErrors).toEqual([]);
  });

  test('login page renders accessible form controls', async ({ page }) => {
    await page.goto('/login');

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.getByRole('button', { name: /ingresar|iniciar sesión/i })).toBeVisible();
  });

  test('B2B management panel route renders overview shell', async ({ page }) => {
    await page.goto('/gestion');

    await expect(
      page.getByRole('heading', { level: 1, name: /Panel de Gestión B2B/i }),
    ).toBeVisible();
    await expect(page.getByText(/Sede activa publicada/i)).toBeVisible();
  });
});
