# Independent audit plan

Base: `perf/supabase-free` at `562da97c0f27baa5c54f94a9a65434310096b2d8`.

## Architecture and scope

The Nest application registers accounting, sales, purchasing, inventory, finance, tax, HR, reporting, security, platform and tenant modules in `backend/src/app.module.ts`. A tenant middleware populates request context; controller guards and the Prisma extension provide additional isolation. Their coverage and behaviour must be tested, not assumed. JWT access tokens and refresh sessions are implemented under `backend/src/auth`. `SecurityModule` registers the step-up, confidentiality and route-policy guards globally, together with a masking interceptor and input pipe. Accounting postings are centralized in `AccountingEngineService`; verify actual call paths and transaction boundaries.

Prisma 6.19.3 uses `PrismaPg` and a `pg.Pool` in `PrismaService`. Frontend is a Vite/React application using TanStack Query. `vercel.json` routes requests to the backend serverless entry point; GitHub workflows include CI and Playwright. Backend build generates Prisma client and compiles Nest; frontend build runs TypeScript and Vite. This is a preliminary map, not a security assertion.

## Branch provenance

The audited branch includes `audit/full-audit` and performance commits through the base above. The commands `git log --oneline main..audit/codex-review` and `git diff --stat main..audit/codex-review` produced no output: that existing branch has no commits or tracked changes beyond local `main` and contains no separate audit work to overlap. It remains untouched. Further historical branch inclusion needs independent verification.

## Planned checks

Run backend `npm run type-check`, `npm run lint`, `npm test -- --runInBand`, `npm run build`, and `npx --no-install prisma validate` with a synthetic localhost URL. Run frontend `npm run type-check`, `npm run lint`, available tests and `npm run build`. Run `npm audit --json` in each package, a value-redacting tracked-file and history secret scan, and git ignore/artifact checks. Use mocked Prisma tests only under the workspace rules; database-backed role matrix, financial flows, EXPLAIN and load metrics must be marked NOT RUN unless those rules change. Review routes, permissions, accounting, sessions, schema and UI mappings; verify performance guidance against current official documentation. Record evidence and limitations before any safe, tested fix.

DB writes performed: NONE
