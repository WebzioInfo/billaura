# BILL AURA — CHANGELOG

## 2026-12-11 (Branch: `feat/zoho-books-ui-transformation`)
- **UI/UX Primitives & Debouncing:**
  - Aligned `Button.tsx`, `Input.tsx`, and `Select.tsx` to Zoho Books design tokens (`#408DFB`, `34px` height, `4px` radius, `#D1D5DB` borders).
  - Added `useDebounce(..., 400)` to `InvoicesList.tsx`, `CreditNotesList.tsx`, `QuotationsList.tsx`, `ReceiptsList.tsx`, and `SalesOrdersList.tsx`.
- **Production API Domain & PDF Serverless Fix:**
  - Updated `frontend/.env.production` to `https://billauraapi.webziotech.in` / `https://billauraapi.webziotech.in/api` and normalized trailing slashes in `frontend/src/config/env.ts`.
  - Added `require.resolve('@react-pdf/renderer/package.json')` in `backend/src/documents/pdf-engine/react-pdf-engine.service.ts` so `@vercel/nft` bundles `@react-pdf/renderer@4.9.0` into the Vercel serverless function; deployed `billaura-backend` (`dpl_HhsKpUJWAHunsQUxmnES5LdnEgCs`, `GET /api/sales/invoices/:id/pdf` `Cache-Control: no-store`).
- **Performance Optimizations:**
  - Collapsed 48-query 12-month chart loop in `DashboardService.getSummary()` into 4 `DATE_TRUNC('month', "date")` grouped SQL queries.
  - Replaced `while` polling loop in `InvoicesService.getNextInvoiceNumber()` with a single `findMany` + `Set<string>` lookup.
  - Parallelized `ReportsService.generateDepartmentalReport()` (6 queries) and `ReceiptsService.getSummary()` (4 queries) with `Promise.all()`.
  - Created 6 partial indexes concurrently (`accounts`, `invoices`, `journal_entries`, `expenses`, `business_partners`, `bank_transactions` where `deletedAt IS NULL`).
