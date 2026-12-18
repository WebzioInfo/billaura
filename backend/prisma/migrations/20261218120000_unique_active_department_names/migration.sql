-- Archive the two verified duplicate rows. Retain their IDs and any history.
-- Keep Solutions (used by a designation) and Water Lab (owns a configured series).
UPDATE departments AS duplicate
SET "deletedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
FROM departments AS canonical
WHERE duplicate."companyId" = canonical."companyId"
  AND duplicate."companyId" = 'cmrzvh2kk0005i36g39z408xv'
  AND duplicate."deletedAt" IS NULL AND canonical."deletedAt" IS NULL
  AND (
    (duplicate.id = 'cmu2id51j0003i30s561zwnmt' AND canonical.id = 'cms5y3h61000ti3zs8vlzclwc')
    OR
    (duplicate.id = 'cmu2id5460005i30sl8ymv26b' AND canonical.id = 'cms34dwpr001ji3tgsk3iqww6')
  )
  AND NOT EXISTS (
    SELECT 1 FROM document_sequences s
    WHERE s."companyId" = duplicate."companyId" AND s."documentType" = 'INTERNAL:' || duplicate.id
  )
  AND NOT EXISTS (SELECT 1 FROM employees WHERE "departmentId" = duplicate.id)
  AND NOT EXISTS (SELECT 1 FROM designations WHERE "departmentId" = duplicate.id)
  AND NOT EXISTS (SELECT 1 FROM expenses WHERE "departmentId" = duplicate.id)
  AND NOT EXISTS (SELECT 1 FROM journal_lines WHERE "departmentId" = duplicate.id)
  AND NOT EXISTS (SELECT 1 FROM other_incomes WHERE "departmentId" = duplicate.id)
  AND NOT EXISTS (SELECT 1 FROM users WHERE "departmentId" = duplicate.id);

CREATE UNIQUE INDEX IF NOT EXISTS departments_company_active_normalized_name_key
ON departments ("companyId", (
  CASE regexp_replace(lower(name), '[[:space:]]', '', 'g')
    WHEN 'solution' THEN 'solutions'
    ELSE regexp_replace(lower(name), '[[:space:]]', '', 'g')
  END
))
WHERE "deletedAt" IS NULL;
