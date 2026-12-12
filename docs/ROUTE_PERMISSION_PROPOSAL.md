# Route Permission Proposal (2A — Tiered Model)

## 1. Existing Permissions & Roles (from `schema.prisma` & `PermissionsGuard`)
- **System / Global Roles**: `SUPER_ADMIN` (platform-wide), `ADMIN` (tenant-wide bypass in `PermissionsGuard`), `ACCOUNTANT`, `STAFF` (custom company roles via `Role` + `RolePermission { module, action }`).
- **Existing Permission Mechanism**: `PermissionsGuard` (`backend/src/auth/permissions.guard.ts`) checks `RolePermission` (`${module}:${action}`); `SUPER_ADMIN` and `ADMIN` bypass module checks.
- **NEW Permissions** (see `05_insert_security_permissions.sql`, `NOT APPLIED`):
  - `security:admin` — Manage `SecurityPolicy`, `ConfidentialAccessGrant`, `SecurityAuditLog`, and passcode resets.
  - `reports:compliance` — Access statutory reports (GL, Trial Balance, P&L, Balance Sheet, Cash Flow, GSTR-1/2) and unmasked compliance exports.

## 2. Tier Assignment per Module
| Tier | Routes / Modules | Permission / Guard |
|---|---|---|
| **Public Allowlist** | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/register`, `POST /auth/forgot-password`, `POST /auth/verify-reset-otp`, `POST /auth/reset-password`, `POST /auth/resend-otp`, `POST /auth/verify-email`, `GET /health/live`, `GET /health/ready` | None (public auth & health probes) |
| **Authenticated Only** | `/auth/me`, `/auth/logout`, `/auth/logout-all`, `/auth/sessions`, `/auth/onboard/status`, `/security/passcode`, `/security/verify`, `/security/reset/complete`, `/lookup/search`, `/search` | `JwtAuthGuard` (search results masked per `ConfidentialAccessService`) |
| **Module Permissions** | `sales`, `purchases`, `expenses`, `inventory`, `crm`, `customers`, `vendors`, `banking`, `cash`, `documents`, `settings`, `branches` | `${module}:read` (`GET`) / `${module}:write` (`POST/PUT/PATCH`) |
| **Sensitive Tier** | `payroll` (approve/pay/void/lock), `backups`, `users` (invite/role/delete), `roles`, `security` (policy/audit/reset-initiate), `DELETE` on posted financial docs, statutory exports | Separate sensitive permission + `StepUpGuard` (`policy` or `always`) |
| **Platform Tier** | `/platform/*`, `/health/database`, `/health/system` | `PlatformGuard` only (tenant `ADMIN` cannot access) |

## 3. Statutory Report Consistency
Duplicate statutory paths are mapped to the **same** `reports:compliance` permission:
- `GET /accounts/trial-balance` & `GET /reports/trial-balance` -> `reports:compliance`
- `GET /accounts/profit-loss` & `GET /reports/profit-loss` -> `reports:compliance`
- `GET /accounts/balance-sheet` & `GET /reports/balance-sheet` -> `reports:compliance`
- `GET /accounts/cash-flow` & `GET /reports/cash-flow` -> `reports:compliance`
- `GET /reports/general-ledger`, `GET /reports/day-book`, `GET /taxes/gstr-1`, `GET /taxes/gstr-2` -> `reports:compliance`

## 4. Role Matrix & "Needs Decision" List
| Role | Routes Reachable Today | Routes Under Proposal | Would Lose Access (`needs decision`) |
|---|---|---|---|
| **SUPER_ADMIN** | All 417 | All 417 | 0 |
| **ADMIN** | All tenant routes (excl. `/platform/*`) | All tenant routes | 0 |
| **ACCOUNTANT** | Accounting, Reports, Taxes, Sales/Purchases | Accounting, Reports, Taxes, Sales/Purchases | 0 |
| **STAFF** | All routes without `@RequirePermission` | Module read/write; **loses** `DELETE` on posted docs, `payroll` approve/pay, `backups`, `security:admin`, `reports:compliance` | **Sensitive Tier routes (needs decision)** |

## 5. Route Count Comparison
- Real app routes in `route-policy.ts`: **411**
- Public allowlist: **6** (`411 + 6 = 417` total routes, 0 dropped).
