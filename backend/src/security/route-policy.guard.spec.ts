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
    await expect(guard.canActivate(makeCtx('GET', '/sales/invoices'))).resolves.toBe(true);
  });

  it('enforce mode: denies tenant ADMIN (with Admin bypass) on /platform/*, /health/database, and /health/system', async () => {
    process.env.CONFIDENTIAL_ENFORCEMENT = 'enforce';
    const guard = new RoutePolicyGuard(new ConfidentialAccessService({} as any));
    const tenantAdmin = { userId: 'u-admin', companyId: 'c1', role: 'ADMIN', globalRole: 'USER' };
    await expect(guard.canActivate(makeCtx('GET', '/platform/companies', tenantAdmin))).rejects.toThrow(ForbiddenException);
    await expect(guard.canActivate(makeCtx('GET', '/health/database', tenantAdmin))).rejects.toThrow(ForbiddenException);
    await expect(guard.canActivate(makeCtx('GET', '/health/system', tenantAdmin))).rejects.toThrow(ForbiddenException);
  });
});
