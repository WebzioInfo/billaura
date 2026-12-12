import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { SecurityController } from './security.controller';
import { SecurityService } from './security.service';
import { StepUpGuard } from './step-up.guard';
import { ConfidentialAccessService } from './confidential-access.service';
import { ConfidentialAccessGuard } from './confidential-access.guard';
import { ConfidentialMaskingInterceptor } from './confidential-masking.interceptor';
import { PrismaService } from '../database/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

describe('SecurityModule HTTP E2E (Real Nest App + Real Guards + Mocked Prisma)', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    const mockPrisma: any = {
      securityPolicy: { findFirst: jest.fn().mockResolvedValue(null) },
      userVerificationSecret: { findFirst: jest.fn().mockResolvedValue(null), upsert: jest.fn().mockResolvedValue({}) },
      verificationAttempt: { create: jest.fn().mockResolvedValue({}) },
      securityAuditLog: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]), create: jest.fn().mockResolvedValue({}) },
      confidentialAccessGrant: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [SecurityController],
      providers: [
        SecurityService,
        StepUpGuard,
        ConfidentialAccessService,
        ConfidentialAccessGuard,
        ConfidentialMaskingInterceptor,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: new JwtService({ secret: 'test-e2e-secret' }) },
        { provide: APP_GUARD, useExisting: StepUpGuard },
        { provide: APP_GUARD, useExisting: ConfidentialAccessGuard },
        { provide: APP_INTERCEPTOR, useExisting: ConfidentialMaskingInterceptor },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: any) => {
          const req = ctx.switchToHttp().getRequest();
          if (!req.headers['authorization']) return false;
          req.user = { userId: 'u-1', companyId: req.headers['x-company-id'] || 'comp-1', role: 'ADMIN', permissions: ['reports:compliance'] };
          return true;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    await app.listen(0);
    baseUrl = await app.getUrl();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('rejects unauthenticated requests to /security/policy', async () => {
    const res = await fetch(`${baseUrl}/security/policy`);
    expect(res.status).toBe(403);
  });

  it('allows authenticated requests to /security/policy and /security/audit-logs/verify', async () => {
    const policyRes = await fetch(`${baseUrl}/security/policy`, {
      headers: { Authorization: 'Bearer test', 'x-company-id': 'comp-1' },
    });
    expect(policyRes.status).toBe(200);

    const verifyRes = await fetch(`${baseUrl}/security/audit-logs/verify`, {
      headers: { Authorization: 'Bearer test', 'x-company-id': 'comp-1' },
    });
    expect(verifyRes.status).toBe(200);
    const body = await verifyRes.json();
    expect(body.valid).toBe(true);
  });
});
