# Confidential Enforcement Rollout Plan

1. **Phase 1 — `CONFIDENTIAL_ENFORCEMENT=off` (Default)**
   - Behaviour is 100% identical to today.
   - Deploy code and verify all existing flows and tests.

2. **Phase 2 — `CONFIDENTIAL_ENFORCEMENT=report` (1–2 Weeks)**
   - Enable `CONFIDENTIAL_ENFORCEMENT=report` in environment variables.
   - `RoutePolicyGuard` logs would-be denials (`route`, `role`, `companyId` — no sensitive data) without blocking any request.
   - Review logs and grant any missing `RolePermission` / `ConfidentialAccessGrant` rows.

3. **Phase 3 — `CONFIDENTIAL_ENFORCEMENT=enforce`**
   - Flip `CONFIDENTIAL_ENFORCEMENT=enforce` once `report` logs show zero false-positive denials.

4. **Instant Rollback**
   - Set `CONFIDENTIAL_ENFORCEMENT=off` in Vercel environment variables and redeploy/reload (no DB rollback required).
