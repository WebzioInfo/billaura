import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { SecurityService } from './security.service';

describe('SecurityService (Phase B — Step-Up Verification)', () => {
  let service: SecurityService;
  let secrets: any[];
  let attempts: any[];
  let audits: any[];
  let policies: any[];

  beforeEach(() => {
    secrets = [];
    attempts = [];
    audits = [];
    policies = [];

    const mockPrisma: any = {
      securityPolicy: {
        findFirst: jest.fn(async ({ where }: any) => policies.find((p) => p.companyId === where.companyId) || null),
        upsert: jest.fn(async ({ where, create, update }: any) => {
          const existing = policies.find((p) => p.companyId === where.companyId);
          if (existing) {
            Object.assign(existing, update);
            return existing;
          }
          const created = { id: 'pol-1', ...create };
          policies.push(created);
          return created;
        }),
      },
      userVerificationSecret: {
        findFirst: jest.fn(async ({ where }: any) =>
          secrets.find((s) => s.companyId === where.companyId && s.userId === where.userId) || null,
        ),
        upsert: jest.fn(async ({ where, create, update }: any) => {
          const { companyId, userId } = where.companyId_userId;
          const existing = secrets.find((s) => s.companyId === companyId && s.userId === userId);
          if (existing) {
            Object.assign(existing, update);
            return existing;
          }
          const created = { id: `sec-${secrets.length + 1}`, failedCount: 0, lockedUntil: null, ...create };
          secrets.push(created);
          return created;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const existing = secrets.find((s) => s.id === where.id);
          Object.assign(existing, data);
          return existing;
        }),
      },
      verificationAttempt: {
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `att-${attempts.length + 1}`, ...data };
          attempts.push(row);
          return row;
        }),
      },
      securityAuditLog: {
        findFirst: jest.fn(async ({ where }: any) => {
          const filtered = audits.filter((a) => a.companyId === where.companyId);
          return filtered[filtered.length - 1] || null;
        }),
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `aud-${audits.length + 1}`, ...data };
          audits.push(row);
          return row;
        }),
      },
    };

    const jwtService = new JwtService({ secret: 'test-step-up-secret' });
    service = new SecurityService(mockPrisma, jwtService);
  });

  it('requires a shared tenant secret and binds the internal grant to its individual user', async () => {
    await service.setPasscode('c1', 'u2', 'Personal-8921');
    await expect(service.verifyPasscode('c1', 'u2', 'Personal-8921', 'internal-data')).rejects.toThrow();
    await service.setPasscode('c1', 'admin', 'Shared-8921', true);
    const { token } = await service.verifyPasscode('c1', 'u2', 'Shared-8921', 'internal-data');
    await expect(service.validateStepUpToken(token, 'u2', 'c1', 'internal-data')).resolves.toBeTruthy();
    await expect(service.validateStepUpToken(token, 'admin', 'c1', 'internal-data')).rejects.toThrow();
    await expect(service.validateStepUpToken(token, 'u2', 'c2', 'internal-data')).rejects.toThrow();
    await expect(service.verifyPasscode('c2', 'u2', 'Shared-8921', 'internal-data')).rejects.toThrow();
    await service.setPasscode('c1', 'admin', 'Rotated-4832', true);
    await expect(service.validateStepUpToken(token, 'u2', 'c1', 'internal-data')).rejects.toThrow();
  });

  it('enforces passcode strength policy and never returns secretHash', async () => {
    await expect(service.setPasscode('comp-1', 'user-1', '123')).rejects.toThrow(BadRequestException);
    await expect(service.setPasscode('comp-1', 'user-1', 'abcdef')).rejects.toThrow(BadRequestException);
    await expect(service.setPasscode('comp-1', 'user-1', '123456')).rejects.toThrow(BadRequestException);

    const res = await service.setPasscode('comp-1', 'user-1', 'Secr3t99');
    expect(res).toEqual({ configured: true });
    expect(JSON.stringify(res)).not.toContain('Secr3t99');
    expect(secrets[0].secretHash).not.toBe('Secr3t99');
  });

  it('issues scoped step-up JWT and rejects scope mismatch, cross-company, and revoked replay', async () => {
    await service.setPasscode('comp-1', 'user-1', 'Secr3t99');
    const { token } = await service.verifyPasscode('comp-1', 'user-1', 'Secr3t99', 'invoice.edit');

    const payload = await service.validateStepUpToken(token, 'user-1', 'comp-1', 'invoice.edit');
    expect(payload.scope).toBe('invoice.edit');

    await expect(service.validateStepUpToken(token, 'user-1', 'comp-1', 'policy.update')).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(service.validateStepUpToken(token, 'user-1', 'comp-2', 'invoice.edit')).rejects.toThrow(
      UnauthorizedException,
    );

    service.revokeToken(payload.jti);
    await expect(service.validateStepUpToken(token, 'user-1', 'comp-1', 'invoice.edit')).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('locks out user after maxFailedAttempts and logs every failure', async () => {
    await service.setPasscode('comp-1', 'user-1', 'Secr3t99');
    for (let i = 0; i < 5; i++) {
      await expect(service.verifyPasscode('comp-1', 'user-1', 'Wrong123', 'invoice.edit')).rejects.toThrow(
        'Verification failed',
      );
    }
    expect(secrets[0].lockedUntil).toBeInstanceOf(Date);
    expect(attempts.filter((a) => !a.success)).toHaveLength(5);
    expect(audits.some((a) => a.action === 'STEP_UP_VERIFY_FAILED')).toBe(true);

    // Even with correct passcode while locked out, must reject
    await expect(service.verifyPasscode('comp-1', 'user-1', 'Secr3t99', 'invoice.edit')).rejects.toThrow(
      'Verification failed',
    );
  });

  it('supports secure admin-initiated reset flow without returning resetCode in API response', async () => {
    await service.setPasscode('comp-1', 'user-1', 'Secr3t99');
    const res = await service.initiateReset('comp-1', 'user-1', 'admin-1');
    expect(res).toEqual({ initiated: true, expiresInSeconds: 900 });
    expect((res as any).resetCode).toBeUndefined();
  });

  it('pre-hashes passcode with HMAC-SHA256 so >72-byte passcodes are not truncated by bcrypt', async () => {
    const longBase = 'A'.repeat(72) + '1';
    const longOther = 'A'.repeat(72) + '2';
    await service.setPasscode('comp-1', 'user-1', longBase);
    await expect(service.verifyPasscode('comp-1', 'user-1', longOther, 'invoice.edit')).rejects.toThrow(
      'Verification failed',
    );
    const ok = await service.verifyPasscode('comp-1', 'user-1', longBase, 'invoice.edit');
    expect(ok.token).toBeDefined();
  });
});
