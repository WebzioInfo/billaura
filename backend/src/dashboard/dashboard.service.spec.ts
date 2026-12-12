import { DashboardService } from './dashboard.service';
import { CompanyContext } from '../common/context/company-context';

describe('DashboardService (Resilience, Batching, Retry & Cache)', () => {
  let service: DashboardService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      company: { findFirst: jest.fn().mockResolvedValue({ companyName: 'Test Co' }) },
      invoice: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { grandTotal: 1000, totalTaxAmount: 180 } }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      receipt: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 500 } }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      transactionPayment: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 200 } }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      expense: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { totalAmount: 300 } }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      purchase: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { totalTaxAmount: 90 } }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      businessPartner: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        aggregate: jest.fn().mockResolvedValue({ _sum: { receivableBalance: 0, payableBalance: 0 } }),
      },
      account: { findMany: jest.fn().mockResolvedValue([]) },
      product: { findMany: jest.fn().mockResolvedValue([]) },
      journalEntry: { count: jest.fn().mockResolvedValue(0) },
      expenseCategory: { findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    service = new DashboardService(mockPrisma);
  });

  describe('runSettledBatched', () => {
    it('retries transient P1001 errors and succeeds without failing other cards', async () => {
      let attempts = 0;
      const { results, errors } = await service.runSettledBatched([
        {
          key: 'sales',
          fn: async () => {
            attempts += 1;
            if (attempts === 1) {
              const err: any = new Error("Can't reach database server at `pooled.db.prisma.io:5432`");
              err.code = 'P1001';
              throw err;
            }
            return 12500;
          },
        },
        {
          key: 'expenses',
          fn: async () => 4000,
        },
      ]);

      expect(attempts).toBe(2);
      expect(errors).toEqual({});
      expect(results.sales).toBe(12500);
      expect(results.expenses).toBe(4000);
    });

    it('records error in errors map and never silently returns 0 when a card fails permanently', async () => {
      const { results, errors } = await service.runSettledBatched([
        {
          key: 'failingCard',
          fn: async () => {
            const err: any = new Error("Can't reach database server at `pooled.db.prisma.io:5432`");
            err.code = 'P1001';
            throw err;
          },
        },
        {
          key: 'healthyCard',
          fn: async () => 999,
        },
      ]);

      expect(results.failingCard).toBeUndefined();
      expect(errors.failingCard).toContain("Can't reach database server");
      expect(results.healthyCard).toBe(999);
    });

    it('limits concurrency to max 4 tasks per batch', async () => {
      let active = 0;
      let maxActive = 0;
      const tasks = Array.from({ length: 10 }, (_, i) => ({
        key: `task-${i}`,
        fn: async () => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          await new Promise((r) => setTimeout(r, 10));
          active -= 1;
          return i;
        },
      }));

      const { results, errors } = await service.runSettledBatched(tasks, 4);
      expect(maxActive).toBeLessThanOrEqual(4);
      expect(Object.keys(errors)).toHaveLength(0);
      expect(Object.keys(results)).toHaveLength(10);
    });
  });

  describe('Cross-tenant cache isolation', () => {
    it('never serves cached data from one companyId to another', async () => {
      await CompanyContext.run('comp-1', 'u-1', async () => {
        mockPrisma.company.findFirst.mockResolvedValueOnce({ companyName: 'Company One' });
        const res1 = await service.getSummary('this_month');
        expect(res1.company.name).toBe('Company One');
      });

      await CompanyContext.run('comp-2', 'u-1', async () => {
        mockPrisma.company.findFirst.mockResolvedValueOnce({ companyName: 'Company Two' });
        const res2 = await service.getSummary('this_month');
        expect(res2.company.name).toBe('Company Two');
      });
    });

    it('invalidates cache only for the specified companyId', async () => {
      await CompanyContext.run('comp-1', 'u-1', async () => {
        await service.getSummary('this_month');
      });
      await CompanyContext.run('comp-2', 'u-1', async () => {
        await service.getSummary('this_month');
      });

      service.invalidateCompanyCache('comp-1');
      // comp-1 cache cleared, comp-2 cache still intact
      expect((service as any).cache.size).toBe(1);
    });
  });
});
