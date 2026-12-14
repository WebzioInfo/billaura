import { apiClient } from './apiClient';

/**
 * Fetches all pages of a paginated master-data endpoint (e.g. /vendors, /products, /customers)
 * and deduplicates by record `id`.
 */
export async function loadAllPaginated<T extends { id: string } = any>(
  endpoint: string,
  params: Record<string, unknown> = {},
  pageSize = 100,
): Promise<T[]> {
  const records = new Map<string, T>();
  for (let page = 1; ; page++) {
    const response: any = await apiClient.get(endpoint, {
      params: { ...params, page, limit: pageSize },
    });
    const payload = response?.data ?? response;
    const rows: T[] = payload?.items ?? payload?.data ?? payload;
    if (!Array.isArray(rows)) {
      throw new Error(`Unable to load records from ${endpoint}.`);
    }
    for (const row of rows) {
      if (row?.id) records.set(row.id, row);
    }
    const pages =
      response?.meta?.totalPages ??
      payload?.meta?.totalPages ??
      response?.totalPages ??
      payload?.totalPages;
    if (!rows.length || !pages || page >= pages) break;
  }
  return Array.from(records.values());
}
