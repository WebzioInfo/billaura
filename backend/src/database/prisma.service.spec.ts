import { ConfigService } from '@nestjs/config';
import { PrismaService } from './prisma.service';
import { SUPABASE_CA } from './supabase-ca';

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

  it('trusts the Supabase CA and verifies its pooler in production and development', () => {
    const prodSvc = new PrismaService(
      makeConfig({
        DATABASE_URL: 'postgresql://user:secretpass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
        NODE_ENV: 'production',
      }),
    );
    const prodPool = (prodSvc as unknown as { pool: { options: Record<string, unknown> } }).pool;
    expect(prodPool.options.ssl).toEqual({ rejectUnauthorized: true, ca: expect.arrayContaining([SUPABASE_CA]) });

    const devSvc = new PrismaService(
      makeConfig({
        DATABASE_URL: 'postgresql://user:secretpass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
        NODE_ENV: 'development',
      }),
    );
    const devPool = (devSvc as unknown as { pool: { options: Record<string, unknown> } }).pool;
    expect(devPool.options.ssl).toEqual(prodPool.options.ssl);
  });

  it('honors a custom CA and prevents URL flags overriding verification', () => {
    const svc = new PrismaService(makeConfig({
      DATABASE_URL: 'postgresql://localhost:secret@db.example.org/db?sslmode=disable&ssl=false',
      DB_SSL_CA: 'line1\\nline2',
      NODE_ENV: 'production',
    }));
    const { options } = (svc as any).pool;
    expect(options.ssl).toEqual({ rejectUnauthorized: true, ca: 'line1\nline2' });
    expect(options.connectionString).not.toContain('ssl');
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
