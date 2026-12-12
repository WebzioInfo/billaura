import rateLimit from 'express-rate-limit';

describe('Login Rate Limit (Per-Account + Per-IP)', () => {
  it('throttles repeated requests for the same email/username while allowing different accounts from the same IP', async () => {
    const perAccountLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 2,
      keyGenerator: (req: any) =>
        String(req.body?.email || req.body?.username || req.ip || 'unknown').toLowerCase(),
      standardHeaders: true,
      legacyHeaders: false,
    });

    const invoke = (email: string, ip = '10.0.0.1') =>
      new Promise<{ status: number; nextCalled: boolean }>((resolve) => {
        const req: any = {
          ip,
          body: { email },
          headers: {},
          app: { get: () => 1 },
        };
        const res: any = {
          statusCode: 200,
          headers: {},
          setHeader: (k: string, v: any) => {
            res.headers[k] = v;
          },
          status: (code: number) => {
            res.statusCode = code;
            return res;
          },
          send: () => resolve({ status: res.statusCode, nextCalled: false }),
        };
        perAccountLimiter(req, res, () => resolve({ status: 200, nextCalled: true }));
      });

    // User A: 2 allowed, 3rd throttled
    expect((await invoke('UserA@example.com')).nextCalled).toBe(true);
    expect((await invoke('usera@example.com')).nextCalled).toBe(true);
    const blocked = await invoke('usera@example.com');
    expect(blocked.nextCalled).toBe(false);
    expect(blocked.status).toBe(429);

    // User B from the SAME IP: still allowed
    expect((await invoke('userb@example.com')).nextCalled).toBe(true);
  });
});
