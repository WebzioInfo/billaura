# Supabase PostgreSQL Migration Guide

## Connection Strings
- **Transaction Pooler (`DATABASE_URL`, port `6543`)**: Use for the NestJS/Prisma app at runtime with `?pgbouncer=true&connection_limit=5&pool_timeout=30&connect_timeout=30`.
- **Session Pooler (`DIRECT_URL`, port `5432`)**: Use for `pg_dump`, `pg_restore`, `psql`, and `prisma migrate`.
- **Why Direct Connection (`db.<ref>.supabase.co:5432`) may fail**: Supabase direct connections are IPv6-only by default and fail on IPv4-only home/office networks; use the **Session Pooler** (IPv4-compatible) instead.

## Free-Plan Limits to Check Before Cutover
- Database size limit (500 MB on free tier)
- Project pausing after 7 days of inactivity
- Automated backups (not included on free tier — keep `billzio_source.dump` and keep Prisma Postgres untouched for 7+ days)
