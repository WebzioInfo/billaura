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

test('tenant lookup requests coalesce, isolate params and refresh after master edits', async () => {
  const { ApiClient } = await server.ssrLoadModule('/src/core/api/apiClient.ts');
  const { lockInternal, unlockInternal } = await server.ssrLoadModule('/src/features/security/internalAccess.tsx');
  const { setSession, clearSession } = useSessionStore.getState();
  const previous = axios.defaults.adapter;
  let reads = 0;
  let name = 'Institute';
  axios.defaults.adapter = async config => {
    if (config.method === 'get') reads++;
    return { status:200, config, data:{success:true,data:[{name}]} };
  };
  const client = new ApiClient({baseURL:'https://example.invalid'});
  try {
    setSession({id:'one',companyId:'a'},'old');
    unlockInternal('synthetic',300);
    const get = () => client.get('/sequences/invoice-departments');
    const [first, second] = await Promise.all([get(), get()]);
    first[0].name = 'modified';
    assert.equal(second[0].name, 'Institute');
    assert.equal((await get()).data[0].name, 'Institute');
    assert.equal(reads, 1);
    queryClient.setQueryData(['invoice-departments'], second);
    name = 'Updated';
    await client.put('/hr-masters/departments/d1', {name});
    assert.equal(queryClient.getQueryState(['invoice-departments']).isInvalidated, true);
    assert.equal((await get())[0].name, 'Updated');
    assert.equal(reads, 2);
    await client.get('/hr-masters/designations',{params:{departmentId:'a'}});
    await client.get('/hr-masters/designations',{params:{departmentId:'b'}});
    await client.get('/hr-masters/designations',{params:{departmentId:'a'}});
    assert.equal(reads, 4);
    lockInternal(false);
    await get();
    setSession({id:'one',companyId:'b'}, 'other');
    await get();
    assert.equal(reads, 6);
    await client.get('/sales/invoices/next-number');
    await client.get('/sales/invoices/next-number');
    assert.equal(reads, 8);
  } finally {
    clearSession();
    axios.defaults.adapter = previous;
  }
});

test('empty lists, failed requests and invalidated in-flight reads cannot poison lookup data', async () => {
  const { LookupCache } = await server.ssrLoadModule('/src/core/api/lookupCache.ts');
  const cache = new LookupCache();
  const get = load => cache.read('tenant','/units','/units',load);
  assert.deepEqual(await get(async () => []), []);
  await assert.rejects(get(async () => { throw Error('offline'); }));
  let complete;
  const stale = get(() => new Promise(resolve => { complete = resolve; }));
  cache.invalidate(['units']);
  assert.deepEqual(await get(async () => ['new']), ['new']);
  complete(['old']);
  await stale;
  assert.deepEqual(await get(async () => ['wrong']), ['new']);
});
