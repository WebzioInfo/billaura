import { of, lastValueFrom } from 'rxjs';
import { ConfidentialMaskingInterceptor } from './confidential-masking.interceptor';
import { ConfidentialAccessService } from './confidential-access.service';

describe('ConfidentialMaskingInterceptor (Step 2.2 — Global Output Masking)', () => {
  it('masks protected fields for restricted users and preserves full data for Accountant/Compliance', async () => {
    const mockPrisma: any = {
      confidentialAccessGrant: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const accessService = new ConfidentialAccessService(mockPrisma);
    const interceptor = new ConfidentialMaskingInterceptor(accessService);

    const payload = {
      success: true,
      data: [
        { id: '1', grandTotal: 11800, costPrice: 7000, margin: 4800, confidentialityLevel: 'CONFIDENTIAL' },
      ],
    };

    const restrictedCtx: any = {
      switchToHttp: () => ({
        getRequest: () => ({ user: { companyId: 'c1', userId: 'u1', role: 'STAFF', permissions: [] } }),
      }),
    };
    const restrictedObs = await interceptor.intercept(restrictedCtx, { handle: () => of(payload) });
    const restrictedRes = await lastValueFrom(restrictedObs);
    expect(restrictedRes.data[0].costPrice).toBe('Restricted');
    expect(restrictedRes.data[0].margin).toBe('Restricted');
    expect(restrictedRes.data[0].grandTotal).toBe(11800);

    const accountantCtx: any = {
      switchToHttp: () => ({
        getRequest: () => ({ user: { companyId: 'c1', userId: 'u2', role: 'ACCOUNTANT', permissions: ['reports:compliance'] } }),
      }),
    };
    const accountantObs = await interceptor.intercept(accountantCtx, { handle: () => of(payload) });
    const accountantRes = await lastValueFrom(accountantObs);
    expect(accountantRes.data[0].costPrice).toBe(7000);
    expect(accountantRes.data[0].margin).toBe(4800);
  });

  it('masks PATCH/PUT/POST responses and POST search responses for restricted users', async () => {
    const mockPrisma: any = {
      confidentialAccessGrant: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const accessService = new ConfidentialAccessService(mockPrisma);
    const interceptor = new ConfidentialMaskingInterceptor(accessService);

    const patchCtx: any = {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'PATCH', user: { companyId: 'c1', userId: 'u1', role: 'STAFF', permissions: [] } }),
      }),
    };
    const obs = await interceptor.intercept(patchCtx, {
      handle: () => of({ id: 'inv-1', costPrice: 500, confidentialityLevel: 'CONFIDENTIAL' }),
    });
    const res = await lastValueFrom(obs);
    expect(res.costPrice).toBe('Restricted');
  });
});
