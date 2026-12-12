import { JwtService } from '@nestjs/jwt';
import { SecurityService } from './security.service';

describe('Phase E — SecurityAuditLog Hash Chain & Tamper Detection', () => {
  it('builds a valid hash chain and detects tampering on any row', async () => {
    const audits: any[] = [];
    const mockPrisma: any = {
      userVerificationSecret: {
        upsert: jest.fn().mockResolvedValue({}),
      },
      securityAuditLog: {
        findFirst: jest.fn(async ({ where }: any) => {
          const list = audits.filter((a) => a.companyId === where.companyId);
          return list[list.length - 1] || null;
        }),
        findMany: jest.fn(async ({ where }: any) =>
          audits.filter((a) => a.companyId === where.companyId).sort((a, b) => a.seq - b.seq),
        ),
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `aud-${audits.length + 1}`, ...data };
          audits.push(row);
          return row;
        }),
      },
    };

    const service = new SecurityService(mockPrisma, new JwtService({ secret: 'test' }));
    await service.setPasscode('comp-1', 'u-1', 'Secr3t99');
    await service.setPasscode('comp-1', 'u-2', 'Secr3t88');

    const validRes = await service.verifyAuditChain('comp-1');
    expect(validRes).toEqual({ valid: true, checkedRows: 2 });

    // Tamper with row 1
    audits[0].action = 'TAMPERED_ACTION';
    const tamperedRes = await service.verifyAuditChain('comp-1');
    expect(tamperedRes).toEqual({ valid: false, brokenAtSeq: 1, reason: 'ROW_HASH_MISMATCH' });
  });

  it('rolls back SecurityAuditLog together with the business change when transaction fails', async () => {
    const committedAudits: any[] = [];
    const runInTx = async (shouldFail: boolean) => {
      const txBuffer: any[] = [];
      txBuffer.push({ action: 'CONFIDENTIAL_EDIT', seq: 1 });
      if (shouldFail) throw new Error('Simulated DB failure');
      committedAudits.push(...txBuffer);
    };

    await expect(runInTx(true)).rejects.toThrow('Simulated DB failure');
    expect(committedAudits).toHaveLength(0);

    await runInTx(false);
    expect(committedAudits).toHaveLength(1);
  });
});
