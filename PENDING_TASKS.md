# BILL AURA — PENDING TASKS

1. **Frontend Vercel Redeploy:** Redeploy the `frontend` Vercel project so the updated `.env.production` (`https://billauraapi.webziotech.in`) is served in production.
2. **Live Authenticated PDF Verification:** Test `GET https://billauraapi.webziotech.in/api/sales/invoices/:id/pdf` with an authenticated production session to confirm `HTTP 200`, `Content-Type: application/pdf`, and `%PDF-` signature.
3. **Remaining Backend N+1 Loops:** Batch-fetch lookups in `invoices.service.ts`, `receipts.service.ts`, `purchases.service.ts`, `purchase-payments.service.ts`, and `accounting-engine.service.ts`.
