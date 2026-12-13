# Rollback Plan (Supabase -> Prisma Postgres)

1. Point `DATABASE_URL` and `DIRECT_URL` back to the **untouched Prisma Postgres** connection strings in Vercel / `.env`.
2. Redeploy / restart the backend.
3. Verify `/health/ready` and login.
4. Keep Prisma Postgres untouched for at least 7 days post-cutover so rollback is always instant.
