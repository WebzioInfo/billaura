import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const vite = await createServer({
  root, mode: 'test', configFile: false, envDir: false,
  resolve: { alias: { '@': root + 'src' } },
  esbuild: { jsx: 'automatic' },
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { SettingsPage } = await vite.ssrLoadModule('/src/features/settings/SettingsPage.tsx');
const { SETTINGS_REGISTRY } = await vite.ssrLoadModule('/src/features/settings/settingsRegistry.ts');

function render(path, direct = false, auditPage) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const company = { id: 'demo', companyName: 'Demo', status: 'ACTIVE', currency: 'INR', gstin: 'TESTGSTIN', pan: 'TESTPAN' };
  cache.setQueryData(['company-profile', undefined], direct ? company : { company });
  if (path.endsWith('tab=numbering')) {
    cache.setQueryData(['sequence-config', 'TAX_INVOICE'], {
      prefix: 'B2BF/', suffix: '/{FY}', padding: 1, currentNumber: 85,
      resetLogic: 'FINANCIAL_YEAR', sequenceType: 'SEQUENTIAL',
    });
  }
  if (auditPage !== undefined) cache.setQueryData(['audit-logs', 1, '', ''], auditPage);
  const html = renderToStaticMarkup(h(QueryClientProvider, { client: cache },
    h(MemoryRouter, { initialEntries: [path] }, h(SettingsPage))));
  cache.clear();
  return html;
}

for (const path of new Set(SETTINGS_REGISTRY.flatMap(group => group.items.map(item => item.route)))) {
  if (!path.startsWith('/settings?tab=')) continue;
  test(path + ' renders one settings panel', () => {
    const html = render(path);
    assert.match(html, /<main\b/);
    assert.equal(html.includes('Organization Profile'), path === '/settings?tab=company');
    if (path.endsWith('subscription')) {
      assert.match(html, /Billing &amp; Subscription/);
      assert.match(html, />Active</);
      assert.doesNotMatch(html, /Enterprise/);
    }
    if (path.endsWith('numbering')) {
      assert.match(html, /B2B Sales Invoice/);
      assert.match(html, /B2C Sales Invoice/);
      assert.match(html, /B2BF\/86\/\d{2}-\d{2}/);
    }
    if (path.endsWith('users')) assert.match(html, /Search users/);
  });
}

test('all settings shortcuts and configured navigation paths resolve', async () => {
  const { readFile } = await import('node:fs/promises');
  const { matchPath } = await import('react-router-dom');
  const { ROUTES } = await vite.ssrLoadModule('/src/config/routes.config.ts');
  const source = await readFile(root + 'src/app/router.tsx', 'utf8');
  const paths = [...source.matchAll(/\bpath:\s*['"]([^'"]+)['"]/g)]
    .map(match => match[1])
    .filter(path => path !== '*');
  const targets = SETTINGS_REGISTRY.flatMap(group => group.items.map(item => item.route));
  for (const entry of Object.values(ROUTES)) {
    targets.push(...(typeof entry === 'string' ? [entry] : Object.values(entry)));
  }
  for (const target of new Set(targets)) {
    const pathname = target.split('?')[0];
    assert.ok(paths.some(path => matchPath(path, pathname)), 'Missing route for ' + target);
  }
});

test('GST and TDS have separate panels inside Settings', () => {
  const gst = render('/settings?tab=gst');
  const tds = render('/settings?tab=tds');
  assert.match(gst, /TESTGSTIN/);
  assert.doesNotMatch(gst, /TESTPAN|GST Liability Summary/);
  assert.match(tds, /TESTPAN/);
  assert.doesNotMatch(tds, /TESTGSTIN|GST Liability Summary/);
  assert.match(render('/settings?tab=subscription', true), />Active</);
});

test('both contact shortcuts open preferences inside Settings', () => {
  const links = SETTINGS_REGISTRY.flatMap(group => group.items).filter(item => ['customers', 'vendors'].includes(item.id));
  assert.equal(links.length, 2);
  for (const item of links) {
    assert.equal(item.route, '/settings?tab=contacts');
    const html = render(item.route);
    assert.match(html, /Customers and Vendors/);
    assert.match(html, /Default customer type/);
    assert.match(html, />Fields</);
  }
});

test('contact requirements and duplicate checks respect the form and current record', async t => {
  const { contactDefaults, validateContact } = await vite.ssrLoadModule('/src/features/settings/contactPreferences.ts');
  const { apiClient } = await vite.ssrLoadModule('/src/core/api/apiClient.ts');
  const prefs = { ...contactDefaults, customerEmail: true, vendorPhone: true, allowDuplicates: false };
  const get = t.mock.method(apiClient, 'get', async () => [{ id: '1', name: 'Demo' }]);
  await assert.rejects(validateContact(prefs, false, undefined, 'demo', '', '123'), /Email/);
  await assert.rejects(validateContact(prefs, true, undefined, 'demo', 'test@example.com', ''), /phone/);
  assert.equal(get.mock.callCount(), 0);
  await assert.rejects(validateContact(prefs, true, undefined, 'DEMO', '', '123'), /display name/);
  await validateContact(prefs, false, '1', 'demo', 'test@example.com', '');
  await validateContact(contactDefaults, false, undefined, 'demo', '', '');
  assert.equal(get.mock.callCount(), 2);
});

test('audit logs handle arrays, wrapped responses and the final full page', () => {
  const path = '/settings?tab=audit-logs';
  const rows = Array.from({ length: 50 }, (_, i) => ({
    id: String(i), tableName: 'Invoice', action: 'UPDATE', createdAt: '2026-12-14T09:00:00Z',
  }));
  const nextButton = html => html.match(/<button[^>]*>Next<\/button>/)?.[0] ?? '';
  assert.match(render(path, false, rows), />Invoice</);
  const full = render(path, false, { items: rows, total: 50, totalPages: 1 });
  assert.match(full, /Total records 50/);
  assert.match(nextButton(full), / disabled=/);
  const more = render(path, false, { data: { items: rows, total: 51, totalPages: 2 } });
  assert.match(more, /Total records 51/);
  assert.match(nextButton(more), /^<button/);
  assert.doesNotMatch(nextButton(more), / disabled=/);
  assert.match(render(path, false, []), /No audit logs found/);
  assert.match(render(path, false, {}), /Unable to load audit logs/);
});

test('expense options retain category and ledger IDs across all account pages', async () => {
  const { loadLedgerOptions } = await vite.ssrLoadModule('/src/features/accounting/accountOptions.ts');
  const { expenseOptions } = await vite.ssrLoadModule('/src/features/expenses/expenseOptions.ts');
  const ledger = { id: 'ledger', category: 'EXPENSE', name: 'Franchise Expense' };
  const accounts = await loadLedgerOptions(async page => ({
    data: page === 1 ? [{ ...ledger, id: 'group', isGroup: true }, { ...ledger, id: 'old', deletedAt: '2026' }]
      : [ledger, { ...ledger, id: 'bank', category: 'ASSET' }],
    meta: { totalPages: 2 },
  }));
  const options = expenseOptions(accounts, [
    { id: 'original', name: ledger.name, accountId: ledger.id },
    { id: 'alias', name: 'Commissions & Franchise', accountId: ledger.id },
    { id: 'hidden', name: 'Inactive', accountId: ledger.id, isActive: false },
  ]);
  assert.deepEqual(options.map(o => [o.name, o.accountId, o.categoryId]), [
    ['Commissions & Franchise (Franchise Expense)', 'ledger', 'alias'],
    ['Franchise Expense', 'ledger', 'original'],
  ]);
});

test('expense aliases collapse only on the same ledger and preserve historical category IDs', async () => {
  const { expenseOptions } = await vite.ssrLoadModule('/src/features/expenses/expenseOptions.ts');
  for (const name of ['Rent', 'Salary', 'Commission']) {
    const ledger = { id: 'one', name: name + ' Expense', category: 'EXPENSE' };
    const categories = [
      { id: 'automatic', name: ledger.name, accountId: ledger.id },
      { id: 'short', name: ' ' + name.toUpperCase() + ' ', accountId: ledger.id },
    ];
    for (const rows of [categories, [...categories].reverse()]) {
      const options = expenseOptions([ledger], rows);
      assert.deepEqual(options.map(o => [o.name, o.accountId, o.categoryId]), [[ledger.name, 'one', 'short']]);
      const edit = expenseOptions([ledger], rows, 'automatic');
      assert.deepEqual(edit.map(o => [o.id, o.categoryId]), [['automatic', 'automatic']]);
    }
    assert.equal(expenseOptions([ledger, { ...ledger, id: 'two' }], categories).length, 2);
  }
});

test('state defaults respect selections and tenant state before Kerala', async () => {
  const { supplyState, STATE_GST_CODES } = await vite.ssrLoadModule('/src/shared/indianStates.ts');
  assert.equal(supplyState('', 'Tamil Nadu', 'Kerala'), 'Tamil Nadu');
  assert.equal(supplyState('  ', null), 'Kerala');
  assert.equal(supplyState('[32] - Kerala'), 'Kerala');
  assert.equal(supplyState('KL'), 'Kerala');
  assert.equal(STATE_GST_CODES[supplyState('MH').toUpperCase()], '27');
});

test('invoice gear shows only the active series and edits the next number', async () => {
  const { DocumentNumbering } = await vite.ssrLoadModule('/src/features/settings/pages/DocumentNumbering.tsx');
  const cache = new QueryClient();
  for (const [invoiceType, prefix, currentNumber] of [['TAX_INVOICE', 'B2BF/', 85], ['RETAIL_INVOICE', 'B2CF/', 14], ['INTERNAL:lab', 'LAB/', 9]]) {
    cache.setQueryData(['sequence-config', invoiceType], {
      prefix, suffix: '', padding: 4, currentNumber, resetLogic: 'NEVER', sequenceType: 'SEQUENTIAL',
    });
    const html = renderToStaticMarkup(h(QueryClientProvider, { client: cache }, h(DocumentNumbering, { invoiceType })));
    assert.ok(html.includes(prefix + String(currentNumber + 1).padStart(4, '0')));
    assert.ok(html.includes('value="' + (currentNumber + 1) + '"'));
    assert.match(html, /Next sequence number/);
    if (invoiceType.startsWith('INTERNAL:')) assert.match(html, /Use department series/);
    assert.doesNotMatch(html, /Quotation|Payment Receipt|Current Sequence Value/);
  }
  cache.clear();
});

test('internal entry needs ten avatar taps and a verified session and disappears on lock', async () => {
  const { avatarTap, unlockInternal, lockInternal, InternalNumber, useInternalAccess } =
    await vite.ssrLoadModule('/src/features/security/internalAccess.tsx');
  const renderNumber = () => renderToStaticMarkup(h(InternalNumber, { value: 'PO-1', change() {} }));
  assert.equal(renderNumber(), '');
  let state = { count: 0, last: 0 };
  for (let n = 1; n <= 10; n++) {
    state = avatarTap(state, n * 300);
    assert.equal(state.prompt, n === 10);
  }
  assert.equal(avatarTap({ count: 9, last: 0 }, 3000).prompt, false);
  assert.equal(renderNumber(), '');
  try {
    unlockInternal('test-only', 1);
    // Zustand SSR always renders the locked initial snapshot. Inspect the live store separately.
    assert.equal(useInternalAccess.getState().token, 'test-only');
    assert.ok(useInternalAccess.getState().expires > Date.now());
    assert.equal(renderNumber(), '');
  } finally {
    lockInternal(false);
  }
  assert.equal(renderNumber(), '');
  assert.equal(useInternalAccess.getState().token, null);
});
