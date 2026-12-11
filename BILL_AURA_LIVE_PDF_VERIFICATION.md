# BILL AURA — LIVE PDF VERIFICATION REPORT

**Date:** 2026-12-11  
**Endpoint:** `GET /api/sales/invoices/:id/pdf`  
**Vercel Deployment:** `dpl_7gL1XikxZmDmsKQTU8jXqEffnUoy` (`nodejs24.x`, region `bom1`)  

---

## 1. Exact Production Exception (From Vercel Backend Logs)
```
requestPath: "/api/sales/invoices/cmxikafco0003lb08p4hglwkl/pdf"
InternalServerErrorException: PDF rendering failed: Cannot find package '@react-pdf/renderer' imported from /var/task/backend/dist/documents/pdf-engine/react-pdf-engine.service.js
```

## 2. Root Cause
In `backend/src/documents/pdf-engine/react-pdf-engine.service.ts`, `loadReactPdf()` used `new Function('specifier', 'return import(specifier)')` to load `@react-pdf/renderer`. Because the module specifier was hidden inside `new Function(...)`, Vercel's Node File Trace (`@vercel/nft`) bundler could not statically detect `@react-pdf/renderer` and omitted it from `/var/task/backend/node_modules` in the serverless deployment.

## 3. Fix Applied
- Updated `backend/src/documents/pdf-engine/react-pdf-engine.service.ts` (`loadReactPdf()`) to include `require.resolve('@react-pdf/renderer/package.json')` so `@vercel/nft` statically traces and bundles `@react-pdf/renderer` into the Vercel serverless function, while preserving `new Function('specifier', 'return import(specifier)')` for CommonJS-to-ESM loading.

## 4. Verification Status
- `backend` `npx tsc --noEmit`: **PASS** (exit code 0).
- **Live Production PDF Download:** **NOT VERIFIED** — **Backend Vercel project must be redeployed** with this fix before testing `GET https://billauraapi.webziotech.in/api/sales/invoices/:id/pdf` in production.
