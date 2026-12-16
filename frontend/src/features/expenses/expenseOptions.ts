import type { LedgerOption } from '../accounting/accountOptions';

type Category = { id: string; name: string; accountId?: string; isActive?: boolean; deletedAt?: string };
export type ExpenseOption = { id: string; accountId: string; categoryId?: string; name: string; code?: string };

const normalize = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
const baseName = (name: string) => normalize(name).replace(/ expenses?$/, '');

export function expenseOptions(accounts: LedgerOption[], categories: Category[], selectedId?: string): ExpenseOption[] {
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
    if (!mappings) {
      options.push({ ...base, id: ledger.id });
      continue;
    }
    // A seeded or imported category ("Rent") and the auto-created ledger
    // category ("Rent Expense") can both point to this same posting account.
    const names = new Map<string, Category>();
    const ledgerName = normalize(ledger.name);
    for (const category of mappings) {
      const key = baseName(category.name) === baseName(ledger.name) ? ledgerName : normalize(category.name);
      const previous = names.get(key);
      // Keep the saved category on edits. For new entries prefer the short alias.
      if (!previous || category.id === selectedId ||
          (previous.id !== selectedId && category.name.trim().length < previous.name.trim().length)) {
        names.set(key, category);
      }
    }
    for (const [key, category] of names) {
      options.push({ ...base, id: category.id, categoryId: category.id,
        name: key === ledgerName ? ledger.name : category.name + ' (' + ledger.name + ')' });
    }
  }
  return options.sort((a, b) => a.name.localeCompare(b.name));
}
