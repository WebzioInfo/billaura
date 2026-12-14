import type { LedgerOption } from '../accounting/accountOptions';

type Category = { id: string; name: string; accountId?: string; isActive?: boolean; deletedAt?: string };
export type ExpenseOption = { id: string; accountId: string; categoryId?: string; name: string; code?: string };

export function expenseOptions(accounts: LedgerOption[], categories: Category[]): ExpenseOption[] {
  const linked = new Map<string, Category[]>();
  for (const category of categories) {
    if (!category.accountId || category.isActive === false || category.deletedAt) continue;
    const group = linked.get(category.accountId) ?? [];
    group.push(category);
    linked.set(category.accountId, group);
  }
  const options: ExpenseOption[] = [];
  for (const ledger of accounts) {
    if (ledger.category !== 'EXPENSE' || ledger.isGroup || ledger.deletedAt) continue;
    const base = { accountId: ledger.id, code: ledger.code, name: ledger.name };
    const mappings = linked.get(ledger.id);
    if (!mappings) options.push({ ...base, id: ledger.id });
    else for (const category of mappings) {
      const same = category.name.trim().toLowerCase() === ledger.name.trim().toLowerCase();
      options.push({ ...base, id: category.id, categoryId: category.id,
        name: same ? ledger.name : category.name + ' (' + ledger.name + ')' });
    }
  }
  return options.sort((a, b) => a.name.localeCompare(b.name));
}
