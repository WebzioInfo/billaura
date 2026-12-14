-- Preserve existing profile values on databases that received part of this change.
ALTER TABLE "public"."users"
  ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "platformAdminEmails" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "promotionalEmails" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "supportUpdateEmails" BOOLEAN NOT NULL DEFAULT true;
