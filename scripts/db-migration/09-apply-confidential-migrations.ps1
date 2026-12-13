<#
.SYNOPSIS
Applies only the additive confidential-data migrations to a Supabase session
pooler target. This script is intentionally interactive, fail-fast, and never
deletes rows. Connection details are read only from DST_URL at run time.
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [string]$SqlDir,
  [string]$WorkDir,
  [switch]$IncludeTrigger
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$script:databaseUrlForCli = $null

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $SqlDir) { $SqlDir = Join-Path $repoRoot 'backend\prisma\migrations\PROPOSED_confidential_data' }
$SqlDir = [IO.Path]::GetFullPath($SqlDir)
if (-not $WorkDir) { $WorkDir = Join-Path (Split-Path $repoRoot -Parent) ("billzio-confidential-apply-{0}" -f (Get-Date -Format 'yyyyMMdd-HHmmss')) }
$WorkDir = [IO.Path]::GetFullPath($WorkDir)
if ($WorkDir.StartsWith($repoRoot, [StringComparison]::OrdinalIgnoreCase)) { throw 'REFUSED: WorkDir must be outside the repository.' }

function Redact-Text([string]$Text) {
  if ([string]::IsNullOrEmpty($Text)) { return $Text }
  $safe = $Text
  if ($env:DST_URL) { $safe = $safe.Replace($env:DST_URL, '<redacted-database-url>') }
  if ($script:databaseUrlForCli) { $safe = $safe.Replace($script:databaseUrlForCli, '<redacted-database-url>') }
  return [regex]::Replace($safe, '(?i)(postgres(?:ql)?://)[^\s''"`]+', '$1<redacted>')
}
$logFile = $null
function Write-Log([string]$Message) {
  $safe = Redact-Text $Message
  Write-Host $safe
  if ($script:logFile) { Add-Content -LiteralPath $script:logFile -Value $safe }
}
function Invoke-Checked([string]$File, [string[]]$Arguments, [string]$Step) {
  $lines = @(& $File @Arguments 2>&1 | ForEach-Object { "$_" })
  foreach ($line in $lines) { Write-Log $line }
  if ($LASTEXITCODE -ne 0) { throw "$Step failed (exit code $LASTEXITCODE)." }
  return $lines
}
function Assert-Command([string]$Name) {
  $command = Get-Command $Name -ErrorAction SilentlyContinue
  if (-not $command) { throw "Required command '$Name' was not found in PATH." }
  return $command.Source
}
function Write-SnapshotSql([string]$Path) {
@'
\set ON_ERROR_STOP on
\pset tuples_only on
\pset format unaligned
WITH table_meta AS (
  SELECT c.oid, c.relname,
    string_agg(format('%L, t.%I', a.attname, a.attname), ', ' ORDER BY a.attnum) AS json_args,
    COALESCE(pk.order_by, string_agg(format('t.%I', a.attname), ', ' ORDER BY a.attnum)) AS order_by,
    bool_or(a.attname = 'deletedAt') AS has_deleted_at
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    AND a.attname NOT IN ('confidentialityLevel', 'taxClassification')
  LEFT JOIN LATERAL (
    SELECT string_agg(format('t.%I', pa.attname), ', ' ORDER BY x.ordinality) AS order_by
    FROM pg_index i CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS x(attnum, ordinality)
    JOIN pg_attribute pa ON pa.attrelid = c.oid AND pa.attnum = x.attnum
    WHERE i.indrelid = c.oid AND i.indisprimary
  ) pk ON true
  WHERE c.relkind IN ('r', 'p')
    AND c.relname NOT IN ('security_policies', 'user_verification_secrets', 'verification_attempts', 'security_audit_logs', 'confidential_access_grants')
  GROUP BY c.oid, c.relname, pk.order_by
)
SELECT format($sql$
SELECT 'TABLE|%1$s|COUNT|' || count(*)::text || '|FINGERPRINT|' ||
 md5(COALESCE(string_agg(md5(jsonb_build_object(%2$s)::text), '' ORDER BY %3$s), '')) ||
 '|SOFT_DELETED|' || (%4$s)::text FROM public.%5$I t;
$sql$, relname, json_args, order_by,
 CASE WHEN has_deleted_at THEN 'count(*) FILTER (WHERE t."deletedAt" IS NOT NULL)' ELSE '0' END, relname)
FROM table_meta ORDER BY relname
\gexec
WITH targets(table_name, column_name) AS (
 VALUES ('invoices', 'grandTotal'), ('receipts', 'amount'), ('expenses', 'amount'), ('expenses', 'totalAmount'),
        ('purchases', 'grandTotal'), ('transaction_payments', 'amount'), ('journal_lines', 'debit'), ('journal_lines', 'credit')
), existing AS (
 SELECT t.table_name, t.column_name FROM targets t JOIN information_schema.columns c
 ON c.table_schema = 'public' AND c.table_name = t.table_name AND c.column_name = t.column_name
)
SELECT format($sql$
SELECT 'MONEY|%1$s.%2$s|OVERALL|' || COALESCE(sum(%2$I), 0)::text FROM public.%1$I;
SELECT 'MONEY|%1$s.%2$s|COMPANY|' || COALESCE("companyId"::text, '<NULL>') || '|' || COALESCE(sum(%2$I), 0)::text
FROM public.%1$I GROUP BY "companyId" ORDER BY "companyId";
$sql$, table_name, column_name) FROM existing
WHERE EXISTS (SELECT 1 FROM information_schema.columns company WHERE company.table_schema = 'public'
 AND company.table_name = existing.table_name AND company.column_name = 'companyId')
ORDER BY table_name, column_name
\gexec
'@ | Set-Content -LiteralPath $Path -NoNewline
}
function Write-StructureSql([string]$Path) {
@'
\set ON_ERROR_STOP on
\pset tuples_only on
\pset format unaligned
WITH expected(kind, name) AS (
 VALUES ('column', 'business_partners.confidentialityLevel'), ('column', 'products.confidentialityLevel'),
 ('column', 'invoices.confidentialityLevel'), ('column', 'invoices.taxClassification'),
 ('column', 'purchases.confidentialityLevel'), ('column', 'purchases.taxClassification'),
 ('column', 'expenses.confidentialityLevel'), ('column', 'expenses.taxClassification'), ('column', 'journal_entries.confidentialityLevel'),
 ('table', 'security_policies'), ('table', 'user_verification_secrets'), ('table', 'verification_attempts'),
 ('table', 'security_audit_logs'), ('table', 'confidential_access_grants'), ('table', 'security_report_denials'), ('type', 'ConfidentialityLevel'), ('type', 'TaxClassification')
), present(kind, name) AS (
 SELECT 'column', concat(table_name, '.', column_name) FROM information_schema.columns WHERE table_schema = 'public'
 UNION ALL SELECT 'table', table_name FROM information_schema.tables WHERE table_schema = 'public'
 UNION ALL SELECT 'type', typname FROM pg_type JOIN pg_namespace n ON n.oid = pg_type.typnamespace WHERE n.nspname = 'public'
)
SELECT 'STRUCTURE|' || expected.kind || '|' || expected.name || '|' || CASE WHEN present.name IS NULL THEN 'FAIL' ELSE 'PASS' END
FROM expected LEFT JOIN present ON present.kind = expected.kind AND present.name = expected.name ORDER BY expected.kind, expected.name;
'@ | Set-Content -LiteralPath $Path -NoNewline
}
function Invoke-Snapshot([string]$SnapshotSql, [string]$Output, [string]$Label) {
  Write-Log "Snapshot: $Label"
  $lines = Invoke-Checked $script:psql @($script:databaseUrlForCli, '-X', '-f', $SnapshotSql, '-q') "Snapshot $Label"
  $lines | Set-Content -LiteralPath $Output
}
function Assert-SameSnapshot([string]$Left, [string]$Right, [string]$Description) {
  $difference = Compare-Object (Get-Content -LiteralPath $Left) (Get-Content -LiteralPath $Right)
  if ($difference) { $difference | ForEach-Object { Write-Log "SNAPSHOT DIFF $($_.SideIndicator): $($_.InputObject)" }; throw "$Description differs. No data change is acceptable." }
  Write-Log "PASS: $Description is unchanged."
}

