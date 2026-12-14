import { invoiceSeries } from './invoice-series';

describe('B2B and B2C numbering', () => {
  const now = new Date('2026-12-14T08:00:00Z');
  function setup() {
    const sequences = new Map<string, any>();
    const db = {
      $executeRaw: jest.fn(),
      invoice: { findMany: jest.fn().mockResolvedValue([
        { invoiceNo: 'B2BF/85/26-27' }, { invoiceNo: 'B2CF/8/26-27' },
        { invoiceNo: 'B2BF/900/25-26' }, { invoiceNo: 'B2CF/9/26-27-DELETED' },
      ]) },
      documentSequence: {
        findUnique: jest.fn(({ where }) => sequences.get(where.companyId_documentType.documentType)),
        upsert: jest.fn(({ create }) => sequences.set(create.documentType, create)),
      },
    };
    return { db: db as any, sequences };
  }

  it('previews without writes, repairs a legacy FY prefix and increments independently', async () => {
    const { db, sequences } = setup();
    sequences.set('TAX_INVOICE', { prefix: 'B2BF/85/26-', currentNumber: 27 });
    const next = async (type: 'TAX_INVOICE' | 'RETAIL_INVOICE', mode: 'allocate' | 'preview') =>
      (await invoiceSeries(db, 'biofix', type, mode, undefined, now)).nextNumber;
    expect(await next('TAX_INVOICE', 'preview')).toBe('B2BF/86/26-27');
    expect(db.documentSequence.upsert).not.toHaveBeenCalled();
    expect(await next('TAX_INVOICE', 'allocate')).toBe('B2BF/86/26-27');
    expect(await next('RETAIL_INVOICE', 'allocate')).toBe('B2CF/10/26-27');
    expect(await next('TAX_INVOICE', 'allocate')).toBe('B2BF/87/26-27');
    expect(sequences.get('RETAIL_INVOICE').currentNumber).toBe(10);
    expect(db.invoice.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId: 'biofix', invoiceNo: { startsWith: 'B2BF/' } },
    }));
  });

  it('keeps padding and suffix, rejects identical formats, resets in April', async () => {
    const { db } = setup();
    const rules = { prefix: 'BZ-', suffix: '/{FY}', padding: 4, currentNumber: 33, resetLogic: 'FINANCIAL_YEAR' };
    await invoiceSeries(db, 'biofix', 'RETAIL_INVOICE', 'configure', rules, now);
    await expect(invoiceSeries(db, 'biofix', 'TAX_INVOICE', 'configure', rules, now)).rejects.toThrow('different prefix');
    expect((await invoiceSeries(db, 'biofix', 'RETAIL_INVOICE', 'allocate', undefined, now)).nextNumber).toBe('BZ-0034/26-27');
    const april = new Date('2027-04-01T00:00:00Z');
    expect((await invoiceSeries(db, 'biofix', 'RETAIL_INVOICE', 'preview', undefined, april)).nextNumber).toBe('BZ-0001/27-28');
  });
});
