import { test, expect } from '@playwright/test';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

test('avatar requires ten clicks and a valid passcode, then locks on request and expiry', async ({ page }) => {
  test.setTimeout(120000);
  const root = fileURLToPath(new URL('../', import.meta.url));
  const vite = await createServer({
    root, configFile: false, envDir: false, mode: 'test',
    cacheDir: 'node_modules/.vite-internal-test',
    optimizeDeps: { entries: ['src/features/dashboard/ExecutiveDashboard.tsx'] },
    resolve: { alias: { '@': root + 'src' } },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    define: { 'import.meta.env.VITE_API_URL': JSON.stringify('') },
    plugins: [{
      name: 'internal-test',
      resolveId(id) { if (id === '/internal-test.jsx') return id; },
      load(id) {
        if (id === '/internal-test.jsx') return `
          import React from 'react';
          import {Toaster} from 'react-hot-toast';
          import {createRoot} from 'react-dom/client';
          import {MemoryRouter} from 'react-router-dom';
          import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
          import {ExecutiveDashboard} from '/src/features/dashboard/ExecutiveDashboard.tsx';
          import {InternalNumber} from '/src/features/security/internalAccess.tsx';
          import {useSessionStore} from '/src/features/auth/stores/sessionStore.ts';
          useSessionStore.getState().setSession({id:'demo',companyId:'demo',companyName:'Test Company'});
          createRoot(document.getElementById('root')).render(
            <QueryClientProvider client={new QueryClient()}>
              <MemoryRouter>
                <InternalNumber value="PO-1" change={() => {}} />
                <ExecutiveDashboard />
                <Toaster />
              </MemoryRouter>
            </QueryClientProvider>
          );
        `;
      },
    }],
  });
  try {
    await vite.listen();
    const origin = new URL(vite.resolvedUrls.local[0]).origin;
    let verifiedRead = false;
    let ttl = 300;
    await page.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/') return route.fulfill({contentType:'text/html',body:'<div id="root"></div><script type="module" src="/internal-test.jsx"></script>'});
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (url.pathname === '/api/security/verify') {
        const body = request.postDataJSON();
        if (body.actionScope !== 'internal-data' || body.passcode !== 'fixture-123') {
          return route.fulfill({status:401,json:{message:'Verification failed'}});
        }
        return route.fulfill({json:{success:true,data:{token:'fixture-token',expiresIn:ttl}}});
      }
      if (request.headers()['x-internal-token'] === 'fixture-token') verifiedRead = true;
      return route.fulfill({json:{success:true,data:url.pathname.endsWith('/summary') ? {} : []}});
    });
    page.on('pageerror', error => console.error(error.message));
    await page.goto(origin);
    const avatar = page.getByRole('button',{name:'Organization avatar'});
    const dialog = page.getByRole('dialog');
    const control = page.getByText('Internal number (INT-)');
    const notice = page.getByText('Expanded view enabled.', {exact:true});
    const lock = page.getByRole('button',{name:'Return to standard view'});
    await expect(avatar).toBeVisible({timeout:40000});
    await expect(control).toHaveCount(0);
    await avatar.click({clickCount:9});
    await expect(dialog).toHaveCount(0);
    await avatar.click();
    await expect(dialog).toBeVisible();
    const enter = async code => {
      await dialog.locator('input').fill(code);
      await dialog.getByRole('button',{name:'Verify'}).click();
    };
    await enter('invalid');
    await expect(dialog.getByText('Verification failed')).toBeVisible();
    await expect(control).toHaveCount(0);
    await expect(notice).toHaveCount(0);
    await enter('fixture-123');
    await expect(notice).toBeVisible();
    await expect(control).toBeVisible();
    await expect.poll(() => verifiedRead).toBe(true);
    await expect(notice).toHaveCount(0);
    await lock.click();
    await expect(avatar).toBeVisible();
    await expect(control).toHaveCount(0);
    ttl = 2;
    await avatar.click({clickCount:10});
    await enter('fixture-123');
    await expect(control).toBeVisible();
    await expect(lock).toHaveCount(0);
    await expect(avatar).toBeVisible();
    await expect(control).toHaveCount(0);
  } finally {
    await vite.close();
  }
});
