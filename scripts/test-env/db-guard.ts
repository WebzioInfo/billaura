import { URL } from 'url';

export interface DbGuardOptions {
  /** Set true only in the seed script when initializing an empty DB */
  allowEmptyDb?: boolean;
}

/**
 * Mandatory database safety guard for all disposable test-env scripts and e2e tests.
 * Refuses to run unless:
 *  1. TEST_DATABASE_URL is set and valid.
 *  2. Host does NOT contain 'db.prisma.io'.
 *  3. TEST_DB_ALLOWED_HOST is set and the URL host matches an entry in it.
 */
export function assertDisposableTestDbUrl(rawUrl?: string): {
  url: string;
  host: string;
  database: string;
} {
  const url = (rawUrl ?? process.env.TEST_DATABASE_URL ?? '').trim();
  if (!url) {
    throw new Error(
      '[DB-GUARD] BLOCKED: TEST_DATABASE_URL is not set. Never connect to production or dev databases.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('[DB-GUARD] BLOCKED: TEST_DATABASE_URL is not a valid URL.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    throw new Error('[DB-GUARD] BLOCKED: TEST_DATABASE_URL has no hostname.');
  }

  if (host.includes('db.prisma.io')) {
    throw new Error(
      `[DB-GUARD] BLOCKED: Host "${host}" contains "db.prisma.io", which is strictly forbidden.`,
    );
  }

  const allowedRaw = (process.env.TEST_DB_ALLOWED_HOST ?? '').trim();
  if (!allowedRaw) {
    throw new Error(
      '[DB-GUARD] BLOCKED: TEST_DB_ALLOWED_HOST is not set. Explicitly allowlist the disposable test host.',
    );
  }

  const allowedHosts = allowedRaw
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  if (!allowedHosts.includes(host)) {
    throw new Error(
      `[DB-GUARD] BLOCKED: Host "${host}" is not in TEST_DB_ALLOWED_HOST (${allowedHosts.join(', ')}).`,
    );
  }

  const database = parsed.pathname.replace(/^\//, '') || 'unknown';
  return { url, host, database };
}

/**
 * Verifies that the connected database is either empty (when allowEmptyDb=true)
 * or contains the synthetic seed marker `_test_env_marker`.
 * Refuses to run if non-synthetic data is detected.
 */
export async function assertSyntheticDatabase(
  prisma: {
    $queryRawUnsafe: <T = unknown>(query: string, ...values: unknown[]) => Promise<T>;
  },
  options: DbGuardOptions = {},
): Promise<void> {
  assertDisposableTestDbUrl();

  const markerExists = await prisma.$queryRawUnsafe<Array<{ exists: boolean }>>(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = '_test_env_marker'
    ) AS "exists"`,
  );

  if (markerExists[0]?.exists) {
    const rows = await prisma.$queryRawUnsafe<Array<{ marker_key: string }>>(
      `SELECT marker_key FROM "_test_env_marker" WHERE marker_key = 'SYNTHETIC_TEST_DB_V1' LIMIT 1`,
    );
    if (rows.length > 0) {
      return;
    }
    throw new Error(
      '[DB-GUARD] BLOCKED: _test_env_marker table exists without SYNTHETIC_TEST_DB_V1 row.',
    );
  }

  if (!options.allowEmptyDb) {
    throw new Error(
      '[DB-GUARD] BLOCKED: Database does not have _test_env_marker. Run the synthetic seed first.',
    );
  }

  const companiesExists = await prisma.$queryRawUnsafe<Array<{ exists: boolean }>>(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'companies'
    ) AS "exists"`,
  );

  if (companiesExists[0]?.exists) {
    const countRows = await prisma.$queryRawUnsafe<Array<{ cnt: bigint | number }>>(
      `SELECT COUNT(*) AS cnt FROM "companies"`,
    );
    const cnt = Number(countRows[0]?.cnt ?? 0);
    if (cnt > 0) {
      throw new Error(
        `[DB-GUARD] BLOCKED: Database already has ${cnt} companies without _test_env_marker. Refusing to touch non-synthetic data.`,
      );
    }
  }
}
