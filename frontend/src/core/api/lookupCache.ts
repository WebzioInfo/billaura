// Only list endpoints. Document numbers, balances, reports and detail routes must stay live.
const resources = {
  departments: ['/hr-masters/departments', '/sequences/invoice-departments'],
  designations: ['/hr-masters/designations'],
  shifts: ['/hr-masters/shifts'],
  'employment-types': ['/hr-masters/employment-types'],
  'leave-types': ['/hr-masters/leave-types'],
  'salary-components': ['/hr-masters/salary-components'],
  holidays: ['/hr-masters/holidays'],
  branches: ['/branches'],
  roles: ['/roles'],
  'cost-centers': ['/cost-centers'],
  employees: ['/hr/employees'],
  warehouses: ['/warehouses'],
  units: ['/units'],
  brands: ['/inventory/brands'],
  categories: ['/inventory/categories'],
  'income-categories': ['/income-categories'],
  'expense-categories': ['/expenses/categories'],
  'customer-segments': ['/customer-segments'],
  'customer-departments': ['/customer-departments'],
  'payment-terms': ['/purchases/payment-terms', '/lookups/payment-terms'],
  'invoice-categories': ['/invoice-config/categories'],
  'tax-treatments': ['/invoice-config/tax-treatments'],
  accounts: ['/accounts/lookup'],
  customers: ['/customers'],
  vendors: ['/vendors'],
  products: ['/products'],
};

type Resource = keyof typeof resources;
const groups = Object.keys(resources) as Resource[];
const hrGroups = groups.filter(group => resources[group][0].startsWith('/hr-masters/'));
const changing = new Set<Resource>(['customers', 'vendors', 'products', 'employees']);
const pathOf = (url: string) => url.split('?')[0].replace(/\/$/, '');

export function lookupResource(url: string) {
  const path = pathOf(url);
  return groups.find(group => resources[group].includes(path));
}

export function changedResources(url: string): Resource[] {
  const path = pathOf(url);
  if (path.startsWith('/company/settings') || path.startsWith('/settings/payment-terms')) return ['payment-terms'];
  if (path === '/hr-masters/seed') return hrGroups;
  if (path.startsWith('/sequences/')) return [];
  if (/^\/(journal-entries|finance|bank-accounts)(\/|$)/.test(path)) return ['accounts'];
  const direct = groups.find(group => resources[group].some(p => path === p || path.startsWith(p + '/')));
  if (direct === 'departments') return [direct, 'designations', 'employees'];
  if (direct === 'designations' || direct === 'branches') return [direct, 'employees'];
  if (direct === 'categories' || direct === 'brands' || direct === 'units' || direct === 'warehouses') return [direct, 'products'];
  if (direct === 'customer-departments' || direct === 'customer-segments') return [direct, 'customers'];
  if (direct) return [direct];
  if (/^\/accounts(\/|$)/.test(path)) return ['accounts'];
  if (/^\/(sales|sales-orders|receipts|purchases|purchase-orders|payments-made|inventory|stock|expenses|credit-notes|vendor-credits|payments)(\/|$)/.test(path))
    return ['products', 'vendors', 'customers', 'accounts'];
  return [];
}

export function matchesLookup(key: readonly unknown[], changed: Resource[]) {
  const name = String(key[0]);
  if (name === 'purchases' && key[1] === 'payment-terms') return changed.includes('payment-terms');
  if (name === 'hr' && key[1] === 'employees') return changed.includes('employees');
  if (name === 'hr-masters' || name === 'hr-administrative-hub')
    return changed.some(group => hrGroups.includes(group) || ['cost-centers','branches','roles','employees'].includes(group));
  return changed.some(group => name === group || name.startsWith(group + '-') || name.startsWith(group + '_') ||
    name === 'hr-' + group || (group === 'employees' && name.startsWith('hr-employees')) ||
    (group === 'departments' && name === 'invoice-departments'));
}

type Entry = { group: Resource; expires: number; request: Promise<unknown> };

export class LookupCache {
  private entries = new Map<string, Entry>();
  private scope = '';
  clear() { this.entries.clear(); }
  invalidate(groups: Resource[]) {
    for (const [key, entry] of this.entries) if (groups.includes(entry.group)) this.entries.delete(key);
  }

  async read(scope: string, url: string, key: string, load: () => Promise<any>) {
    const group = lookupResource(url);
    if (!scope || !group) return load();
    if (scope !== this.scope) {
      this.clear();
      this.scope = scope;
    }
    const cached = this.entries.get(key);
    if (cached && cached.expires > Date.now()) return structuredClone(await cached.request);
    if (this.entries.size >= 80) this.entries.delete(this.entries.keys().next().value!);
    const entry = { group, expires: Infinity, request: load() };
    this.entries.set(key, entry);
    try {
      const response = await entry.request;
      const payload = response?.data ?? response;
      const rows = payload?.items ?? payload?.rows ?? payload?.data ?? payload;
      if (response?.success === false || !Array.isArray(rows) || !rows.length || rows.length > 1000) {
        if (this.entries.get(key) === entry) this.entries.delete(key);
      } else {
        entry.expires = Date.now() + (changing.has(group) ? 30_000 : 300_000);
      }
      // ApiClient.unwrap adds compatibility getters. Keep the original response untouched.
      return structuredClone(response);
    } catch (error) {
      if (this.entries.get(key) === entry) this.entries.delete(key);
      throw error;
    }
  }
}

export const lookups = new LookupCache();

// Explicit React Query invalidations (including toolbar refresh) must reach the server.
export function dropLookupForQuery(key: readonly unknown[]) {
  lookups.invalidate(groups.filter(group => matchesLookup(key, [group])));
}
type Listener = (changed: Resource[]) => void;
const listeners = new Set<Listener>();
export function onLookupChange(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function invalidate(changed: Resource[]) {
  lookups.invalidate(changed);
  for (const notify of listeners) notify(changed);
}

// Other tabs receive resource names only, never record contents or credentials.
const channel = typeof window !== 'undefined' && typeof window.BroadcastChannel === 'function'
  ? new window.BroadcastChannel('billzio-lookup-changes') : null;
if (channel) channel.onmessage = ({data}) => {
  if (Array.isArray(data)) invalidate(groups.filter(group => data.includes(group)));
};

export function lookupWritten(url: string) {
  const changed = changedResources(url);
  if (!changed.length) return;
  invalidate(changed);
  channel?.postMessage(changed);
}
