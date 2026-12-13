<#
.SYNOPSIS
  Restores custom dump into DST_URL (Supabase session pooler, port 5432), only into an EMPTY public schema.
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [Parameter(Mandatory = $true)][string]$DumpFile,
  [Parameter(Mandatory = $true)][string]$WorkDir,
  [switch]$AllowNonEmpty
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not $env:DST_URL) { throw "DST_URL is not set." }
if (-not (Test-Path $DumpFile)) { throw "DumpFile not found: $DumpFile" }

$psql = (Get-Command psql -ErrorAction SilentlyContinue).Source
if (-not $psql) {
  $psql = (Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1).FullName
}
$pgRestore = (Get-Command pg_restore -ErrorAction SilentlyContinue).Source
if (-not $pgRestore) {
  $pgRestore = (Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\pg_restore.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1).FullName
}
if (-not $psql -or -not $pgRestore) { throw "psql / pg_restore not found." }

$logFile = Join-Path $WorkDir "03-restore.log"

# Known-harmless Supabase pre-created object errors
$harmlessPatterns = @(
  'schema "public" already exists',
  'extension "pg_graphql" already exists',
  'extension "pg_stat_statements" already exists',
  'extension "pgcrypto" already exists',
  'extension "uuid-ossp" already exists'
)

if ($PSCmdlet.ShouldProcess($DumpFile, "Check empty public schema on DST_URL and restore")) {
  $tableCount = [int](& $psql $env:DST_URL -t -A -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public';")
  if ($tableCount -gt 0 -and -not $AllowNonEmpty) {
    throw "Target public schema is NOT empty ($tableCount tables). Aborting. Pass -AllowNonEmpty to override."
  }

  $output = & $pgRestore --dbname=$env:DST_URL --schema=public --no-owner --no-privileges --exit-on-error $DumpFile 2>&1
  $output | Tee-Object -FilePath $logFile -Append
  if ($LASTEXITCODE -ne 0) {
    $unexpected = $output | Where-Object {
      $line = "$_"
      $line -match 'error:' -and -not ($harmlessPatterns | Where-Object { $line -match $_ })
    }
    if ($unexpected) {
      throw "pg_restore encountered unexpected errors. See $logFile"
    }
  }
  Write-Host "Restore completed. Log: $logFile"
} else {
  Write-Host "[WhatIf] Would verify public schema is empty on DST_URL and run pg_restore from $DumpFile."
}

