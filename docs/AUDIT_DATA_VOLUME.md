# Audit Data Volume — STATIC Baseline (Step 1.2)

> **Status**: **STATIC** (Measured baseline **NOT RUN** — `TEST_DATABASE_URL`, `TEST_DB_ALLOWED_HOST`, and `CONFIRM_DEMO_TENANT_PROJECT_REF` are not set, and Docker is not installed on this machine).

## 1. Unbounded `findMany` / Dropdown / List Call Sites (Static Scan)
The following services contain `findMany(` calls that are candidates for pagination (`take`/`skip` or keyset cursor), `select` column trimming, or async search capping (max 20–50):
- `accounting/accounts.service.ts` (lines 83, 166, 172, 180, 230, 293, 375, 456, 585, 595, 601, 1107, 1143, 1207, 1264, 1273, 1354)
- `accounting/bank-accounts.service.ts` (lines 12, 70, 93, 96)
- `accounting/capital.service.ts:61`
- `accounting/cost-centers.service.ts:31`
- `accounting/fixed-assets.service.ts:12`
- `accounting/journal-entries.service.ts` (lines 67, 91)
- `accounting/projects.service.ts:12`
- `audit-logs/audit-logs.service.ts:28`
- `backup/backup.service.ts` (lines 39, 126, 131, 137)
- `branches/branches.service.ts:37`
- `commissions/commissions.service.ts` (lines 29, 37, 99)
- `common/lookup.service.ts` (lines 28, 107)

## 2. Measured Baseline (Pending Disposable DB)
To be populated once `$env:TEST_DATABASE_URL` and `$env:TEST_DB_ALLOWED_HOST` are configured.
