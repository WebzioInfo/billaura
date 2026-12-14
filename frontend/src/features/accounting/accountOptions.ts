import apiClient from '@/core/api';

export interface LedgerOption {
  id: string;
  name: string;
  code?: string;
  category: string;
  subCategory?: string;
  balance?: number;
  isGroup?: boolean;
  deletedAt?: string;
}

export async function loadLedgerOptions(fetchPage = (page: number) =>
  apiClient.get<any>('/accounts', { params: { page, limit: 100 } })) {
  const accounts = new Map<string, LedgerOption>();
  for (let page = 1; ; page++) {
    const response = await fetchPage(page);
    const payload = response?.data ?? response;
    const rows: LedgerOption[] = payload?.items ?? payload?.data ?? payload;
    if (!Array.isArray(rows)) throw new Error('Unable to load ledger accounts.');
    for (const row of rows) {
      if (!row.isGroup && !row.deletedAt) accounts.set(row.id, row);
    }
    const pages = response?.meta?.totalPages ?? payload?.meta?.totalPages ?? response?.totalPages ?? payload?.totalPages;
    if (!rows.length || !pages || page >= pages) break;
  }
  return Array.from(accounts.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export const ledgerOptionsQuery = {
  queryKey: ['accounts', 'posting-options'],
  queryFn: () => loadLedgerOptions(),
  staleTime: 0,
  refetchOnMount: 'always' as const,
};
