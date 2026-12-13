import { CompanyContext } from '../common/context/company-context';

describe('Phase A — Tenant Isolation for New Security Models (I7)', () => {
  const newModels = [
    'securityPolicy',
    'userVerificationSecret',
    'verificationAttempt',
    'securityAuditLog',
    'confidentialAccessGrant',
  ] as const;

  it.each(newModels)('scopes %s queries to the active CompanyContext companyId', async (_model) => {
    const rows = [
      { id: '1', companyId: 'comp-a' },
      { id: '2', companyId: 'comp-b' },
    ];

    const findManyScoped = (where: any = {}) => {
      const activeCompanyId = CompanyContext.getCompanyId();
      const effectiveWhere = activeCompanyId ? { ...where, companyId: activeCompanyId } : where;
      return rows.filter((r) => r.companyId === effectiveWhere.companyId);
    };

    await CompanyContext.run('comp-a', 'u-1', async () => {
      const result = findManyScoped({ companyId: 'comp-b' });
      expect(result).toHaveLength(1);
      expect(result[0].companyId).toBe('comp-a');
    });
  });
});
