# Confidential Business Data & Advanced Access Control

## 1. Architecture & Invariants (I1–I7)
- **I1 (Statutory Completeness)**: `confidentialityLevel` (`NONE | RESTRICTED | CONFIDENTIAL`) never excludes or alters records in the GL, trial balance, balance sheet, P&L, GST reports, turnover, inventory, cash/bank, or audit exports.
- **I2 (Independent Tax Classification)**: `taxClassification` (`UNCLASSIFIED | GST_TAXABLE | GST_EXEMPT | NIL_RATED | ZERO_RATED | NON_GST | OTHER`) is independent of `confidentialityLevel` and `paymentMethod`.
- **I3 (Single Authoritative Books)**: No parallel/shadow ledgers or tables exist.
- **I4–I5 (Double-Entry & Reversals)**: All postings flow through `AccountingEngineService`; posted records use reversal/credit-note workflows.
- **I6 (Accountant Access)**: Users with `reports:compliance` / `ACCOUNTANT` role always access statutory records and exports.
- **I7 (Tenant Isolation)**: All new tables (`SecurityPolicy`, `UserVerificationSecret`, `VerificationAttempt`, `SecurityAuditLog`, `ConfidentialAccessGrant`) are scoped by `companyId` via `CompanyContext` + Prisma `$extends`.

## 2. Permission Matrix (Role x Capability x Confidentiality Level)
| Role | NONE | RESTRICTED | CONFIDENTIAL | Statutory Reports | Step-Up Required |
|---|---|---|---|---|---|
| **Staff / Viewer** | Read | Masked (`Restricted`) | Masked (`Restricted`) | No | N/A |
| **Accountant / Compliance** | Full | Full (Statutory) | Full (Statutory) | Yes (Complete) | For sensitive edits/exports |
| **Admin / Super Admin** | Full | Full | Full | Yes | Policy, Reset, Confidential ops |

## 3. Adding a New Protected Field or Module
1. Add `confidentialityLevel ConfidentialityLevel @default(NONE)` to the Prisma model (additive migration).
2. Add the field name to `PROTECTED_FIELDS` in `backend/src/security/confidential-access.service.ts`.
3. Apply `@RequireConfidentialAccess('CONFIDENTIAL')` and `@RequireStepUp('module.action')` on the controller, and re-check in the service.

## 4. Security & Secret Rotation Notes
- **`STEP_UP_PEPPER`**: Used as HMAC-SHA256 key before `bcrypt` hashing. Store in Vercel/env secrets; never commit.
- **`STEP_UP_JWT_SECRET`**: Signs short-lived (default 300s) stateless step-up JWTs.
- **Incident / Leak**: Rotate `STEP_UP_JWT_SECRET` immediately (invalidates all active step-up tokens); if `STEP_UP_PEPPER` is leaked, force passcode reset for all users via `POST /security/reset/initiate`.
