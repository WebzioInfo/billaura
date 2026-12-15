import { dropLookupForQuery, lookups, matchesLookup, onLookupChange } from '../api/lookupCache';
import { useInternalAccess } from '../../features/security/internalAccess';
import { useSessionStore } from "../../features/auth/stores/sessionStore";
import { QueryClient, onlineManager } from "@tanstack/react-query";
import { useNetworkStore } from "../../store/networkStore";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 30_000,
      networkMode: 'offlineFirst',
    },
    mutations: {
      retry: 0,
      networkMode: 'offlineFirst',
    },
  },
});

queryClient.getQueryCache().subscribe(event => {
  if (event.type === 'updated' && event.action.type === 'invalidate') {
    dropLookupForQuery(event.query.queryKey);
  }
});

onLookupChange(changed => {
  void queryClient.invalidateQueries({ predicate: query => matchesLookup(query.queryKey, changed) });
});

useInternalAccess.subscribe(() => {
  lookups.clear();
});

// Query keys are shared by screens across accounts. Drop cached records on logout or switch.
useSessionStore.subscribe(({ user, permissions }, { user: previous, permissions: oldPermissions }) => {
  if (user?.id !== previous?.id || user?.companyId !== previous?.companyId ||
      user?.tenantId !== previous?.tenantId || user?.role !== previous?.role ||
      user?.globalRole !== previous?.globalRole || permissions.join('|') !== oldPermissions.join('|')) {
    lookups.clear();
    queryClient.clear();
  }
});

// Configure onlineManager to respect both navigator.onLine and our custom isServerUnreachable state
onlineManager.setEventListener((setOnline) => {
  const handleStateChange = () => {
    const { isOffline, isServerUnreachable } = useNetworkStore.getState();
    setOnline(!isOffline && !isServerUnreachable);
  };

  // Subscribe to Zustand store changes
  const unsubscribe = useNetworkStore.subscribe(handleStateChange);
  
  // Also listen to window events directly as a fallback
  window.addEventListener('online', handleStateChange);
  window.addEventListener('offline', handleStateChange);

  return () => {
    unsubscribe();
    window.removeEventListener('online', handleStateChange);
    window.removeEventListener('offline', handleStateChange);
  };
});