if (-not $env:DST_URL) { throw 'DST_URL environment variable is not set. It is never printed by this script.' }
try { $target = [Uri]$env:DST_URL } catch { throw 'DST_URL must be a valid PostgreSQL connection URI.' }
$targetHost = $target.Host
$targetPort = if ($target.IsDefaultPort) { 5432 } else { $target.Port }
if ([string]::IsNullOrWhiteSpace($targetHost)) { throw 'DST_URL does not contain a host.' }
if ($targetHost -match '(?i)(^|\.)db\.prisma\.io$|(^|\.)pooled\.db\.prisma\.io$') { throw "REFUSED: target host '$targetHost' is a legacy Prisma production database host." }
if ($targetPort -ne 5432) { throw "REFUSED: target port is $targetPort. Use the Supabase SESSION pooler on port 5432, never transaction pooler 6543." }
# `uselibpqcompat` is understood by Prisma but rejected by PostgreSQL CLI tools.
# Keep DST_URL unchanged; use a sanitized copy solely for psql/pg_dump/pg_restore.
$script:databaseUrlForCli = [regex]::Replace($env:DST_URL, '(?i)([?&])uselibpqcompat=[^&]*(?:&|$)', '$1')
$script:databaseUrlForCli = $script:databaseUrlForCli -replace '\?&', '?' -replace '[?&]$', ''
$sql01 = Join-Path $SqlDir '01_add_confidentiality_and_tax_classification.sql'
$sql02 = Join-Path $SqlDir '02_add_security_tables.sql'
$sql03 = Join-Path $SqlDir '03_security_audit_log_append_only_trigger.sql'
$sql06 = Join-Path $SqlDir '06_report_mode_denial_aggregates.sql'
foreach ($file in @($sql01, $sql02, $sql06)) { if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing required SQL file: $file" } }
if ($IncludeTrigger -and -not (Test-Path -LiteralPath $sql03 -PathType Leaf)) { throw "Missing trigger SQL file: $sql03" }
$script:psql = Assert-Command 'psql'; $script:pgDump = Assert-Command 'pg_dump'; $script:pgRestore = Assert-Command 'pg_restore'
Write-Host "Target host: $targetHost"; Write-Host "Target port: $targetPort (Supabase SESSION pooler confirmed)"
Write-Host "SQL01 SHA256: $((Get-FileHash -LiteralPath $sql01 -Algorithm SHA256).Hash)"; Write-Host "SQL02 SHA256: $((Get-FileHash -LiteralPath $sql02 -Algorithm SHA256).Hash)"; Write-Host "SQL06 SHA256: $((Get-FileHash -LiteralPath $sql06 -Algorithm SHA256).Hash)"
if (-not $IncludeTrigger) { Write-Warning '03_security_audit_log_append_only_trigger.sql will NOT be applied. Use -IncludeTrigger only after separate review.' }
if ($WhatIfPreference) { Write-Host 'WHATIF: Would create WorkDir outside repo, back up public schema, snapshot, apply 01 then 02 twice, compare, verify structure, and run Prisma schema diff.'; return }
$confirmation = Read-Host "Type the exact Supabase project host '$targetHost' to confirm"
if ($confirmation -cne $targetHost) { throw 'Host confirmation failed. No database operation was performed.' }
New-Item -ItemType Directory -Path $WorkDir -Force | Out-Null; $script:logFile = Join-Path $WorkDir '09-apply.log'
Write-Log "Target host: $targetHost"; Write-Log "Target port: $targetPort (Supabase SESSION pooler confirmed)"
Write-Log "SQL01 SHA256: $((Get-FileHash -LiteralPath $sql01 -Algorithm SHA256).Hash)"; Write-Log "SQL02 SHA256: $((Get-FileHash -LiteralPath $sql02 -Algorithm SHA256).Hash)"; Write-Log "SQL06 SHA256: $((Get-FileHash -LiteralPath $sql06 -Algorithm SHA256).Hash)"
$backupFile = Join-Path $WorkDir 'safety_backup_public.dump'
Invoke-Checked $script:pgDump @($script:databaseUrlForCli, '--format=custom', '--no-owner', '--no-privileges', '--schema=public', "--file=$backupFile") 'Safety backup' | Out-Null
Invoke-Checked $script:pgRestore @('--list', $backupFile) 'Safety backup readability check' | Out-Null
$backupHash = (Get-FileHash -LiteralPath $backupFile -Algorithm SHA256).Hash; Write-Log "PASS: safety backup created at $backupFile"; Write-Log "Safety backup SHA256: $backupHash"
$snapshotSql = Join-Path $WorkDir 'original-schema-snapshot.sql'; Write-SnapshotSql $snapshotSql
$before = Join-Path $WorkDir 'before.txt'; Invoke-Snapshot $snapshotSql $before 'before migration'
foreach ($pass in 1, 2) { foreach ($sql in @($sql01, $sql02, $sql06)) { Invoke-Checked $script:psql @($script:databaseUrlForCli, '-X', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-f', $sql) "apply pass ${pass}: $(Split-Path $sql -Leaf)" | Out-Null }; if ($pass -eq 1) { $afterFirst = Join-Path $WorkDir 'after-first-pass.txt'; Invoke-Snapshot $snapshotSql $afterFirst 'after first migration pass' } }
if ($IncludeTrigger) { Write-Log 'WARNING: Applying optional append-only trigger SQL because -IncludeTrigger was explicitly supplied.'; Invoke-Checked $script:psql @($script:databaseUrlForCli, '-X', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-f', $sql03) 'Apply optional trigger SQL' | Out-Null }
$after = Join-Path $WorkDir 'after.txt'; Invoke-Snapshot $snapshotSql $after 'after migration'
Assert-SameSnapshot $before $after 'Original-table counts, fingerprints, money totals, and soft-delete counts'; Assert-SameSnapshot $afterFirst $after 'Second application pass (idempotency)'
$structureSql = Join-Path $WorkDir 'structure-check.sql'; Write-StructureSql $structureSql; $structure = Join-Path $WorkDir 'structure.txt'
$structureLines = Invoke-Checked $script:psql @($script:databaseUrlForCli, '-X', '-f', $structureSql, '-q') 'Structure verification'; $structureLines | Set-Content -LiteralPath $structure
if ($structureLines -match '\|FAIL$') { throw 'Structure verification failed. See structure.txt.' }; Write-Log 'PASS: required confidentiality columns, tables, and enum types exist.'
$backendDir = Join-Path $repoRoot 'backend'
$prismaVersion = Invoke-Checked 'npx' @('--prefix', $backendDir, '--no-install', 'prisma', '-v') 'Prisma version check'
if (-not ($prismaVersion -match '(?m)^prisma\s*:\s*6\.19\.3\s*$')) { throw 'REFUSED: Prisma CLI must be exactly 6.19.3.' }
Invoke-Checked 'npx' @('--prefix', $backendDir, '--no-install', 'prisma', 'migrate', 'diff', '--from-url', $script:databaseUrlForCli, '--to-schema-datamodel', (Join-Path $repoRoot 'backend\prisma\schema.prisma'), '--exit-code') 'Prisma schema diff' | Out-Null
Write-Log 'PASS: Prisma schema diff is empty.'; Write-Log 'FINAL SUMMARY: PASS'; Write-Log "Backup path: $backupFile"; Write-Log "Backup SHA256: $backupHash"; Write-Log "Log path: $script:logFile"
Write-Log 'Rollback (DO NOT RUN unless restoring into an empty database):'; Write-Log "pg_restore --dbname=`$env:DST_URL --schema=public --no-owner --no-privileges `"$backupFile`""; Write-Log 'Rows deleted by this script: NONE'
