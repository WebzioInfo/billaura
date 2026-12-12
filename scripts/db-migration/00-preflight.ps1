<#
.SYNOPSIS
  Preflight checks for Prisma Postgres -> Supabase migration.
  Reads $env:SRC_URL and $env:DST_URL without printing credentials.
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [string]$WorkDirRoot = ".."
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Resolve-PgTool([string]$name) {
  $cmd = Get-Command $name -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $found = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\$name.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
  if ($found) { return $found.FullName }
  throw "Required tool '$name' not found in PATH or C:\Program Files\PostgreSQL\*\bin."
}

$pgDump = Resolve-PgTool "pg_dump"
$pgRestore = Resolve-PgTool "pg_restore"
$psql = Resolve-PgTool "psql"

$dumpVer = (& $pgDump --version)
$restoreVer = (& $pgRestore --version)
$psqlVer = (& $psql --version)

Write-Host "pg_dump:    $dumpVer"
Write-Host "pg_restore: $restoreVer"
Write-Host "psql:       $psqlVer"

if (-not $env:SRC_URL) { throw "Environment variable SRC_URL is not set." }
if (-not $env:DST_URL) { throw "Environment variable DST_URL is not set." }
Write-Host "SRC_URL: [SET - REDACTED]"
Write-Host "DST_URL: [SET - REDACTED]"

$drive = (Get-Item (Resolve-Path $WorkDirRoot)).PSDrive
$freeGb = [math]::Round($drive.Free / 1GB, 2)
Write-Host "Free disk space on $($drive.Name): $freeGb GB"
if ($freeGb -lt 1) { throw "Insufficient disk space (< 1 GB free)." }

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$workDir = Join-Path (Resolve-Path $WorkDirRoot) "billzio-migration-$timestamp"

if ($PSCmdlet.ShouldProcess($workDir, "Create working directory and check source server major version")) {
  New-Item -ItemType Directory -Path $workDir -Force | Out-Null
  $srvVerRaw = (& $psql $env:SRC_URL -t -A -c "SHOW server_version_num;")
  $srvMajor = [int]([int]$srvVerRaw / 10000)
  if ($dumpVer -match '(\d+)\.') {
    $dumpMajor = [int]$Matches[1]
    if ($dumpMajor -lt $srvMajor) {
      throw "pg_dump major version ($dumpMajor) is older than source server major version ($srvMajor)."
    }
  }
  Write-Host "Preflight PASSED. Working directory: $workDir"
} else {
  Write-Host "[WhatIf] Would create working directory: $workDir and verify server_version_num."
}
