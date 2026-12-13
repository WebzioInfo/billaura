// Run with node scripts/frontend-smoke.mjs after building frontend.
// All requests stay inside the test browser. No deployed API or database is used.
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';

const dist = fileURLToPath(new URL('../frontend/dist/', import.meta.url));
const origin = 'https://app.test';
const browser = await chromium.launch({ headless: true });
const user = {
  id: 'test-user', name: 'Local tester', email: 'tester@example.test',
  companyId: 'test-company', role: 'ADMIN', onboardingStep: 'COMPLETED',
};
const receipt = {
  id: 'r1', receiptNo: 'DEMO-123', status: 'COMPLETED', date: '2026-12-01',
  businessPartnerId: 'c1', businessPartner: { name: 'Test company' },
  amount: 250, paymentMethod: 'CASH', payments: [{ amount: 250 }],
  allocations: [], notes: 'Sample payment',
};
const errors = [];
let invoiceSettings = { footerNotes: 'Original notes', customField: 'keep' };
try {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /React error|render|ReferenceError|TypeError/.test(message.text())) {
      errors.push(message.text().slice(0, 250));
    }
  });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) {
      const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': route.request().headers()['access-control-request-headers'] ?? '',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,PATCH,OPTIONS' };
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (url.pathname === '/api/sales/invoices/demo/pdf') {
        if (!route.request().headers().authorization?.startsWith('Bearer local.')) errors.push('Missing PDF authorization');
        return route.fulfill({ headers, contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF' });
      }
      let json = { success: true, data: [] };
      if (url.pathname === '/api/auth/me') {
        json.data = { ...user, company: { id: user.companyId, settings: { invoiceSettings } } };
      }
      if (url.pathname === '/api/auth/company' && route.request().method() === 'PATCH') {
        invoiceSettings = route.request().postDataJSON().invoiceConfig;
        json.data = { id: user.companyId, settings: { invoiceSettings } };
      }
      if (url.pathname === '/api/auth/login') {
        const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 900 })).toString('base64url');
        json = { success: true, user, permissions: [], accessToken: 'local.' + payload + '.fixture', csrfToken: 'local' };
      }
      if (url.pathname === '/api/search' && url.searchParams.get('q') === 'demo') {
        json = { success: true, results: [{ type: 'Customer', title: 'Demo Customer', id: 'c1', url: '/customers/c1' }] };
      }
      if (url.pathname === '/api/receipts/r1') json.data = receipt;
      if (url.pathname === '/api/receipts/next-number') json.data = 'RECEIPT-TEST';
      if (url.pathname === '/api/hr/attendances/sheet') json.data = { sheet: [] };
      return route.fulfill({ json, headers });
    }
    if (url.origin !== origin) return route.abort();
    const file = resolve(dist, route.request().isNavigationRequest() ? 'index.html' : url.pathname.slice(1));
    if (!file.startsWith(resolve(dist) + sep)) return route.abort();
    return route.fulfill({ path: file }).catch(() => route.abort());
  });
  await page.goto(origin + '/login');
  await page.locator('input[name=email]').fill(user.email);
  await page.locator('input[name=password]').fill('local-fixture');
  await page.locator('button[type=submit]').click();
  await page.waitForURL('**/dashboard');
  for (const [path, pattern] of [
    ['/search?q=demo', /Demo Customer/],
    ['/invoices/new', /Customer Name|Select Customer/i],
    ['/invoices/demo/print', /Print Invoice/i],
    ['/purchase-orders/new', /Vendor Name|Select Vendor/i],
    ['/bills/new', /Vendor Name|Select Vendor/i],
    ['/vendor-credits/new', /Vendor Name|Select Vendor/i],
    ['/receipts/r1', /Sample payment/],
    ['/receipts/r1/edit', /Payment details/i],
    ['/receipts/new', /Amount Received/i],
    ['/vendor-payments/new', /Vendor Advance/i],
    ['/journal-entries/new', /New Journal/i],
    ['/expenses/new', /Paid Through/i],
    ['/products/new', /Selling Price/i],
    ['/attendance', /Attendance/i],
    ['/settings?tab=invoice-branding', /Save Branding Settings/i],
  ]) {
    await page.goto(origin + path);
    await page.getByText(pattern).first().waitFor({ state: 'visible' }).catch(async () => {
      errors.push(path + ' failed to render ' + pattern + ' ' + (await page.locator('body').innerText()).slice(-280));
    });
    if (path === '/receipts/new') {
      await page.locator('input[value="RECEIPT-TEST"]').first().waitFor({ state: 'visible' });
    }
    if (path.endsWith('/print')) {
      await page.locator('iframe[title="Invoice PDF"][src^="blob:"]').waitFor();
    }
    if (path.includes('invoice-branding')) {
      const notes = page.locator('[name=footerNotes]');
      assert.equal(await notes.inputValue(), 'Original notes');
      await notes.fill('Updated notes');
      await page.getByRole('button', { name: 'Save Branding Settings' }).click();
      await page.getByText('Invoice branding updated').first().waitFor();
      assert.equal(invoiceSettings.customField, 'keep');
      await page.reload();
      assert.equal(await notes.inputValue(), 'Updated notes');
    }
    console.log('Checked', path);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
