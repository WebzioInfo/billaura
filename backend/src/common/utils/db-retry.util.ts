const TRANSIENT_PRISMA_CODES = new Set([
  'P1001',
  'P1002',
  'P1008',
  'P1011',
  'P1017',
  'P2024',
  'P2028',
  'P2034',
  'P2037',
]);

export function isTransientDbError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as any;
  if (e.name === 'PrismaClientInitializationError') return true;
  if (typeof e.code === 'string' && TRANSIENT_PRISMA_CODES.has(e.code)) return true;
  if (typeof e.message === 'string' && e.message.includes("Can't reach database server")) {
    return true;
  }
  return false;
}

/**
 * Bounded read-only retry helper (max 1 retry with jittered backoff).
 * Never use for non-idempotent mutations.
 */
export async function withReadRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 1,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= maxRetries || !isTransientDbError(err)) {
        throw err;
      }
      attempt += 1;
      const jitterMs = 150 + Math.floor(Math.random() * 150);
      await new Promise((resolve) => setTimeout(resolve, jitterMs));
    }
  }
}
