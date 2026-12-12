import { ForbiddenException } from '@nestjs/common';
import { ConfidentialAccessService } from './confidential-access.service';
import { ConfidentialRecordService } from './confidential-record.service';

describe('ConfidentialRecordService', () => {
  let accessService: ConfidentialAccessService;
  let service: ConfidentialRecordService;
  let mockPrisma: any;
  const originalEnv = process.env.CONFIDENTIAL_ENFORCEMENT;

  beforeEach(() => {
    mockPrisma = {
      confidentialAccessGrant: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    accessService = new ConfidentialAccessService(mockPrisma);
    service = new ConfidentialRecordService(accessService);
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.CONFIDENTIAL_ENFORCEMENT;
    } else {
      process.env.CONFIDENTIAL_ENFORCEMENT = originalEnv;
    }
  });

  describe('Tenant Isolation (I7)', () => {
    it.each(['off', 'report', 'enforce'] as const)(
      'always denies cross-tenant access in %s mode',
      async (mode) => {
        process.env.CONFIDENTIAL_ENFORCEMENT = mode;
        await expect(
          service.assertCanAccess(
            { companyId: 'comp-2', confidentialityLevel: 'NONE' },
            { companyId: 'comp-1', userId: 'u-1', role: 'ACCOUNTANT' },
          ),
        ).rejects.toThrow(ForbiddenException);
      },
    );
  });

  describe('Flag mode: off', () => {
    beforeEach(() => {
      process.env.CONFIDENTIAL_ENFORCEMENT = 'off';
    });

    it('allows access to CONFIDENTIAL record without grants or step-up', async () => {
      await expect(
        service.assertCanAccess(
          { companyId: 'comp-1', confidentialityLevel: 'CONFIDENTIAL' },
          { companyId: 'comp-1', userId: 'u-1' },
          { requireStepUp: true },
        ),
      ).resolves.toBeUndefined();
    });
  });

  describe('Flag mode: report', () => {
    beforeEach(() => {
      process.env.CONFIDENTIAL_ENFORCEMENT = 'report';
    });

    it('logs warning and allows access when user lacks grant', async () => {
      const warnSpy = jest.spyOn((service as any).logger, 'warn').mockImplementation();
      await expect(
        service.assertCanAccess(
          { companyId: 'comp-1', confidentialityLevel: 'CONFIDENTIAL' },
          { companyId: 'comp-1', userId: 'u-1' },
        ),
      ).resolves.toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('[REPORT] Would deny record access'));
    });

    it('logs warning and allows access when step-up is missing', async () => {
      mockPrisma.confidentialAccessGrant.findMany.mockResolvedValue([{ maxLevel: 'CONFIDENTIAL' }]);
      const warnSpy = jest.spyOn((service as any).logger, 'warn').mockImplementation();
      await expect(
        service.assertCanAccess(
          { companyId: 'comp-1', confidentialityLevel: 'CONFIDENTIAL' },
          { companyId: 'comp-1', userId: 'u-1', stepUpVerified: false },
          { requireStepUp: true },
        ),
      ).resolves.toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Step-up authentication required'));
    });
  });

  describe('Flag mode: enforce', () => {
    beforeEach(() => {
      process.env.CONFIDENTIAL_ENFORCEMENT = 'enforce';
    });

    it('allows NONE records for any user in same tenant', async () => {
      await expect(
        service.assertCanAccess(
          { companyId: 'comp-1', confidentialityLevel: 'NONE' },
          { companyId: 'comp-1', userId: 'u-1' },
        ),
      ).resolves.toBeUndefined();
    });

    it('denies RESTRICTED record when user has no grant', async () => {
      await expect(
        service.assertCanAccess(
          { companyId: 'comp-1', confidentialityLevel: 'RESTRICTED' },
          { companyId: 'comp-1', userId: 'u-1' },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows RESTRICTED record when user has RESTRICTED grant', async () => {
      mockPrisma.confidentialAccessGrant.findMany.mockResolvedValue([{ maxLevel: 'RESTRICTED' }]);
      await expect(
        service.assertCanAccess(
          { companyId: 'comp-1', confidentialityLevel: 'RESTRICTED' },
          { companyId: 'comp-1', userId: 'u-1' },
        ),
      ).resolves.toBeUndefined();
    });

    it('denies CONFIDENTIAL record when requireStepUp=true and stepUpVerified=false', async () => {
      mockPrisma.confidentialAccessGrant.findMany.mockResolvedValue([{ maxLevel: 'CONFIDENTIAL' }]);
      await expect(
        service.assertCanAccess(
          { companyId: 'comp-1', confidentialityLevel: 'CONFIDENTIAL' },
          { companyId: 'comp-1', userId: 'u-1', stepUpVerified: false },
          { requireStepUp: true },
        ),
      ).rejects.toThrow('Step-up authentication required');
    });

    it('allows CONFIDENTIAL record when requireStepUp=true and stepUpVerified=true', async () => {
      mockPrisma.confidentialAccessGrant.findMany.mockResolvedValue([{ maxLevel: 'CONFIDENTIAL' }]);
      await expect(
        service.assertCanAccess(
          { companyId: 'comp-1', confidentialityLevel: 'CONFIDENTIAL' },
          { companyId: 'comp-1', userId: 'u-1', stepUpVerified: true },
          { requireStepUp: true },
        ),
      ).resolves.toBeUndefined();
    });

    describe('Accountant / Compliance Bypass Matrix (I6)', () => {
      it.each([
        { label: 'role=ACCOUNTANT', user: { companyId: 'comp-1', userId: 'u-acc', role: 'ACCOUNTANT' } },
        { label: 'permissions includes reports:compliance', user: { companyId: 'comp-1', userId: 'u-comp', permissions: ['reports:compliance'] } },
        { label: 'isAccountant=true', user: { companyId: 'comp-1', userId: 'u-flag', isAccountant: true } },
      ])('bypasses confidential & step-up checks for $label', async ({ user }) => {
        await expect(
          service.assertCanAccess(
            { companyId: 'comp-1', confidentialityLevel: 'CONFIDENTIAL' },
            user,
            { requireStepUp: true },
          ),
        ).resolves.toBeUndefined();
      });
    });
  });
});
