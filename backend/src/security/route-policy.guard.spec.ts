import { ForbiddenException } from '@nestjs/common';
import { RoutePolicyGuard } from './route-policy.guard';
import { ConfidentialAccessService } from './confidential-access.service';

describe('RoutePolicyGuard (Step 2.2–2.3 — Enforcement Modes)', () => {
  const prevEnv = process.env.CONFIDENTIAL_ENFORCEMENT;

  afterEach(() => {
    process.env.CONFIDENTIAL_ENFORCEMENT = prevEnv;
  });

  const makeCtx = (method: string, path: string, user: any = { userId: 'u1', companyId: 'c1' }) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ method, route: { path }, user, headers: {} }),
      }),
    }) as any;

  it('off mode: allows all requests identically to today', async () => {
    process.env.CONFIDENTIAL_ENFORCEMENT = 'off';
    const guard = new RoutePolicyGuard(new ConfidentialAccessService({} as any));
    await expect(guard.canActivate(makeCtx('GET', '/unmapped/route'))).resolves.toBe(true);
  });

  it('report mode: logs would-be denials without blocking', async () => {
    process.env.CONFIDENTIAL_ENFORCEMENT = 'report';
    const guard = new RoutePolicyGuard(new ConfidentialAccessService({} as any));
    await expect(guard.canActivate(makeCtx('GET', '/unmapped/route'))).resolves.toBe(true);
  });

  it('enforce mode: blocks unmapped routes and allows allowlisted/mapped routes', async () => {
    process.env.CONFIDENTIAL_ENFORCEMENT = 'enforce';
    const guard = new RoutePolicyGuard(new ConfidentialAccessService({} as any));
    await expect(guard.canActivate(makeCtx('GET', '/unmapped/route'))).rejects.toThrow(ForbiddenException);
    await expect(guard.canActivate(makeCtx('POST', '/auth/login'))).resolves.toBe(true);
    await expect(guard.canActivate(makeCtx('POST', '/auth/register'))).resolves.toBe(true);
    await expect(guard.canActivate(makeCtx('POST', '/auth/forgot-password'))).resolves.toBe(true);
    await expect(guard.canActivate(makeCtx('GET', '/sales/invoices', { userId: 'u1', companyId: 'c1', permissions: ['sales:read'] }))).resolves.toBe(true);
    await expect(guard.canActivate(makeCtx('GET', '/sales/invoices', { userId: 'u2', companyId: 'c1', permissions: [] }))).rejects.toThrow(ForbiddenException);
  });

  it('enforce mode: denies tenant ADMIN (with Admin bypass) on /platform/*, /health/database, and /health/system', async () => {
    process.env.CONFIDENTIAL_ENFORCEMENT = 'enforce';
    const guard = new RoutePolicyGuard(new ConfidentialAccessService({} as any));
    const tenantAdmin = { userId: 'u-admin', companyId: 'c1', role: 'ADMIN', globalRole: 'USER' };
    await expect(guard.canActivate(makeCtx('GET', '/platform/companies', tenantAdmin))).rejects.toThrow(ForbiddenException);
    await expect(guard.canActivate(makeCtx('GET', '/health/database', tenantAdmin))).rejects.toThrow(ForbiddenException);
    await expect(guard.canActivate(makeCtx('GET', '/health/system', tenantAdmin))).rejects.toThrow(ForbiddenException);
  });

  it.each(['off', 'report', 'enforce'] as const)(
    '%s mode: platform routes ALWAYS deny tenant ADMIN and non-SUPER_ADMIN',
    async (mode) => {
      process.env.CONFIDENTIAL_ENFORCEMENT = mode;
      const guard = new RoutePolicyGuard(new ConfidentialAccessService({} as any));
      const tenantAdmin = { userId: 'u-admin', companyId: 'c1', role: 'ADMIN', globalRole: 'USER', permissions: ['*'] };
      await expect(guard.canActivate(makeCtx('GET', '/platform/companies', tenantAdmin))).rejects.toThrow(ForbiddenException);
      await expect(guard.canActivate(makeCtx('GET', '/health/database', tenantAdmin))).rejects.toThrow(ForbiddenException);
      await expect(guard.canActivate(makeCtx('GET', '/health/system', tenantAdmin))).rejects.toThrow(ForbiddenException);
    },
  );

  it('enforce mode: accounts controller (/accounts) denies unauthorized role with 403 and allows accounting:read', async () => {
    process.env.CONFIDENTIAL_ENFORCEMENT = 'enforce';
    const guard = new RoutePolicyGuard(new ConfidentialAccessService({} as any));
    const salesOnly = { userId: 'u-sales', companyId: 'c1', role: 'STAFF', permissions: ['sales:read', 'sales:write'] };
    const accountant = { userId: 'u-acc', companyId: 'c1', role: 'ACCOUNTANT', permissions: ['accounting:read', 'accounting:write'] };
    await expect(guard.canActivate(makeCtx('GET', '/accounts', salesOnly))).rejects.toThrow(ForbiddenException);
    await expect(guard.canActivate(makeCtx('GET', '/accounts', accountant))).resolves.toBe(true);
  });

  it('enforce mode: allows tenant ADMIN wildcard permissions without allowing platform access', async () => {
    process.env.CONFIDENTIAL_ENFORCEMENT = 'enforce';
    const guard = new RoutePolicyGuard(new ConfidentialAccessService({} as any));
    const admin = { userId: 'u-admin', companyId: 'c1', role: 'ADMIN', globalRole: 'USER', permissions: ['*'] };
    await expect(guard.canActivate(makeCtx('GET', '/accounts', admin))).resolves.toBe(true);
    await expect(guard.canActivate(makeCtx('GET', '/platform/companies', admin))).rejects.toThrow(ForbiddenException);
  });
});
