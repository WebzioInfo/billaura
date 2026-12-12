# Confidential Business Data & Access Control — Permanent Workspace Rules

- NEVER read, write, migrate, reset, or connect to any real database. No `prisma migrate`, `db push`, `db seed`, `$executeRaw`, or SQL clients.
- Tests must use mocked Prisma / in-memory fakes only.
- Migrations are TEXT FILES marked `NOT APPLIED`.
- NO merge, push, deploy, force-push, reset, or revert. One commit per step on `billzio/confidential-data`.
- Never weaken, skip, or delete tests or assertions.
- Every report must end with `DB writes performed: NONE`.
- Invariants I1–I7:
  - I1: Confidentiality never changes or excludes anything in ledger, trial balance, balance sheet, P&L, cash flow, GST, turnover, outstanding, inventory, cash/bank, or audit exports.
  - I2: `taxClassification` is independent of confidentiality and payment method (cash is never automatically `NON_GST`).
  - I3: No parallel books.
  - I4: Every posting goes through `AccountingEngineService`.
  - I5: Posted records are reversed/cancelled, never hard-deleted.
  - I6: Accountant/Compliance users always get complete records.
  - I7: Strict `companyId` tenant isolation.
