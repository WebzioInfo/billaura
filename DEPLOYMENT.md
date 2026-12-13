# Billzio deployment

Use two Vercel projects with separate root directories and one Supabase PostgreSQL database.

| Project | Root | Install | Build | Output |
| --- | --- | --- | --- | --- |
| Backend | `backend` | `npm ci` | `npm run build` | Functions in `api/` load the compiled Nest app from `dist/` |
| Frontend | `frontend` | `npm ci` | `npm run build` | `dist/` |

## Backend configuration

- Set `NODE_ENV=production` and `API_PREFIX=api`. Use the Supabase PostgreSQL transaction pooler URL for `DATABASE_URL`. The app expects `pgbouncer=true` on port 6543. The backend trusts the public Supabase Root 2021 CA on Supabase database hosts. A PEM in `DB_SSL_CA` overrides this trust list and supports literal or escaped newlines. Leave it unset unless the project needs a different CA. Keep TLS verification enabled.
- The application defaults to three pool connections per running instance. Check aggregate usage in Supabase before increasing `DB_POOL_MAX`. Do not run migrations or seeds as part of a function cold start.
- Set distinct private values of at least 32 characters for `JWT_SECRET`, `JWT_REFRESH_SECRET`, `STEP_UP_PEPPER` and `STEP_UP_JWT_SECRET`. Set `CONFIDENTIAL_ENFORCEMENT=enforce`.
- Set `ALLOWED_ORIGINS` to the exact HTTPS frontend origin, or a comma-separated list. Use sibling HTTPS domains on the same site for the current SameSite=Lax cookies. The API can keep cookies host-only with `COOKIE_DOMAIN` unset. The frontend receives the CSRF token in the login, verification and refresh responses.
- Configure SMTP and Cloudinary if those features are enabled. Keep database and service credentials out of frontend variables.

## Frontend configuration

Set `VITE_API_URL` to the API origin and `VITE_API_BASE_URL` to the same origin with `/api` appended. Rebuild after changing either value.

## Release checks

1. Deploy the API before the frontend. This patch needs no schema migration. Review the migration history separately before applying pending scripts.
2. Check `GET /api/ping` for `{"ok":true}`. Check `GET /api/health/ready` for HTTP 200 with both database and schema up before releasing the frontend. If it returns 503, review the matching function logs for connection or schema errors before considering any migration. Verify an authenticated dashboard load.
3. In a test tenant, sign in, reload with an expired access token, and verify a single successful refresh. Check invoice PDF download, including the PDF signature.
4. Record a receipt against an invoice and a payment against two bills. Compare the linked bank movement with the journal. Void the receipt and verify the invoice, customer and bank return to their earlier balances. Check that a failed payment edit leaves the original intact.
5. Reconcile historical bank statements against posted journals before making any corrections. The code does not rewrite prior balances or repair previously voided receipts.
