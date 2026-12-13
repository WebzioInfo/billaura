// Run from frontend with node tests/controls.mjs and Playwright Chromium installed.
import { build } from 'vite';
import { chromium, expect } from '@playwright/test';
import { resolve } from 'node:path';

const bundle = await build({
  configFile: false, envDir: false, logLevel: 'error',
  resolve: { alias: { '@': resolve('src') } },
  build: {
    write: false,
    rolldownOptions: { input: resolve('tests/controls.tsx'), output: { codeSplitting: false } },
  },
});
const script = bundle.output.find(chunk => chunk.isEntry).code;
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  const choices = Array.from({ length: 200 }, (_, i) => ({ label: 'Remote ' + i, value: String(i) }));
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/app.js') return route.fulfill({ contentType: 'text/javascript', body: script });
    if (path === '/api/choices') return route.fulfill({ json: choices, headers: {
      'Access-Control-Allow-Origin': 'http://localhost:4000', 'Access-Control-Allow-Credentials': 'true',
    } });
    if (path !== '/') return route.abort();
    return route.fulfill({ contentType: 'text/html', body:
      '<style>.overflow-y-auto{height:160px;overflow-y:auto}</style><div id="root"></div><script type="module" src="/app.js"></script>' });
  });
  for (const name of ['Remote choices', 'Master choices']) {
    await page.goto('http://localhost:4000/');
    await page.getByText(name, { exact: true }).click();
    const list = page.locator('.custom-scrollbar').filter({ hasText: 'Remote 0' }).first();
    await list.waitFor();
    await expect(page.getByText('Remote 199', { exact: true })).toHaveCount(0);
    await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await page.getByText('Remote 199', { exact: true }).click();
    await expect(page.locator('output')).toHaveText('199');
    console.log('Checked', name);
  }
  await page.goto('http://localhost:4000/');
  await page.getByText('Local choices', { exact: true }).click();
  const input = page.getByPlaceholder('Type to search...');
  for (let i = 0; i < 25; i++) await input.press('ArrowDown');
  await input.press('Enter');
  await expect(page.locator('output')).toHaveText('25');
  const first = page.locator('tbody tr').first();
  await expect(first).toHaveText('Item 000');
  await page.getByLabel('Next Page').click();
  await expect(first).toHaveText('Item 010');
  await page.getByPlaceholder('Find row').fill('Item 178');
  await expect(first).toHaveText('Item 178');
  await page.getByPlaceholder('Find row').fill('');
  await page.locator('th').first().click();
  await page.locator('th').first().click();
  await expect(first).toHaveText('Item 199');
  expect(errors).toEqual([]);
  console.log('Checked keyboard selection, pagination, filtering and sorting');
} finally {
  await browser.close();
}
