import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import axios from 'axios';

const storage = new Map();
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
}});
globalThis.document = { cookie: '' };
globalThis.window = new EventTarget();
const root = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({
  root, mode: 'test', configFile: false, envDir: false,
  resolve: { alias: { '@': root + 'src' } },
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { apiClient } = await server.ssrLoadModule('/src/core/api/apiClient.ts');
const { TokenService } = await server.ssrLoadModule('/src/core/auth/TokenService.ts');
const { useSessionStore } = await server.ssrLoadModule('/src/features/auth/stores/sessionStore.ts');
const { queryClient } = await server.ssrLoadModule('/src/core/query/queryClient.ts');
const reject = (config, status) => {
  throw new axios.AxiosError('Rejected', 'ERR_BAD_REQUEST', config, null, { status, config });
};
beforeEach(() => TokenService.setTokens('old', 'csrf'));

test('profile edits keep permissions while explicit permission changes take effect', () => {
  const { setSession, clearSession } = useSessionStore.getState();
  const user = { id: 'one', companyId: 'a' };
  setSession(user, 'old', ['sales:read']);
  setSession({ ...user, name: 'Updated' });
  assert.deepEqual(useSessionStore.getState().permissions, ['sales:read']);
  setSession(user, 'new', []);
  assert.deepEqual(useSessionStore.getState().permissions, []);
  clearSession();
});

test('company changes, account changes and logout clear the shared query cache', () => {
  const { setSession, clearSession } = useSessionStore.getState();
  setSession({ id: 'one', companyId: 'a' }, 'old', ['sales:read']);
  for (const user of [{ id: 'one', companyId: 'b' }, { id: 'two', companyId: 'b' }, null]) {
    queryClient.setQueryData(['company-profile'], { name: 'Previous company' });
    if (user) setSession(user, 'new');
    else clearSession();
    assert.equal(queryClient.getQueryData(['company-profile']), undefined);
    assert.deepEqual(useSessionStore.getState().permissions, []);
  }
});

test('concurrent 401s share one cookie rotation and retry once', { timeout: 3000 }, async () => {
  let rotations = 0;
  axios.defaults.adapter = async config => {
    rotations++;
    assert.equal(config.withCredentials, true);
    assert.equal(config.headers.get('X-CSRF-Token'), 'csrf');
    assert.equal(config.data, '{}');
    return { config, status: 200, data: { accessToken: 'new', csrfToken: 'next', user: { id: '1' } } };
  };
  const adapter = async config => {
    if (config.headers.Authorization === 'Bearer old') reject(config, 401);
    assert.equal(config.headers.Authorization, 'Bearer new');
    return { config, status: 200, data: 'ok' };
  };
  const results = await Promise.all([1, 2, 3].map(() => apiClient.get('/invoices', { adapter })));
  assert.deepEqual(results, ['ok', 'ok', 'ok']);
  assert.equal(rotations, 1);
  assert.equal(TokenService.getCsrfToken(), 'next');
});

test('login failure does not trigger refresh', async () => {
  let rotations = 0;
  axios.defaults.adapter = async config => { rotations++; reject(config, 401); };
  await assert.rejects(apiClient.post('/auth/login', {}, { adapter: config => reject(config, 401) }));
  assert.equal(rotations, 0);
});

test('temporary API failure preserves the session, rejected credentials clear it', async () => {
  axios.defaults.adapter = async config => reject(config, 503);
  await assert.rejects(apiClient.refresh());
  assert.equal(TokenService.getAccessToken(), 'old');
  axios.defaults.adapter = async config => reject(config, 401);
  await assert.rejects(apiClient.refresh());
  assert.equal(TokenService.getAccessToken(), null);
});
