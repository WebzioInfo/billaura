import { useMemo, useSyncExternalStore } from 'react';

function subscribe(refresh: () => void) {
  window.addEventListener('storage', refresh);
  window.addEventListener('billzio-drafts-changed', refresh);
  return () => {
    window.removeEventListener('storage', refresh);
    window.removeEventListener('billzio-drafts-changed', refresh);
  };
}

export function saveLocalDrafts(key: string, drafts: unknown[]) {
  localStorage.setItem(key, JSON.stringify(drafts));
  window.dispatchEvent(new Event('billzio-drafts-changed'));
}

export function useLocalDrafts<T>(key: string | null): T[] {
  const raw = useSyncExternalStore(subscribe, () => {
    try {
      return key ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  });
  return useMemo(() => {
    try {
      const parsed = raw && JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [raw]);
}
