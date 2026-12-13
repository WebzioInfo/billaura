# Audit Baseline — Phase 0

**Branch:** `audit/full-audit` (branched from `main` at `30edf14f`)
**Date:** 2026-12-13

## 1. Git State
- Base commit: `30edf14f chore(release): merge fix/dashboard-resilience into main`
- Working tree at start: clean

## 2. Backend Checks
- **Type-check (`npx tsc --noEmit`)**: PASS (0 errors)
- **Lint (`npm run lint`)**: FAIL — 96 problems (96 errors, 0 warnings)
  - Unused vars/imports, `no-useless-assignment`, `prefer-const`, `no-empty`, `no-useless-escape`, `@typescript-eslint/no-explicit-any` (notably in `UniversalPdfDocument.tsx`)
- **Jest (`npm test -- --passWithNoTests`)**: PASS
  - Test Suites: 54 passed, 54 total
  - Tests: 305 passed, 305 total
  - Time: 35.666 s
- **Build (`npm run build`)**: PASS (`npx prisma generate && npx nest build`, Prisma v6.19.3)

## 3. Frontend Checks
- **Type-check (`npx tsc --noEmit`)**: PASS (0 errors)
- **Lint (`npm run lint`)**: FAIL — 968 problems (880 errors, 88 warnings)
  - Unused vars/imports, `react-hooks/set-state-in-effect`, `no-empty`, `preserve-caught-error`, etc.
- **Build (`npm run build`)**: PASS (`tsc && vite build`, 8406 modules transformed, built in 14.14s)
  - PWA precache: 267 entries (6551.89 KiB)
  - Largest JS chunks:
    - `dist/assets/index-DM0XoY0x.js`: 491.78 kB (gzip: 154.13 kB)
    - `dist/assets/BarChart-CFBmxj8u.js`: 346.66 kB (gzip: 100.68 kB)
    - `dist/assets/xlsx-B0H0mXV-.js`: 328.22 kB (gzip: 106.92 kB)
    - `dist/assets/WorkspaceLayout-CBHS3BSe.js`: 91.29 kB (gzip: 26.65 kB)
    - `dist/assets/schemas-CAqaggnH.js`: 88.73 kB (gzip: 25.31 kB)
    - `dist/assets/ReceiptForm-D-ag63Il.js`: 87.95 kB (gzip: 16.81 kB)
    - `dist/assets/InvoicesList-IZSAhfR-.js`: 87.28 kB (gzip: 21.94 kB)
    - `dist/assets/AttendanceList-C1rjv6Fu.js`: 83.05 kB (gzip: 21.16 kB)
    - `dist/assets/EmployeeProfilePage-ClzEYkR_.js`: 72.14 kB (gzip: 13.71 kB)
    - `dist/assets/DataTable-BlqbIWlB.js`: 67.58 kB (gzip: 17.93 kB)

## 4. Disposable DB Request & Query Baseline
- Pending Phase 1.1–1.2 (disposable test database setup). Will be measured and appended before Phase 6 optimizations.
