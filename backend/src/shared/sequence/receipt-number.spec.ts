import { ConflictException } from '@nestjs/common';
import { SequenceService } from './sequence.service';

describe('Receipt numbering', () => {
  const companyId = 'biofix';
  const setup = () => {
    const used = new Set(['RCP-5099']);
    const db = {
      $executeRaw: jest.fn(),
      documentSequence: {
        findMany: jest.fn().mockResolvedValue([{
          id: 'series', documentType: 'RECEIPT', prefix: 'RCP-', padding: 4,
          currentNumber: 5098, sequenceType: 'SEQUENTIAL',
        }]),
        update: jest.fn(),
        create: jest.fn(),
      },
      receipt: {
        findFirst: jest.fn().mockResolvedValue({ id: 'existing' }),
        findMany: jest.fn(({ where }) => {
          expect(where.companyId).toBe(companyId);
          return where.receiptNo.in.filter((n: string) => used.has(n))
            .map((receiptNo: string) => ({ receiptNo }));
        }),
      },
    };
    return { service: new SequenceService(db as any), tx: db as any, used };
  };

  it('skips occupied numbers and rechecks a stale preview at save time', async () => {
    const { service, tx, used } = setup();
    expect(await service.receiptNumber(companyId)).toBe('RCP-5100');
    expect(tx.documentSequence.update).not.toHaveBeenCalled();
    used.add('RCP-5100');
    expect(await service.receiptNumber(companyId, tx)).toBe('RCP-5101');
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(tx.documentSequence.update).toHaveBeenCalledWith({
      where: { id: 'series' }, data: { currentNumber: 5101, lastGeneratedAt: expect.any(Date) },
    });
  });

  it('rejects duplicate manual numbers and preserves unused ones', async () => {
    const { service, tx } = setup();
    await expect(service.receiptNumber(companyId, tx, 'RCP-5099')).rejects.toThrow(ConflictException);
    expect(tx.receipt.findFirst).toHaveBeenCalledWith({
      where: { companyId, receiptNo: 'RCP-5099' }, select: { id: true },
    });
    tx.receipt.findFirst.mockResolvedValue(null);
    expect(await service.receiptNumber(companyId, tx, 'CUSTOM')).toBe('CUSTOM');
    expect(tx.documentSequence.update).not.toHaveBeenCalled();
  });

  it('skips a full batch of imported receipts without consuming a preview', async () => {
    const { service, tx, used } = setup();
    tx.documentSequence.findMany.mockResolvedValue([]);
    for (let n = 1001; n <= 1100; n++) used.add('RCP-' + n);
    expect(await service.receiptNumber(companyId)).toBe('RCP-1101');
    expect(tx.documentSequence.create).not.toHaveBeenCalled();
    expect(await service.receiptNumber(companyId, tx)).toBe('RCP-1101');
    expect(tx.documentSequence.create).toHaveBeenCalledTimes(1);
  });
});
