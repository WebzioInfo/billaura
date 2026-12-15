import { Prisma } from '@prisma/client';
import { ForbiddenException } from '@nestjs/common';
import { CompanyContext } from '../common/context/company-context';

const protectedModels = new Set(['Invoice', 'Purchase', 'Product', 'Expense', 'BusinessPartner', 'JournalEntry']);
const reads = new Set(['findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany', 'count', 'aggregate', 'groupBy']);

const numbers: Record<string, string> = {
  PurchaseOrder: 'orderNo', SalesOrder: 'orderNo', Quotation: 'quotationNo', Receipt: 'receiptNo',
};

const parents: Record<string, [string, string]> = {
  PurchaseOrderItem: ['order','PurchaseOrder'], SalesOrderItem: ['order','SalesOrder'],
  QuotationItem: ['quotation','Quotation'], ReceiptPayment: ['receipt','Receipt'],
  ReceiptAttachment: ['receipt','Receipt'], ReceiptAudit: ['receipt','Receipt'],
  InvoiceItem: ['invoice', 'Invoice'],
  PurchaseItem: ['purchase', 'Purchase'], PurchaseAttachment: ['purchase', 'Purchase'],
  ExpenseAttachment: ['expense', 'Expense'], ExpenseHistory: ['expense', 'Expense'],
  ExpenseComment: ['expense', 'Expense'], JournalLine: ['journalEntry', 'JournalEntry'],
};

function visibility(model: string): any {
  if (model === 'ReceiptAllocation') {
    return { receipt: { is: visibility('Receipt') }, invoice: { is: visibility('Invoice') } };
  }
  if (model === 'PaymentAllocation') {
    return { AND: [
      { OR: [{ invoiceId: null }, { invoice: { is: visibility('Invoice') } }] },
      { OR: [{ purchaseId: null }, { purchase: { is: visibility('Purchase') } }] },
    ] };
  }
  const parent = parents[model];
  if (parent) {
    const [relation, target] = parent;
    const condition = { [relation]: { is: visibility(target) } };
    return model === 'PurchaseAttachment' ? { OR: [{ purchaseId: null }, condition] } : condition;
  }
  if (numbers[model]) return { NOT: { [numbers[model]]: { startsWith: 'INT-', mode: 'insensitive' } } };
  if (!protectedModels.has(model)) return undefined;
  return {
    confidentialityLevel: { not: 'CONFIDENTIAL' },
    ...(model === 'Invoice' ? { NOT: { invoiceNo: { startsWith: 'INT-', mode: 'insensitive' } } } : {}),
  };
}

// Prisma query extensions don't run again for nested reads.
function scopeRelations(model: string, args: any) {
  const selection = args.select || args.include;
  if (!selection) return;
  const schema = Prisma.dmmf.datamodel.models.find(item => item.name === model);
  for (const field of schema?.fields || []) {
    if (field.kind !== 'object' || !selection[field.name]) continue;
    const filter = visibility(field.type);
    if (field.isList && filter) {
      if (selection[field.name] === true) selection[field.name] = {};
      const nested = selection[field.name];
      nested.where = { AND: [nested.where || {}, filter] };
    }
    const nested = selection[field.name];
    if (nested.select && numbers[field.type]) nested.select[numbers[field.type]] = true;
    if (nested.select && protectedModels.has(field.type)) {
      nested.select.confidentialityLevel = true;
      if (field.type === 'Invoice') nested.select.invoiceNo = true;
    }
    if (typeof nested === 'object') scopeRelations(field.type, nested);
  }
}

export function scopeInternal(model: string, operation: string, args: any) {
  const access = CompanyContext.access();
  if (!access) return;
  const read = reads.has(operation);
  if (read && access.reporting) return;
  if (!access.unlocked) scopeRelations(model, args);
  const filter = visibility(model);
  if (!filter) return;
  const creating = operation.startsWith('create');
  if (!read) {
    const rows = operation === 'upsert' ? [args.create, args.update] : [args.data].flat();
    for (const row of rows) {
      if (!row) continue;
      const marker = row[numbers[model] || 'invoiceNo'];
      if (!access.unlocked && (row.confidentialityLevel !== undefined || /^INT-/i.test(String(marker?.set ?? marker ?? '').trim()))) {
        throw new ForbiddenException('Internal access required');
      }
      const selected = access.entry === model || (access.entry && model === 'JournalEntry');
      const markNew = selected && (creating || row === args.create);
      const legacyNumber = model === 'Invoice' && /^INT-/i.test(row.invoiceNo || '');
      if (access.unlocked && (markNew || legacyNumber)) row.confidentialityLevel = 'CONFIDENTIAL';
    }
  }
  if (access.unlocked || creating) return;
  const where = args.where ??= {};
  where.AND = [where.AND ?? [], filter].flat();
}
