import { isTransientDbError, withReadRetry } from './db-retry.util';

describe('db-retry.util', () => {
  it('retries once on transient P1001 error and succeeds', async () => {
    let calls = 0;
    const result = await withReadRetry(async () => {
      calls += 1;
      if (calls === 1) {
        const err: any = new Error("Can't reach database server");
        err.code = 'P1001';
        throw err;
      }
      return 'ok';
    });
    expect(result).toBe('ok');
    expect(calls).toBe(2);
  });

  it('does not retry permanent P1000 authentication error', async () => {
    let calls = 0;
    await expect(
      withReadRetry(async () => {
        calls += 1;
        const err: any = new Error('Authentication failed');
        err.code = 'P1000';
        throw err;
      }),
    ).rejects.toThrow('Authentication failed');
    expect(calls).toBe(1);
    expect(isTransientDbError({ code: 'P1000' })).toBe(false);
  });
});
