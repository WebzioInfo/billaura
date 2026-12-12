import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SecurityModule } from './security.module';
import { PrismaService } from '../database/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

describe('SecurityModule Supertest E2E (Real Guards + Mocked Prisma)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const mockPrisma: any = {
      securityPolicy: { findFirst: jest.fn().mockResolvedValue(null) },
      userVerificationSecret: { findFirst: jest.fn().mockResolvedValue(null), upsert: jest.fn().mockResolvedValue({}) },
      verificationAttempt: { create: jest.fn().mockResolvedValue({}) },
      securityAuditLog: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]), create: jest.fn().mockResolvedValue({}) },
      confidentialAccessGrant: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [SecurityModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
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
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated requests to /security/policy', async () => {
    await request(app.getHttpServer()).get('/security/policy').expect(403);
  });

  it('allows authenticated requests to /security/policy and /security/audit-logs/verify', async () => {
    await request(app.getHttpServer())
      .get('/security/policy')
      .set('Authorization', 'Bearer test')
      .set('x-company-id', 'comp-1')
      .expect(200);

    const res = await request(app.getHttpServer())
      .get('/security/audit-logs/verify')
      .set('Authorization', 'Bearer test')
      .set('x-company-id', 'comp-1')
      .expect(200);
    expect(res.body.valid).toBe(true);
  });
});
