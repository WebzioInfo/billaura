# Route Permission Proposal (2A)

## (a) Route -> Proposed Permission Table
| Route | Proposed Permission | Status |
|---|---|---|
| GET /accounts/tree | accounts:read (NEW) | existing-read |
| GET /accounts/trial-balance | accounts:read (NEW) | existing-read |
| GET /accounts/profit-loss | accounts:read (NEW) | existing-read |
| GET /accounts/balance-sheet | accounts:read (NEW) | existing-read |
| GET /accounts/cash-flow | accounts:read (NEW) | existing-read |
| GET /accounts/lookup | accounts:read (NEW) | existing-read |
| GET /accounts | accounts:read (NEW) | existing-read |
| GET /accounts/:id/inquiry | accounts:read (NEW) | existing-read |
| GET /accounts/:id | accounts:read (NEW) | existing-read |
| POST /accounts | accounts:write (NEW) | needs decision |
| PATCH /accounts/:id | accounts:write (NEW) | needs decision |
| DELETE /accounts/:id | accounts:write (NEW) | needs decision |
| GET /bank-accounts | bank-accounts:read (NEW) | existing-read |
| POST /bank-accounts | bank-accounts:write (NEW) | needs decision |
| GET /capital | capital:read (NEW) | existing-read |
| POST /capital | capital:write (NEW) | needs decision |
| GET /cost-centers | cost-centers:read (NEW) | existing-read |
| GET /cost-centers/:id/dependencies | cost-centers:read (NEW) | existing-read |
| POST /cost-centers/:id/archive | cost-centers:write (NEW) | needs decision |
| POST /cost-centers/:id/restore | cost-centers:write (NEW) | needs decision |
| GET /cost-centers/:id | cost-centers:read (NEW) | existing-read |
| POST /cost-centers | cost-centers:write (NEW) | needs decision |
| PATCH /cost-centers/:id | cost-centers:write (NEW) | needs decision |
| DELETE /cost-centers/:id | cost-centers:write (NEW) | needs decision |
| GET /accounting/fixed-assets | accounting:read (NEW) | existing-read |
| POST /accounting/fixed-assets | accounting:write (NEW) | needs decision |
| GET /journal-entries | journal-entries:read (NEW) | existing-read |
| GET /journal-entries/next-number | journal-entries:read (NEW) | existing-read |
| GET /journal-entries/:id | journal-entries:read (NEW) | existing-read |
| POST /journal-entries | journal-entries:write (NEW) | needs decision |
| DELETE /journal-entries/:id | journal-entries:write (NEW) | needs decision |
| GET /accounting/projects | accounting:read (NEW) | existing-read |
| POST /accounting/projects | accounting:write (NEW) | needs decision |
| GET /audit-logs | reports:compliance (NEW) | existing-read |
| POST /auth/verify-email | auth:write (NEW) | needs decision |
| POST /auth/logout | auth:write (NEW) | needs decision |
| POST /auth/logout-all | auth:write (NEW) | needs decision |
| GET /auth/sessions | auth:read (NEW) | existing-read |
| DELETE /auth/sessions/revoke/:id | auth:write (NEW) | needs decision |
| POST /auth/onboard/business | auth:write (NEW) | needs decision |
| POST /auth/onboard/tax | auth:write (NEW) | needs decision |
| POST /auth/onboard/branch | auth:write (NEW) | needs decision |
| POST /auth/onboard/subscription | auth:write (NEW) | needs decision |
| GET /auth/onboard/status | auth:read (NEW) | existing-read |
| GET /auth/me | auth:read (NEW) | existing-read |
| PATCH /auth/company | auth:write (NEW) | needs decision |
| POST /auth/resend-otp | auth:write (NEW) | needs decision |
| POST /auth/forgot-password | auth:write (NEW) | needs decision |
| POST /auth/verify-reset-otp | auth:write (NEW) | needs decision |
| POST /auth/reset-password | auth:write (NEW) | needs decision |
| POST /backups/request | backups:write (NEW) | needs decision |
| GET /backups/history | backups:read (NEW) | existing-read |
| GET /backups/download/:id | backups:read (NEW) | existing-read |
| GET /branches | branches:read (NEW) | existing-read |
| GET /branches/:id | branches:read (NEW) | existing-read |
| POST /branches | branches:write (NEW) | needs decision |
| PATCH /branches/:id | branches:write (NEW) | needs decision |
| DELETE /branches/:id | branches:write (NEW) | needs decision |
| POST /commissions/rules | commissions:write (NEW) | needs decision |
| GET /commissions/rules | commissions:read (NEW) | existing-read |
| GET /commissions/records | commissions:read (NEW) | existing-read |
| PUT /commissions/records/:id/status | commissions:write (NEW) | needs decision |
| GET /lookup/search | lookup:read (NEW) | existing-read |
| GET /search | search:read (NEW) | existing-read |
| GET /crm/contacts | crm:read (NEW) | existing-read |
| GET /crm/contacts/:id | crm:read (NEW) | existing-read |
| POST /crm/contacts | crm:write (NEW) | needs decision |
| PATCH /crm/contacts/:id | crm:write (NEW) | needs decision |
| DELETE /crm/contacts/:id | crm:write (NEW) | needs decision |
| GET /crm/activities | crm:read (NEW) | existing-read |
| GET /crm/activities/:id | crm:read (NEW) | existing-read |
| POST /crm/activities | crm:write (NEW) | needs decision |
| PATCH /crm/activities/:id | crm:write (NEW) | needs decision |
| DELETE /crm/activities/:id | crm:write (NEW) | needs decision |
| POST /customer-departments | customer-departments:write (NEW) | needs decision |
| GET /customer-departments | customer-departments:read (NEW) | existing-read |
| GET /customer-departments/:id | customer-departments:read (NEW) | existing-read |
| PATCH /customer-departments/:id | customer-departments:write (NEW) | needs decision |
| DELETE /customer-departments/:id | customer-departments:write (NEW) | needs decision |
| POST /customer-segments | customer-segments:write (NEW) | needs decision |
| GET /customer-segments | customer-segments:read (NEW) | existing-read |
| GET /customer-segments/:id | customer-segments:read (NEW) | existing-read |
| PATCH /customer-segments/:id | customer-segments:write (NEW) | needs decision |
| DELETE /customer-segments/:id | customer-segments:write (NEW) | needs decision |
| GET /customers | customers:read (NEW) | existing-read |
| GET /customers/:id | customers:read (NEW) | existing-read |
| GET /customers/:id/ledger | customers:read (NEW) | existing-read |
| GET /customers/:id/analytics | customers:read (NEW) | existing-read |
| GET /customers/:id/history | customers:read (NEW) | existing-read |
| POST /customers | customers:write (NEW) | needs decision |
| PATCH /customers/:id | customers:write (NEW) | needs decision |
| DELETE /customers/:id | customers:write (NEW) | needs decision |
| GET /crm/leads | crm:read (NEW) | existing-read |
| GET /crm/leads/:id | crm:read (NEW) | existing-read |
| POST /crm/leads | crm:write (NEW) | needs decision |
| PATCH /crm/leads/:id | crm:write (NEW) | needs decision |
| DELETE /crm/leads/:id | crm:write (NEW) | needs decision |
| GET /dashboard/summary | dashboard:read (NEW) | existing-read |
| GET /documents/attendance/export | documents:read (NEW) | existing-read |
| POST /documents/table/export | documents:write (NEW) | needs decision |
| POST /documents/standard/export | documents:write (NEW) | needs decision |
| GET /expenses/categories | expenses:read (NEW) | existing-read |
| GET /expenses/categories/:id | expenses:read (NEW) | existing-read |
| POST /expenses/categories | expenses:write (NEW) | needs decision |
| PUT /expenses/categories/:id | expenses:write (NEW) | needs decision |
| DELETE /expenses/categories/:id | expenses:write (NEW) | needs decision |
| GET /expenses | expenses:read (NEW) | existing-read |
| GET /expenses/:id | expenses:read (NEW) | existing-read |
| POST /expenses | expenses:write (NEW) | needs decision |
| PUT /expenses/:id | expenses:write (NEW) | needs decision |
| PUT /expenses/:id/approval | expenses:write (NEW) | needs decision |
| DELETE /expenses/:id | expenses:write (NEW) | needs decision |
| GET /finance/bank/accounts | finance:read (NEW) | existing-read |
| GET /finance/bank/transactions | finance:read (NEW) | existing-read |
| GET /finance/bank/transfers | finance:read (NEW) | existing-read |
| POST /finance/bank/transfers | finance:write (NEW) | needs decision |
| GET /finance/bank/stats | finance:read (NEW) | existing-read |
| POST /finance/bank/accounts | finance:write (NEW) | needs decision |
| PATCH /finance/bank/accounts/:id | finance:write (NEW) | needs decision |
| DELETE /finance/bank/accounts/:id | finance:write (NEW) | needs decision |
| GET /finance/reconciliation/statements | finance:read (NEW) | existing-read |
| GET /finance/reconciliation/statements/:id/lines | finance:read (NEW) | existing-read |
| POST /finance/reconciliation/statements/:id/auto-match | finance:write (NEW) | needs decision |
| GET /health/database | health:read (NEW) | existing-read |
| GET /health/system | health:read (NEW) | existing-read |
| POST /hr-masters/seed | hr-masters:write (NEW) | needs decision |
| GET /hr-masters/departments | hr-masters:read (NEW) | existing-read |
| POST /hr-masters/departments | hr-masters:write (NEW) | needs decision |
| PUT /hr-masters/departments/:id | hr-masters:write (NEW) | needs decision |
| DELETE /hr-masters/departments/:id | hr-masters:write (NEW) | needs decision |
| GET /hr-masters/designations | hr-masters:read (NEW) | existing-read |
| POST /hr-masters/designations | hr-masters:write (NEW) | needs decision |
| PUT /hr-masters/designations/:id | hr-masters:write (NEW) | needs decision |
| DELETE /hr-masters/designations/:id | hr-masters:write (NEW) | needs decision |
| GET /hr-masters/shifts | hr-masters:read (NEW) | existing-read |
| POST /hr-masters/shifts | hr-masters:write (NEW) | needs decision |
| PUT /hr-masters/shifts/:id | hr-masters:write (NEW) | needs decision |
| DELETE /hr-masters/shifts/:id | hr-masters:write (NEW) | needs decision |
| GET /hr-masters/employment-types | hr-masters:read (NEW) | existing-read |
| POST /hr-masters/employment-types | hr-masters:write (NEW) | needs decision |
| PUT /hr-masters/employment-types/:id | hr-masters:write (NEW) | needs decision |
| DELETE /hr-masters/employment-types/:id | hr-masters:write (NEW) | needs decision |
| GET /hr-masters/leave-types | hr-masters:read (NEW) | existing-read |
| POST /hr-masters/leave-types | hr-masters:write (NEW) | needs decision |
| PUT /hr-masters/leave-types/:id | hr-masters:write (NEW) | needs decision |
| DELETE /hr-masters/leave-types/:id | hr-masters:write (NEW) | needs decision |
| GET /hr-masters/salary-components | hr-masters:read (NEW) | existing-read |
| POST /hr-masters/salary-components | hr-masters:write (NEW) | needs decision |
| PUT /hr-masters/salary-components/:id | hr-masters:write (NEW) | needs decision |
| DELETE /hr-masters/salary-components/:id | hr-masters:write (NEW) | needs decision |
| GET /hr-masters/holidays | hr-masters:read (NEW) | existing-read |
| POST /hr-masters/holidays | hr-masters:write (NEW) | needs decision |
| PUT /hr-masters/holidays/:id | hr-masters:write (NEW) | needs decision |
| DELETE /hr-masters/holidays/:id | hr-masters:write (NEW) | needs decision |
| GET /hr-masters/:type/:id/dependencies | hr-masters:read (NEW) | existing-read |
| POST /hr-masters/:type/:id/restore | hr-masters:write (NEW) | needs decision |
| GET /hr/employees | hr:read (NEW) | existing-read |
| GET /hr/employees/:id | hr:read (NEW) | existing-read |
| GET /hr/employees/:id/attendance-calendar | hr:read (NEW) | existing-read |
| POST /hr/employees | hr:write (NEW) | needs decision |
| PUT /hr/employees/:id | hr:write (NEW) | needs decision |
| PATCH /hr/employees/:id | hr:write (NEW) | needs decision |
| DELETE /hr/employees/:id | hr:write (NEW) | needs decision |
| GET /hr/attendances/sheet | hr:read (NEW) | existing-read |
| GET /hr/attendances | hr:read (NEW) | existing-read |
| POST /hr/attendances | hr:write (NEW) | needs decision |
| POST /hr/attendances/bulk | hr:write (NEW) | needs decision |
| POST /hr/attendances/status | hr:write (NEW) | needs decision |
| POST /hr/attendances/correction | hr:write (NEW) | needs decision |
| GET /hr/employees/:id/attendance-analytics | hr:read (NEW) | existing-read |
| GET /hr/salary-slips | hr:read (NEW) | existing-read |
| GET /hr/salary-slips/:id | hr:read (NEW) | existing-read |
| POST /hr/salary-slips/generate | hr:write (NEW) | needs decision |
| PUT /hr/salary-slips/:id | hr:write (NEW) | needs decision |
| POST /hr/salary-slips/:id/lock | hr:write (NEW) | needs decision |
| POST /hr/salary-slips/:id/pay | hr:write (NEW) | needs decision |
| POST /hr/salary-slips/:id/approve | hr:write (NEW) | needs decision |
| DELETE /hr/salary-slips/:id | hr:write (NEW) | needs decision |
| POST /hr/salary-slips/:id/void | hr:write (NEW) | needs decision |
| GET /hr/reports/attendance | hr:read (NEW) | existing-read |
| GET /income-categories | income-categories:read (NEW) | existing-read |
| GET /income-categories/:id | income-categories:read (NEW) | existing-read |
| POST /income-categories | income-categories:write (NEW) | needs decision |
| PATCH /income-categories/:id | income-categories:write (NEW) | needs decision |
| DELETE /income-categories/:id | income-categories:write (NEW) | needs decision |
| GET /other-incomes | other-incomes:read (NEW) | existing-read |
| GET /other-incomes/:id | other-incomes:read (NEW) | existing-read |
| POST /other-incomes | other-incomes:write (NEW) | needs decision |
| PATCH /other-incomes/:id | other-incomes:write (NEW) | needs decision |
| DELETE /other-incomes/:id | other-incomes:write (NEW) | needs decision |
| POST /batches | batches:write (NEW) | needs decision |
| GET /batches | batches:read (NEW) | existing-read |
| GET /batches/:id | batches:read (NEW) | existing-read |
| PATCH /batches/:id | batches:write (NEW) | needs decision |
| DELETE /batches/:id | batches:write (NEW) | needs decision |
| POST /bom | bom:write (NEW) | needs decision |
| GET /bom | bom:read (NEW) | existing-read |
| GET /bom/:id | bom:read (NEW) | existing-read |
| PATCH /bom/:id | bom:write (NEW) | needs decision |
| DELETE /bom/:id | bom:write (NEW) | needs decision |
| GET /inventory/brands | inventory:read (NEW) | existing-read |
| GET /inventory/brands/:id | inventory:read (NEW) | existing-read |
| POST /inventory/brands | inventory:write (NEW) | needs decision |
| PATCH /inventory/brands/:id | inventory:write (NEW) | needs decision |
| DELETE /inventory/brands/:id | inventory:write (NEW) | needs decision |
| POST /inventory/brands/:id/restore | inventory:write (NEW) | needs decision |
| GET /inventory/categories | inventory:read (NEW) | existing-read |
| GET /inventory/categories/:id | inventory:read (NEW) | existing-read |
| POST /inventory/categories | inventory:write (NEW) | needs decision |
| PATCH /inventory/categories/:id | inventory:write (NEW) | needs decision |
| DELETE /inventory/categories/:id | inventory:write (NEW) | needs decision |
| POST /inventory/categories/:id/restore | inventory:write (NEW) | needs decision |
| POST /inventory/adjust | inventory:write (NEW) | needs decision |
| GET /inventory/stocks | inventory:read (NEW) | existing-read |
| GET /inventory/transactions | inventory:read (NEW) | existing-read |
| GET /products | products:read (NEW) | existing-read |
| GET /products/:id | products:read (NEW) | existing-read |
| GET /products/:id/intelligence | products:read (NEW) | existing-read |
| POST /products | products:write (NEW) | needs decision |
| PATCH /products/:id | products:write (NEW) | needs decision |
| PUT /products/:id | products:write (NEW) | needs decision |
| DELETE /products/:id | products:write (NEW) | needs decision |
| POST /serials | serials:write (NEW) | needs decision |
| GET /serials | serials:read (NEW) | existing-read |
| GET /serials/:id | serials:read (NEW) | existing-read |
| PATCH /serials/:id | serials:write (NEW) | needs decision |
| DELETE /serials/:id | serials:write (NEW) | needs decision |
| GET /units | units:read (NEW) | existing-read |
| POST /units | units:write (NEW) | needs decision |
| PATCH /units/:id | units:write (NEW) | needs decision |
| DELETE /units/conversions/:id | units:write (NEW) | needs decision |
| DELETE /units/:id | units:write (NEW) | needs decision |
| GET /units/conversions | units:read (NEW) | existing-read |
| POST /units/conversions | units:write (NEW) | needs decision |
| POST /units/convert | units:write (NEW) | needs decision |
| GET /warehouses | warehouses:read (NEW) | existing-read |
| GET /warehouses/:id | warehouses:read (NEW) | existing-read |
| POST /warehouses | warehouses:write (NEW) | needs decision |
| PATCH /warehouses/:id | warehouses:write (NEW) | needs decision |
| DELETE /warehouses/:id | warehouses:write (NEW) | needs decision |
| GET /ai/insights | ai:read (NEW) | existing-read |
| GET /platform/companies | platform:read (NEW) | existing-read |
| POST /platform/companies/:id/suspend | platform:write (NEW) | needs decision |
| DELETE /platform/companies/:id | platform:write (NEW) | needs decision |
| GET /platform/subscriptions | platform:read (NEW) | existing-read |
| GET /platform/plans | platform:read (NEW) | existing-read |
| POST /platform/plans | platform:write (NEW) | needs decision |
| GET /platform/users | platform:read (NEW) | existing-read |
| PUT /platform/users/:id | platform:write (NEW) | needs decision |
| DELETE /platform/users/:id | platform:write (NEW) | needs decision |
| GET /platform/revenue | platform:read (NEW) | existing-read |
| GET /platform/logs | platform:read (NEW) | existing-read |
| GET /platform/settings | platform:read (NEW) | existing-read |
| POST /platform/settings | platform:write (NEW) | needs decision |
| POST /platform/tenants/provision | platform:write (NEW) | needs decision |
| GET /goods-receipts | goods-receipts:read (NEW) | existing-read |
| GET /goods-receipts/next-number | goods-receipts:read (NEW) | existing-read |
| GET /goods-receipts/:id | goods-receipts:read (NEW) | existing-read |
| POST /goods-receipts | goods-receipts:write (NEW) | needs decision |
| PATCH /goods-receipts/:id | goods-receipts:write (NEW) | needs decision |
| DELETE /goods-receipts/:id | goods-receipts:write (NEW) | needs decision |
| GET /purchase-orders | purchase-orders:read (NEW) | existing-read |
| GET /purchase-orders/next-number | purchase-orders:read (NEW) | existing-read |
| GET /purchase-orders/:id/audit | purchase-orders:read (NEW) | existing-read |
| GET /purchase-orders/:id | purchase-orders:read (NEW) | existing-read |
| POST /purchase-orders | purchase-orders:write (NEW) | needs decision |
| PUT /purchase-orders/:id | purchase-orders:write (NEW) | needs decision |
| PATCH /purchase-orders/:id | purchase-orders:write (NEW) | needs decision |
| PATCH /purchase-orders/:id/status | purchase-orders:write (NEW) | needs decision |
| DELETE /purchase-orders/:id | purchase-orders:write (NEW) | needs decision |
| GET /purchases/payments/next-number | purchases:read (NEW) | existing-read |
| GET /purchases/payments | purchases:read (NEW) | existing-read |
| GET /purchases/payments/:id | purchases:read (NEW) | existing-read |
| POST /purchases/payments | purchases:write (NEW) | needs decision |
| PUT /purchases/payments/:id | purchases:write (NEW) | needs decision |
| DELETE /purchases/payments/:id | purchases:write (NEW) | needs decision |
| POST /purchases/documents/upload | purchases:write (NEW) | needs decision |
| POST /purchases/documents/:documentId/extract | purchases:write (NEW) | needs decision |
| GET /purchases/documents/:documentId | purchases:read (NEW) | existing-read |
| GET /purchases/documents/:documentId/extraction | purchases:read (NEW) | existing-read |
| POST /purchases/documents/:documentId/verify | purchases:write (NEW) | needs decision |
| GET /purchases | purchases:read (NEW) | existing-read |
| GET /purchases/next-number | purchases:read (NEW) | existing-read |
| GET /purchases/payment-terms | purchases:read (NEW) | existing-read |
| POST /purchases/payment-terms | purchases:write (NEW) | needs decision |
| GET /purchases/:id | purchases:read (NEW) | existing-read |
| POST /purchases | purchases:write (NEW) | needs decision |
| PUT /purchases/:id | purchases:write (NEW) | needs decision |
| DELETE /purchases/:id | purchases:write (NEW) | needs decision |
| GET /vendors | vendors:read (NEW) | existing-read |
| GET /vendors/:id | vendors:read (NEW) | existing-read |
| POST /vendors | vendors:write (NEW) | needs decision |
| PATCH /vendors/:id | vendors:write (NEW) | needs decision |
| DELETE /vendors/:id | vendors:write (NEW) | needs decision |
| GET /reports/profit-loss | reports:compliance (NEW) | existing-read |
| GET /reports/cash-flow | reports:compliance (NEW) | existing-read |
| GET /reports/balance-sheet | reports:compliance (NEW) | existing-read |
| GET /reports/trial-balance | reports:compliance (NEW) | existing-read |
| GET /reports/sales | reports:compliance (NEW) | existing-read |
| GET /reports/purchases | reports:compliance (NEW) | existing-read |
| GET /reports/inventory | reports:compliance (NEW) | existing-read |
| GET /reports/departmental | reports:compliance (NEW) | existing-read |
| GET /reports/customer-statement | reports:compliance (NEW) | existing-read |
| GET /reports/customer-ageing | reports:compliance (NEW) | existing-read |
| GET /reports/day-book | reports:compliance (NEW) | existing-read |
| GET /reports/general-ledger | reports:compliance (NEW) | existing-read |
| GET /roles | roles:read (NEW) | existing-read |
| GET /roles/:id | roles:read (NEW) | existing-read |
| POST /roles | roles:write (NEW) | needs decision |
| PATCH /roles/:id | roles:write (NEW) | needs decision |
| DELETE /roles/:id | roles:write (NEW) | needs decision |
| GET /delivery-notes | delivery-notes:read (NEW) | existing-read |
| GET /delivery-notes/:id | delivery-notes:read (NEW) | existing-read |
| POST /delivery-notes | delivery-notes:write (NEW) | needs decision |
| PATCH /delivery-notes/:id | delivery-notes:write (NEW) | needs decision |
| DELETE /delivery-notes/:id | delivery-notes:write (NEW) | needs decision |
| GET /sales/invoices | sales:read (NEW) | existing-read |
| GET /sales/invoices/summary | sales:read (NEW) | existing-read |
| GET /sales/invoices/export | sales:read (NEW) | existing-read |
| POST /sales/invoices/bulk-pdf | sales:write (NEW) | needs decision |
| GET /sales/invoices/next-number | sales:read (NEW) | existing-read |
| GET /sales/invoices/:id | sales:read (NEW) | existing-read |
| POST /sales/invoices | sales:write (NEW) | needs decision |
| PUT /sales/invoices/:id | sales:write (NEW) | needs decision |
| POST /sales/invoices/:id/archive | sales:write (NEW) | needs decision |
| POST /sales/invoices/:id/correct | sales:write (NEW) | needs decision |
| POST /sales/invoices/:id/restore | sales:write (NEW) | needs decision |
| POST /sales/invoices/:id/payments | sales:write (NEW) | needs decision |
| DELETE /sales/invoices/:id/allocations/:allocationId | sales:write (NEW) | needs decision |
| DELETE /sales/invoices/:id/payments/:allocationId | sales:write (NEW) | needs decision |
| DELETE /sales/invoices/:id | sales:write (NEW) | needs decision |
| GET /sales/invoices/:id/pdf | sales:read (NEW) | existing-read |
| GET /sales/payments | sales:read (NEW) | existing-read |
| GET /sales/payments/:id | sales:read (NEW) | existing-read |
| POST /sales/payments | sales:write (NEW) | needs decision |
| DELETE /sales/payments/:id | sales:write (NEW) | needs decision |
| GET /sales/quotations | sales:read (NEW) | existing-read |
| GET /sales/quotations/summary | sales:read (NEW) | existing-read |
| GET /sales/quotations/next-number | sales:read (NEW) | existing-read |
| GET /sales/quotations/:id | sales:read (NEW) | existing-read |
| POST /sales/quotations | sales:write (NEW) | needs decision |
| PUT /sales/quotations/:id | sales:write (NEW) | needs decision |
| PATCH /sales/quotations/:id/status | sales:write (NEW) | needs decision |
| GET /sales/quotations/:id/pdf | sales:read (NEW) | existing-read |
| DELETE /sales/quotations/:id | sales:write (NEW) | needs decision |
| GET /sales/receipts | sales:read (NEW) | existing-read |
| GET /sales/receipts/unified | sales:read (NEW) | existing-read |
| GET /sales/receipts/summary | sales:read (NEW) | existing-read |
| GET /sales/receipts/:id | sales:read (NEW) | existing-read |
| GET /sales/receipts/:id/pdf | sales:read (NEW) | existing-read |
| POST /sales/receipts/preview | sales:write (NEW) | needs decision |
| POST /sales/receipts | sales:write (NEW) | needs decision |
| PUT /sales/receipts/:id | sales:write (NEW) | needs decision |
| POST /sales/receipts/:id/allocate | sales:write (NEW) | needs decision |
| DELETE /sales/receipts/allocations/:allocationId | sales:write (NEW) | needs decision |
| DELETE /sales/receipts/:id/allocations/:allocationId | sales:write (NEW) | needs decision |
| DELETE /sales/receipts/:id | sales:write (NEW) | needs decision |
| POST /sales/receipts/:id/print | sales:write (NEW) | needs decision |
| POST /sales/receipts/:id/email | sales:write (NEW) | needs decision |
| GET /sales/recurring-invoices | sales:read (NEW) | existing-read |
| GET /sales/recurring-invoices/:id | sales:read (NEW) | existing-read |
| POST /sales/recurring-invoices | sales:write (NEW) | needs decision |
| PUT /sales/recurring-invoices/:id | sales:write (NEW) | needs decision |
| DELETE /sales/recurring-invoices/:id | sales:write (NEW) | needs decision |
| GET /sales-orders | sales-orders:read (NEW) | existing-read |
| GET /sales-orders/next-number | sales-orders:read (NEW) | existing-read |
| GET /sales-orders/:id | sales-orders:read (NEW) | existing-read |
| POST /sales-orders | sales-orders:write (NEW) | needs decision |
| PATCH /sales-orders/:id | sales-orders:write (NEW) | needs decision |
| PUT /sales-orders/:id | sales-orders:write (NEW) | needs decision |
| DELETE /sales-orders/:id | sales-orders:write (NEW) | needs decision |
| GET /sales-returns | sales-returns:read (NEW) | existing-read |
| GET /sales-returns/:id | sales-returns:read (NEW) | existing-read |
| POST /sales-returns | sales-returns:write (NEW) | needs decision |
| POST /security/passcode | security:admin (NEW) | needs decision |
| POST /security/verify | security:admin (NEW) | needs decision |
| GET /security/policy | security:admin (NEW) | existing-read |
| PUT /security/policy | security:admin (NEW) | needs decision |
| POST /security/reset/initiate | security:admin (NEW) | needs decision |
| POST /security/reset/complete | security:admin (NEW) | needs decision |
| GET /security/audit-logs | security:admin (NEW) | existing-read |
| GET /security/audit-logs/verify | security:admin (NEW) | existing-read |
| GET /security/unclassified | security:admin (NEW) | existing-read |
| POST /document-templates | document-templates:write (NEW) | needs decision |
| GET /document-templates | document-templates:read (NEW) | existing-read |
| GET /document-templates/default/:type | document-templates:read (NEW) | existing-read |
| GET /document-templates/:id | document-templates:read (NEW) | existing-read |
| PATCH /document-templates/:id | document-templates:write (NEW) | needs decision |
| POST /document-templates/:id/set-default | document-templates:write (NEW) | needs decision |
| POST /document-templates/:id/clone | document-templates:write (NEW) | needs decision |
| DELETE /document-templates/:id | document-templates:write (NEW) | needs decision |
| POST /document-templates/upload-logo | document-templates:write (NEW) | needs decision |
| GET /invoice-config/categories | invoice-config:read (NEW) | existing-read |
| POST /invoice-config/categories | invoice-config:write (NEW) | needs decision |
| PATCH /invoice-config/categories/:id | invoice-config:write (NEW) | needs decision |
| GET /invoice-config/tax-treatments | invoice-config:read (NEW) | existing-read |
| POST /invoice-config/tax-treatments | invoice-config:write (NEW) | needs decision |
| PATCH /invoice-config/tax-treatments/:id | invoice-config:write (NEW) | needs decision |
| GET /invoice-config/numbering-series | invoice-config:read (NEW) | existing-read |
| POST /invoice-config/numbering-series | invoice-config:write (NEW) | needs decision |
| PATCH /invoice-config/numbering-series/:id | invoice-config:write (NEW) | needs decision |
| GET /sequences/next/:documentType | sequences:read (NEW) | existing-read |
| GET /sequences/config/:documentType | sequences:read (NEW) | existing-read |
| POST /sequences/config/:documentType | sequences:write (NEW) | needs decision |
| GET /taxes/gstr-1 | reports:compliance (NEW) | existing-read |
| GET /taxes/gstr-2 | reports:compliance (NEW) | existing-read |
| GET /taxes/summary | reports:compliance (NEW) | existing-read |
| GET /users | users:read (NEW) | existing-read |
| POST /users/invite | users:write (NEW) | needs decision |
| PUT /users/:id/role | users:write (NEW) | needs decision |
| DELETE /users/:id | users:write (NEW) | needs decision |

## (b) Role x Module Matrix
| Role | Access Under Proposal |
|---|---|
| SUPER_ADMIN / ADMIN | Full access to all modules (bypass in PermissionsGuard) |
| ACCOUNTANT | Full access to reports, taxes, audit-logs, accounting, sales/purchases read |
| STAFF | Read/Create on assigned modules; **needs decision** on delete/confidential/security routes |
