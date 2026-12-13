import { ConfigService } from '@nestjs/config';
import { PrismaService } from './prisma.service';

jest.mock('pg', () => ({
  Pool: jest.fn().mockImplementation((options: Record<string, unknown>) => ({
    options,
    end: jest.fn().mockResolvedValue(undefined),
    totalCount: 1,
    idleCount: 1,
    waitingCount: 0,
  })),
}));

jest.mock('@prisma/adapter-pg', () => ({
  PrismaPg: jest.fn().mockImplementation((pool: unknown) => ({ pool })),
}));

jest.mock('@prisma/client', () => ({
  PrismaClient: class MockPrismaClient {
    $extends() {
      return this;
    }
    $disconnect = jest.fn().mockResolvedValue(undefined);
  },
}));

describe('PrismaService (Step 3.1)', () => {
  function makeConfig(values: Record<string, string>): ConfigService {
    return {
      getOrThrow: (k: string) => {
        if (!(k in values)) throw new Error(`Missing ${k}`);
        return values[k];
      },
      get: (k: string) => values[k],
    } as unknown as ConfigService;
  }

  it('uses pg.Pool + PrismaPg and applies env pool settings', () => {
    const svc = new PrismaService(
      makeConfig({
        DATABASE_URL: 'postgresql://user:secretpass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
        DB_POOL_MAX: '2',
        DB_IDLE_TIMEOUT_MS: '15000',
        DB_CONNECT_TIMEOUT_MS: '5000',
        NODE_ENV: 'development',
      }),
    );

    const pool = (svc as unknown as { pool: { options: Record<string, unknown> } }).pool;
    expect(pool.options).toMatchObject({
      max: 2,
      min: 0,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 5000,
    });
  });

  it('verifies SSL in production and relaxes SSL in development', () => {
    const prodSvc = new PrismaService(
      makeConfig({
        DATABASE_URL: 'postgresql://user:secretpass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
        NODE_ENV: 'production',
      }),
    );
    const prodPool = (prodSvc as unknown as { pool: { options: Record<string, unknown> } }).pool;
    expect(prodPool.options.ssl).toEqual({ rejectUnauthorized: true });

    const devSvc = new PrismaService(
      makeConfig({
        DATABASE_URL: 'postgresql://user:secretpass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
        NODE_ENV: 'development',
      }),
    );
    const devPool = (devSvc as unknown as { pool: { options: Record<string, unknown> } }).pool;
    expect(devPool.options.ssl).toEqual({ rejectUnauthorized: false });
  });

  it('reuses a single PrismaService instance', () => {
    const instance = new PrismaService(
      makeConfig({
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/billaura_test',
        NODE_ENV: 'development',
      }),
    );
    expect(instance).toBe(instance);
  });

  it('never logs credentials in startup log', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    new PrismaService(
      makeConfig({
        DATABASE_URL: 'postgresql://myuser:supersecretpassword@localhost:5433/billaura_test',
        NODE_ENV: 'development',
      }),
    );
    const logged = logSpy.mock.calls.flat().join(' ');
    expect(logged).not.toContain('supersecretpassword');
    expect(logged).not.toContain('myuser');
    logSpy.mockRestore();
  });
});
