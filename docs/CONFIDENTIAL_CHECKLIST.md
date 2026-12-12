# Confidential Data & Access Control — Master Checklist

**Progress: done 5/12**

- [x] **Step 1**: Create `docs/CONFIDENTIAL_CHECKLIST.md` and `.agents/rules/confidential-data-rules.md`
- [x] **Step 2.1**: Create `backend/src/security/route-policy.ts` mapping all 417 routes
- [x] **Step 2.2–2.3**: Create `RoutePolicyGuard` with `CONFIDENTIAL_ENFORCEMENT=off|report|enforce` (default `off`) + tests for all 3 modes
- [x] **Step 2.4–2.5**: Update `route-guard-coverage.spec.ts` to validate `ROUTE_POLICY` + remove no-op `@RequireConfidentialAccess("NONE")`
- [ ] **Step 3**: Central `ConfidentialRecordService.assertCanAccess(record)` + step-up + bypass matrix tests in all 3 flag modes
- [ ] **Step 4.1**: `validateTaxClassification` on create & update in invoices, sales returns, quotations, purchases, bills, expenses + reclassification
- [ ] **Step 4.2**: Replace hard deletes of posted financial records with cancel/reverse/credit-note + `.delete/.deleteMany/$executeRaw` guard test
- [ ] **Step 4.3**: `SecurityAuditLog` transaction & rollback tests for every sensitive action
- [ ] **Step 5**: Frontend Vitest + Testing Library, selectors, Axios step-up interceptor, cache clearing, unclassified UI
- [ ] **Step 6.1–6.2**: Invariant I1–I7 sensitivity proof (scratch copy red/green) + leak audit
- [ ] **Step 6.3–6.4**: Performance (p95/query counts + `CONCURRENTLY` index SQL) + lint cleanup
- [ ] **Step 6.5**: Final 27-module audit matrix, runbook, env docs, and final verification
