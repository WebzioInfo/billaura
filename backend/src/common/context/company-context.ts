import { AsyncLocalStorage } from "async_hooks";

export class CompanyContext {
  private static storage = new AsyncLocalStorage<Map<string, any>>();

  static run(companyId: string | null, userId: string | null, fn: () => void) {
    const store = new Map<string, any>();
    store.set("companyId", companyId);
    store.set("userId", userId);
    return this.storage.run(store, fn);
  }

  static setInternalAccess(unlocked: boolean, entry?: string, reporting = false) {
    const store = this.storage.getStore();
    store?.set('access', { unlocked, entry, reporting });
  }

  static access(): { unlocked: boolean; entry?: string; reporting: boolean } | undefined {
    return this.storage.getStore()?.get('access');
  }

  static withCompleteNumbers<T>(read: () => Promise<T>) {
    const store = this.storage.getStore();
    if (!store) return read();
    const isolated = new Map(store);
    isolated.set('access', { ...this.access(), reporting: true });
    return this.storage.run(isolated, read);
  }

  static getCompanyId(): string | null {
    const store = this.storage.getStore();
    return store ? store.get("companyId") || null : null;
  }

  static getUserId(): string | null {
    const store = this.storage.getStore();
    return store ? store.get("userId") || null : null;
  }
}
