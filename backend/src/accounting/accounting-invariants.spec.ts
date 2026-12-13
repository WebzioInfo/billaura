import { BadRequestException } from '@nestjs/common';
import { AccountingEngineService } from './accounting-engine.service';

describe('AccountingEngineService Double-Entry Invariants (Phase 0)', () => {
  it('rejects unbalanced journal entries where totalDebit !== totalCredit', async () => {
    const mockPrisma: any = {
      journalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      account: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'acc-1', name: 'Cash', isGroup: false, nature: 'DEBIT' },
          { id: 'acc-2', name: 'Sales', isGroup: false, nature: 'CREDIT' },
        ]),
      },
    };
    const engine = new AccountingEngineService(mockPrisma);

    await expect(
      engine.postTransaction(
        {
          companyId: 'comp-1',
          date: new Date(),
          reference: 'INV-001',
          description: 'Unbalanced test',
          lines: [
            { accountId: 'acc-1', debit: 100, credit: 0 },
            { accountId: 'acc-2', debit: 0, credit: 90 },
          ],
        },
        mockPrisma,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects negative debit or credit amounts', async () => {
    const mockPrisma: any = {
      journalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      account: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'acc-1', name: 'Cash', isGroup: false, nature: 'DEBIT' },
        ]),
      },
    };
    const engine = new AccountingEngineService(mockPrisma);

    await expect(
      engine.postTransaction(
        {
          companyId: 'comp-1',
          date: new Date(),
          reference: 'INV-002',
          description: 'Negative test',
          lines: [{ accountId: 'acc-1', debit: -50, credit: 0 }],
        },
        mockPrisma,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('posts balanced journal entry and preserves trial balance debit === credit', async () => {
    let createdEntry: any = null;
    const mockPrisma: any = {
      account: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'ar-1', name: 'Accounts Receivable', isGroup: false, nature: 'DEBIT' },
          { id: 'sales-1', name: 'Sales', isGroup: false, nature: 'CREDIT' },
        ]),
        update: jest.fn().mockResolvedValue({}),
      },
      financialYear: {
        findFirst: jest.fn().mockResolvedValue({ id: 'fy-1', isClosed: false }),
        create: jest.fn().mockResolvedValue({ id: 'fy-1', isClosed: false }),
      },
      transactionLock: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      bankAccount: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      cashAccount: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      journalEntry: {
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }) => {
          createdEntry = data;
          return { id: 'je-1', ...data };
        }),
      },
    };
    const engine = new AccountingEngineService(mockPrisma);

    await engine.postTransaction(
      {
        companyId: 'comp-1',
        date: new Date(),
        reference: 'INV-100',
        description: 'Balanced invoice',
        lines: [
          { accountId: 'ar-1', debit: 1180, credit: 0 },
          { accountId: 'sales-1', debit: 0, credit: 1180 },
        ],
      },
      mockPrisma,
    );

    expect(mockPrisma.bankAccount.findMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.cashAccount.findMany).toHaveBeenCalledTimes(1);
    const lines = createdEntry.lines.create;
    const totalDebit = lines.reduce((s: number, l: any) => s + Number(l.debit), 0);
    const totalCredit = lines.reduce((s: number, l: any) => s + Number(l.credit), 0);
    expect(totalDebit).toBe(1180);
    expect(totalCredit).toBe(1180);
    expect(totalDebit).toBe(totalCredit);
  });
});
