import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/core/api/apiClient';
import { useSessionStore } from '@/features/auth/stores/sessionStore';

// Keep the cached response identical for invoice details and all settings panels.
// Select the company at read time, including older company-only cache entries.
export function useCompanyProfile() {
  const companyId = useSessionStore(state => state.user?.companyId || state.user?.tenantId);
  return useQuery({
    queryKey: ['company-profile', companyId],
    queryFn: () => apiClient.get('/auth/me'),
    select: response => {
      const profile = response?.data ?? response;
      const company = profile?.company ?? (profile?.id && profile?.companyName ? profile : null);
      return companyId && company?.id !== companyId ? null : company;
    },
  });
}
