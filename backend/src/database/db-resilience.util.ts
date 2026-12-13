import { Logger, ServiceUnavailableException } from '@nestjs/common';

const TRANSIENT_PRISMA_CODES = new Set(['P1001', 'P1002', 'P2024']);

/**
 * In-process semaphore to bound concurrent heavy queries per company/process
 * on serverless instances with small connection pools.
 */
export class InProcessSemaphore {
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(private readonly maxConcurrent: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

/**
 * Bounded retry with exponential backoff + jitter for READ-ONLY queries only.
 * Retries only on P1001, P1002, P2024. Never use for writes.
 */
export async function retryReadOnlyQuery<T>(
  fn: () => Promise<T>,
  options: { maxRetries?: number; baseDelayMs?: number } = {},
): Promise<T> {
  const maxRetries = options.maxRetries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 100;

  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (!code || !TRANSIENT_PRISMA_CODES.has(code) || attempt >= maxRetries) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 50);
      const delay = baseDelayMs * Math.pow(2, attempt) + jitter;
      attempt++;
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

/**
 * Runs a read/report query inside a short transaction with `SET LOCAL statement_timeout`
 * (PgBouncer transaction-pooler safe).
 */
export async function runWithStatementTimeout<T>(
  prisma: {
    $transaction: <R>(fn: (tx: { $executeRawUnsafe: (q: string) => Promise<unknown> }) => Promise<R>) => Promise<R>;
  },
  timeoutMs: number,
  fn: (tx: unknown) => Promise<T>,
): Promise<T> {
  const safeMs = Math.max(500, Math.min(Number(timeoutMs) || 8000, 30_000));
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '${safeMs}ms'`);
    return fn(tx);
  });
}

/**
 * Maps Prisma connection/pool timeouts to HTTP 503 with retry hint and correlation id.
 */
export function mapDbErrorToHttpException(
  err: unknown,
  correlationId: string,
  logger?: Logger,
): never {
  const code = (err as { code?: string })?.code;
  const message = (err as { message?: string })?.message ?? '';

  if (
    (code && TRANSIENT_PRISMA_CODES.has(code)) ||
    /timeout|ETIMEDOUT|ECONNREFUSED|Can't reach database/i.test(message)
  ) {
    logger?.warn(`Database unavailable/timeout [${correlationId}] code=${code ?? 'unknown'}`);
    throw new ServiceUnavailableException({
      statusCode: 503,
      message: 'Database is temporarily busy. Please retry shortly.',
      retryAfterSeconds: 5,
      correlationId,
    });
  }
  throw err;
}
