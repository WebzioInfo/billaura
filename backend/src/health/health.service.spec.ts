import { HealthService } from './health.service';

describe('HealthService confidential schema readiness', () => {
  const makeService = (rows: unknown[] = []) => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue(rows) } as any;
    const storage = { fileExists: jest.fn().mockResolvedValue(true) } as any;
    const config = { get: jest.fn().mockReturnValue('test') } as any;
    const schedulerRegistry = { getCronJobs: jest.fn().mockReturnValue(new Map()) } as any;
    return { service: new HealthService(prisma, storage, config, schedulerRegistry), prisma };
  };

  it('reports missing confidential migration objects without mutating the database', async () => {
    const { service, prisma } = makeService([]);

    await expect(service.checkConfidentialSchemaReadiness()).resolves.toMatchObject({
      status: 'down',
      missing: expect.arrayContaining(['invoices.confidentialityLevel', 'security_policies']),
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('reports ready when all migration objects are present', async () => {
    const rows = [
      ...['business_partners.confidentialityLevel', 'products.confidentialityLevel', 'invoices.confidentialityLevel', 'invoices.taxClassification', 'purchases.confidentialityLevel', 'purchases.taxClassification', 'expenses.confidentialityLevel', 'expenses.taxClassification', 'journal_entries.confidentialityLevel'].map((name) => ({ kind: 'column', name })),
      ...['security_policies', 'user_verification_secrets', 'verification_attempts', 'security_audit_logs', 'confidential_access_grants', 'security_report_denials'].map((name) => ({ kind: 'table', name })),
      ...['ConfidentialityLevel', 'TaxClassification'].map((name) => ({ kind: 'type', name })),
    ];
    const { service } = makeService(rows);

    await expect(service.checkConfidentialSchemaReadiness()).resolves.toEqual({
      status: 'up',
      message: 'Confidential-data schema is ready',
      missing: [],
    });
  });
});
