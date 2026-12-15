import { useQuery } from '@tanstack/react-query';
import apiClient, { ensureArray } from '@/core/api';

type Term = { name: string; days: number };

export function usePaymentTerms(selected?: string) {
  const { data = [] } = useQuery({
    queryKey: ['payment-terms'],
    queryFn: async () => {
      const response = await apiClient.get('/lookups/payment-terms');
      return ensureArray<Term>(response).filter(term => term.name && Number.isFinite(term.days));
    },
    staleTime: 300_000,
  });
  // Keep the saved value visible on old documents and while the list is loading.
  if (!selected || data.some(term => term.name === selected)) return data;
  return [...data, { name: selected, days: Number(/^Net (\d+)$/i.exec(selected)?.[1] ?? 0) }];
}
