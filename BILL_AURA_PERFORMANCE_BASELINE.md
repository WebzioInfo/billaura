# BILL AURA — PERFORMANCE BASELINE

**Phase:** 1 (Audit Only)  
**Environment:** Local Windows dev host connecting to remote PostgreSQL 17.2 (`postgres`)  
**Dataset Size:** 5,208 `journal_lines`, 2,603 `journal_entries`, 2,295 `bank_transactions`, 1,473 `expenses`, 997 `cash_transactions`, 769 `customer_statements`, 473 `receipts`, 296 `invoices`, 270 `business_partners`, 165 `accounts`, 5 `users`.  

---

## Baseline Metrics

| Metric | Actual Baseline | Notes / Measurement Method |
|---|---|---|
| API average latency | NOT MEASURED | Backend HTTP server not load-tested in Phase 1 |
| API P50 latency | NOT MEASURED | Backend HTTP server not load-tested in Phase 1 |
| API P95 latency | NOT MEASURED | Backend HTTP server not load-tested in Phase 1 |
| API P99 latency | NOT MEASURED | Backend HTTP server not load-tested in Phase 1 |
| Database query execution time | 0.38 ms – 2.01 ms (server-side) | Measured via `EXPLAIN (ANALYZE, BUFFERS)` |
| Database query round-trip latency | 114.30 ms – 124.19 ms | Measured via `performance.now()` around `$queryRawUnsafe` |
| Database reads (Shared Hit / Read) | 1 – 5 blocks hit, 0 read | Warm cache in `EXPLAIN (ANALYZE, BUFFERS)` |
| Queries per API request (`DashboardService.getSummary`) | ~88+ queries | Code inspection: 48 chart queries + ~40 summary/list queries |
| Dashboard loading time | NOT MEASURED | Estimated >1.5s–3s+ due to 88+ queries & pool contention |
| Initial page loading time | NOT MEASURED | Frontend bundle uses `React.lazy` route splitting |
| Database connection usage | 11 total (`1 active, 1 idle, 9 background`) / `max_connections = 50` | Measured via `pg_stat_activity` |
