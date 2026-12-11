# BILL AURA — TRACEABILITY MATRIX

**Scope:** Database → Prisma → Backend API → Frontend

| Module | Prisma Models | Backend Endpoints | Frontend Routes / Features | Connectivity Status |
|---|---|---|---|---|
| **Sales** | `Invoice`, `InvoiceItem`, `Quotation`, `SalesOrder`, `Receipt`, `ReceiptAllocation` | `invoices.controller.ts`, `quotations.controller.ts`, `receipts.controller.ts` | `InvoicesList`, `QuotationsList`, `SalesOrdersList`, `ReceiptsList`, `CreditNotesList` | **Connected** (debounced search added; live PDF download pending frontend redeploy) |
| **Purchases** | `Purchase`, `PurchaseItem`, `PurchaseOrder`, `Expense`, `BusinessPartner` | `purchases.controller.ts`, `purchase-orders.controller.ts`, `expenses.controller.ts` | `BillsList`, `BillForm`, `PurchaseOrderForm`, `ExpenseForm`, `VendorForm` | **Connected** |
| **Accounting** | `Account`, `JournalEntry`, `JournalLine`, `DocumentSequence` | `accounts.controller.ts`, `journal-entries.controller.ts` | `ChartOfAccounts`, `JournalVouchersList`, `LedgerInquiry` | **Connected** (`LedgerInquiry` fetches `limit: 2000` without virtualization) |
| **Banking** | `BankAccount`, `CashAccount`, `BankTransaction`, `BankStatementLine` | `bank.controller.ts`, `reconciliation.controller.ts` | `BankingDashboard`, `Reconciliation` | **Connected** |
| **Inventory** | `Product`, `Category`, `Unit`, `Warehouse`, `StockLedger`, `BOM` | `products.controller.ts`, `inventory.controller.ts` | `ProductsList`, `InventoryDashboard`, `InventoryAdjustmentsList` | **Connected** (`InventoryAdjustmentsList` hardcodes `page: 1`) |
| **HR & Payroll** | `Employee`, `Department`, `Designation`, `Attendance`, `SalarySlip` | `hr.controller.ts`, `hr-masters.controller.ts` | `PayrollDashboard`, `EmployeeProfilePage`, `AttendanceList` | **Connected** (BILL AURA-exclusive) |
