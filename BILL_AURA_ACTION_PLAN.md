# BILL AURA — PRIORITIZED ACTION PLAN

| ID | Priority | Issue | Location | Recommended Fix |
|---|---|---|---|---|
| **P1-1** | **P1 (High)** | Frontend Vercel project still serves old `.env.production` (`billaura-backend.vercel.app`) until redeployed | `frontend/.env.production` | Redeploy `frontend` Vercel project to serve `https://billauraapi.webziotech.in` |
| **P1-2** | **P1 (High)** | Live authenticated `GET /api/sales/invoices/:id/pdf` download not yet tested post-backend deploy | `backend/src/sales/invoices.controller.ts` | Test with authenticated production session & verify `%PDF-` |
| **P2-1** | **P2 (Medium)** | Remaining N+1 `for` loops awaiting `prisma`/`tx` calls | `invoices.service.ts`, `receipts.service.ts`, `purchases.service.ts`, `accounting-engine.service.ts` | Batch-fetch lookups & use `createMany` / `updateMany` |
| **P2-2** | **P2 (Medium)** | `InventoryAdjustmentsList` hardcodes `page: 1` & `LedgerInquiry` loads `limit: 2000` unvirtualized | `frontend/src/features/inventory/`, `accounting/` | Pass `page` param & add pagination/virtualization |
| **P2-3** | **P2 (Medium)** | Remaining Zoho Books UI polish on `Total Payables`, `Cash Flow`, `Table.tsx`, `WorkspaceLayout.tsx` | `frontend/src/` | Align card headers, progress bars, and table density |
| **P3-1** | **P3 (Low)** | Expand Playwright E2E coverage beyond 1 spec file | `tests/` | Add E2E tests for Invoice, Payment, and Tenant Isolation |
