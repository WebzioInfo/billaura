# Audit checklist

- [ ] 1. Complete architecture and branch provenance map.
- [ ] 2. Record baseline checks, dependency and secret scans.
- [ ] 3. Independently verify previous claims with evidence.
- [ ] 4. Audit roles, routes and financial flows with permitted tests; mark database-dependent checks NOT RUN.
- [ ] 5. Map frontend coverage and test role UX.
- [ ] 6. Review performance, cost and official documentation.
- [ ] 7. Document risky findings and implement only safe, tested fixes.
- [ ] 8. Repeat checks and prepare draft PR against `perf/supabase-free`.

Progress: `git log --oneline main..audit/codex-review` and `git diff --stat main..audit/codex-review` both returned no output. `git check-ignore backend/.env .env.local` confirmed both paths are ignored; `git ls-files` found `frontend/.env.production` tracked. Baseline installs were started using `npm ci --ignore-scripts --no-audit --no-fund` in each package; their results and the rest of step 2 remain pending. No PR or push is authorized; deliver local commits only.

DB writes performed: NONE
