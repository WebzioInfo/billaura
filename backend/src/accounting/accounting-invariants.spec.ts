import { BadRequestException } from '@nestjs/common';
import { AccountingEngineService } from './accounting-engine.service';

describe('AccountingEngineService Double-Entry Invariants (Phase 0)', () => {
  it('rejects unbalanced journal entries where totalDebit !== totalCredit', async () => {
    const mockPrisma: any = {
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
});
