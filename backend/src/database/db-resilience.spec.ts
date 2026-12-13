import { ServiceUnavailableException } from '@nestjs/common';
import {
  InProcessSemaphore,
  mapDbErrorToHttpException,
  retryReadOnlyQuery,
  runWithStatementTimeout,
} from './db-resilience.util';

describe('DB Resilience Utilities (Steps 3.2, 3.3, 3.5)', () => {
  it('InProcessSemaphore bounds concurrent executions', async () => {
    const sem = new InProcessSemaphore(2);
    let active = 0;
    let maxActive = 0;

    const tasks = Array.from({ length: 6 }, () =>
      sem.run(async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 15));
        active--;
      }),
    );

    await Promise.all(tasks);
    expect(maxActive).toBeLessThanOrEqual(2);
  });

  it('retryReadOnlyQuery retries transient P1001/P2024 and succeeds', async () => {
    let calls = 0;
    const res = await retryReadOnlyQuery(
      async () => {
        calls++;
        if (calls < 2) {
          const err = new Error('Pool timeout') as Error & { code: string };
          err.code = 'P2024';
          throw err;
        }
        return 'ok';
      },
      { maxRetries: 2, baseDelayMs: 5 },
    );

    expect(res).toBe('ok');
    expect(calls).toBe(2);
  });

  it('retryReadOnlyQuery does NOT retry non-transient errors', async () => {
    let calls = 0;
    await expect(
      retryReadOnlyQuery(
        async () => {
          calls++;
          const err = new Error('Unique constraint') as Error & { code: string };
          err.code = 'P2002';
          throw err;
        },
        { maxRetries: 2, baseDelayMs: 5 },
      ),
    ).rejects.toThrow('Unique constraint');
    expect(calls).toBe(1);
  });

  it('runWithStatementTimeout executes SET LOCAL statement_timeout inside transaction', async () => {
    const executed: string[] = [];
    const mockPrisma = {
      $transaction: async <R>(fn: (tx: { $executeRawUnsafe: (q: string) => Promise<unknown> }) => Promise<R>) =>
        fn({
          $executeRawUnsafe: async (q: string) => {
            executed.push(q);
          },
        }),
    };

    const result = await runWithStatementTimeout(mockPrisma, 5000, async () => 'done');
    expect(result).toBe('done');
    expect(executed).toEqual(["SET LOCAL statement_timeout = '5000ms'"]);
  });

  it('mapDbErrorToHttpException maps P2024 to 503 with correlationId', () => {
    const err = new Error('Timed out') as Error & { code: string };
    err.code = 'P2024';
    expect(() => mapDbErrorToHttpException(err, 'corr-123')).toThrow(ServiceUnavailableException);
  });
});
