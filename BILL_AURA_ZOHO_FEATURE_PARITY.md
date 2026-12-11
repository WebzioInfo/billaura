# BILL AURA — ZOHO BOOKS FEATURE PARITY

| Module | Zoho Books India | BILL AURA | Gap / Classification |
|---|---|---|---|
| **Home / Dashboard** | Receivables, Payables, Cash Flow, Income & Expense, Top Expenses | Implemented in `ExecutiveDashboard.tsx` | **Visual Polish** (`Total Payables`, `Cash Flow`, `Income & Expense` headers & bars) |
| **Sales** | Customers, Quotes, Sales Orders, Invoices, Recurring, Receipts, Credit Notes | All implemented + `@react-pdf/renderer` | **Implemented** (verify live PDF after frontend redeploy) |
| **Purchases** | Vendors, Expenses, POs, Bills, Payments Made, Vendor Credits | All implemented + OCR bill matcher | **Implemented** |
| **Inventory** | Items, Categories, Units, Warehouses, Adjustments, BOM | All implemented | **Minor Bug** (`InventoryAdjustmentsList` hardcoded `page: 1`) |
| **Banking** | Bank/Cash Accounts, Transactions, Reconciliation | Implemented | **Implemented** |
| **Accountant** | Chart of Accounts, Manual Journals, General Ledger | Implemented | **Performance** (`LedgerInquiry` `limit: 2000` unvirtualized) |
| **Reports** | P&L, Balance Sheet, Trial Balance, Cash Flow, GST Reports | Implemented in `ReportsService` | **Implemented** |
| **HR & Payroll** | Separate Zoho People product | Built-in (`hr` module) | **BILL AURA-Exclusive** (preserve) |
