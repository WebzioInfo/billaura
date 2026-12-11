import { test, expect } from '@playwright/test';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:5173';
const API_URL = process.env.PLAYWRIGHT_API_URL || 'http://localhost:4000/api';

test.describe('Bill Aura Enterprise E2E Suite', () => {
  test('1. Login page renders and blocks unauthenticated access to protected routes', async ({ page }) => {
    await page.goto(`${BASE_URL}/invoices`);
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('heading', { name: /sign in|login/i })).toBeVisible();
  });

  test('2. Unauthenticated API requests to tenant-scoped endpoints return 401', async ({ request }) => {
    const res = await request.get(`${API_URL}/sales/invoices`);
    expect(res.status()).toBe(401);

    const pdfRes = await request.get(`${API_URL}/sales/invoices/non-existent-id/pdf`);
    expect(pdfRes.status()).toBe(401);
  });

  test('3. Health endpoint returns 200 OK', async ({ request }) => {
    const res = await request.get(`${API_URL}/health`);
    expect(res.status()).toBe(200);
  });
});
