import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

export type InvoiceSeries = 'TAX_INVOICE' | 'RETAIL_INVOICE';
export function isInvoiceSeries(type: string): type is InvoiceSeries {
  return type === 'TAX_INVOICE' || type === 'RETAIL_INVOICE';
}

type Rules = {
  prefix: string;
  suffix: string;
  currentNumber: number;
  resetLogic: string;
  padding: number;
};

function period(date: Date) {
  const local = new Date(date.getTime() + 330 * 60_000);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth() + 1;
  const start = month < 4 ? year - 1 : year;
  return { year, month, fy: String(start).slice(-2) + '-' + String(start + 1).slice(-2) };
}

function expand(value: string, now: Date) {
  const { year, month, fy } = period(now);
  return value.replaceAll('{FY}', fy).replaceAll('{YYYY}', String(year))
    .replaceAll('{YY}', String(year).slice(-2)).replaceAll('{MM}', String(month).padStart(2, '0'));
}

async function readRules(db: Prisma.TransactionClient, companyId: string, documentType: InvoiceSeries, now: Date): Promise<Rules> {
  const saved = await db.documentSequence.findUnique({
    where: { companyId_documentType: { companyId, documentType } },
  });
  const standard = documentType === 'TAX_INVOICE' ? 'B2BF/' : 'B2CF/';
  // The old trailing-digit parser stored e.g. B2BF/85/26- as the prefix and 27 as the counter.
  if (!saved || /^B2[BC]F\/\d+\/\d{2}-$/.test(saved.prefix ?? '')) {
    return { prefix: standard, suffix: '/{FY}', currentNumber: 0, padding: 1, resetLogic: 'FINANCIAL_YEAR' };
  }
  const last = period(saved.lastGeneratedAt);
  const current = period(now);
  const reset = (saved.resetLogic === 'FINANCIAL_YEAR' && last.fy !== current.fy)
    || (saved.resetLogic === 'YEARLY' && last.year !== current.year)
    || (saved.resetLogic === 'MONTHLY' && (last.year !== current.year || last.month !== current.month));
  return {
    prefix: saved.prefix ?? standard, suffix: saved.suffix ?? '', padding: saved.padding,
    currentNumber: reset ? 0 : saved.currentNumber, resetLogic: saved.resetLogic,
  };
}

// Preview and allocation use the same rules, including manual and archived numbers.
export async function invoiceSeries(db: Prisma.TransactionClient, companyId: string, documentType: InvoiceSeries,
  mode: 'preview' | 'allocate' | 'configure', input?: Rules, now = new Date()) {
  if (mode !== 'preview') {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'invoice:' + companyId}, 0))`;
  }
  const rules = await readRules(db, companyId, documentType, now);
  if (mode === 'configure') {
    if (!input || typeof input.prefix !== 'string' || typeof input.suffix !== 'string'
      || !Number.isInteger(input.padding) || input.padding < 1 || input.padding > 12
      || !Number.isInteger(input.currentNumber) || input.currentNumber < 0 || input.currentNumber >= 2147483647
      || !['NEVER', 'YEARLY', 'MONTHLY', 'FINANCIAL_YEAR'].includes(input.resetLogic)) {
      throw new BadRequestException('Invalid invoice numbering settings.');
    }
    Object.assign(rules, { prefix: input.prefix.trim(), suffix: input.suffix.trim(), padding: input.padding,
      resetLogic: input.resetLogic, currentNumber: input.currentNumber });
  }
  const prefix = expand(rules.prefix, now);
  const suffix = expand(rules.suffix, now);
  if (mode === 'configure') {
    const other = await readRules(db, companyId, documentType === 'TAX_INVOICE' ? 'RETAIL_INVOICE' : 'TAX_INVOICE', now);
    if (prefix === expand(other.prefix, now) && suffix === expand(other.suffix, now)) {
      throw new ConflictException('Use a different prefix or suffix for B2B and B2C invoices.');
    }
  }
  const existing = await db.invoice.findMany({
    where: { companyId, invoiceNo: { startsWith: prefix } }, select: { invoiceNo: true },
  });
  for (const row of existing) {
    const number = row.invoiceNo.split('-DELETED')[0];
    if (!number.startsWith(prefix) || !number.endsWith(suffix)) continue;
    const digits = number.slice(prefix.length, number.length - suffix.length);
    if (/^\d+$/.test(digits)) rules.currentNumber = Math.max(rules.currentNumber, Number(digits));
  }
  if (rules.currentNumber >= 2147483647) throw new ConflictException('Invoice series exhausted. Choose a new prefix.');
  const next = rules.currentNumber + 1;
  const nextNumber = prefix + String(next).padStart(rules.padding, '0') + suffix;
  if (mode !== 'preview') {
    const data = { ...rules, currentNumber: mode === 'allocate' ? next : rules.currentNumber,
      sequenceType: 'SEQUENTIAL' as const, lastGeneratedAt: now };
    await db.documentSequence.upsert({
      where: { companyId_documentType: { companyId, documentType } },
      create: { companyId, documentType, ...data }, update: data,
    });
  }
  return { ...rules, documentType, sequenceType: 'SEQUENTIAL', nextNumber, resolvedPrefix: prefix, resolvedSuffix: suffix };
}
