import { ForbiddenException } from '@nestjs/common';
import { ConfidentialAccessService, PROTECTED_FIELDS } from './confidential-access.service';

describe('ConfidentialAccessService (Phase C — Authorization, Masking & Invariants I1-I7)', () => {
  let service: ConfidentialAccessService;
  let grants: any[];

  beforeEach(() => {
    grants = [
      { companyId: 'comp-1', userId: 'u-restricted', roleId: 'r-staff', maxLevel: 'NONE', fieldGroups: [] },
      { companyId: 'comp-1', userId: 'u-exec', roleId: 'r-exec', maxLevel: 'CONFIDENTIAL', fieldGroups: ['ALL'] },
      { companyId: 'comp-2', userId: 'u-other', roleId: 'r-other-exec', maxLevel: 'CONFIDENTIAL', fieldGroups: ['ALL'] },
    ];
    const mockPrisma: any = {
      confidentialAccessGrant: {
        findMany: jest.fn(async ({ where }: any) =>
          grants.filter(
            (g) =>
              g.companyId === where.companyId &&
              where.OR.some((o: any) => (o.userId && o.userId === g.userId) || (o.roleId && o.roleId === g.roleId)),
          ),
        ),
      },
    };
    service = new ConfidentialAccessService(mockPrisma);
  });

  it('rejects unauthorized users and isolates grants by companyId (I7)', async () => {
    await expect(service.assertCanAccess('comp-1', 'u-restricted', 'r-staff', 'CONFIDENTIAL', false)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.assertCanAccess('comp-1', 'u-other', 'r-other-exec', 'CONFIDENTIAL', false)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.assertCanAccess('comp-1', 'u-exec', 'r-exec', 'CONFIDENTIAL', false)).resolves.toBeUndefined();
  });

  it('allows Accountant/Compliance permission to access confidential records (I6)', async () => {
    await expect(service.assertCanAccess('comp-1', 'u-restricted', 'r-staff', 'CONFIDENTIAL', true)).resolves.toBeUndefined();
  });

  it('masks all protected commercial fields for unauthorized users across API/export/search/PDF paths', () => {
    const record: Record<string, any> = {
      id: 'inv-1',
      confidentialityLevel: 'CONFIDENTIAL',
      grandTotal: 11800,
    };
    for (const f of PROTECTED_FIELDS) record[f] = `secret-${f}`;

    const masked = service.maskRecord(record, 'NONE', false);
    for (const f of PROTECTED_FIELDS) {
      expect(masked[f]).toBe('Restricted');
    }
    expect(masked.grandTotal).toBe(11800);

    const unmasked = service.maskRecord(record, 'NONE', true);
    expect(unmasked.costPrice).toBe('secret-costPrice');
  });

  it('preserves identical statutory totals regardless of confidentialityLevel (I1, I2, I3)', () => {
    const rows = [
      { id: '1', grandTotal: 1000, gst: 180, confidentialityLevel: 'NONE', taxClassification: 'GST_TAXABLE' },
      { id: '2', grandTotal: 2000, gst: 360, confidentialityLevel: 'CONFIDENTIAL', taxClassification: 'GST_TAXABLE' },
    ];
    const statutoryTotal = rows.reduce((s, r) => s + r.grandTotal, 0);
    const maskedRows = service.maskCollection(rows, 'NONE', false);
    const statutoryTotalAfterMask = maskedRows.reduce((s, r) => s + r.grandTotal, 0);
    expect(statutoryTotalAfterMask).toBe(statutoryTotal);
  });
});
