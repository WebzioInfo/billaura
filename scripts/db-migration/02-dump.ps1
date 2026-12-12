<#
.SYNOPSIS
  Dumps the source database (custom format + plain-SQL schema-only), computes SHA-256, and verifies with pg_restore --list.
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [Parameter(Mandatory = $true)][string]$WorkDir
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not $env:SRC_URL) { throw "SRC_URL is not set." }

$pgDump = (Get-Command pg_dump -ErrorAction SilentlyContinue).Source
if (-not $pgDump) {
  $pgDump = (Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\pg_dump.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1).FullName
}
$pgRestore = (Get-Command pg_restore -ErrorAction SilentlyContinue).Source
if (-not $pgRestore) {
  $pgRestore = (Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\pg_restore.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1).FullName
}
if (-not $pgDump -or -not $pgRestore) { throw "pg_dump / pg_restore not found." }

$customDump = Join-Path $WorkDir "billzio_source.dump"
$schemaDump = Join-Path $WorkDir "billzio_schema.sql"
$logFile = Join-Path $WorkDir "02-dump.log"

if ((Test-Path $customDump) -or (Test-Path $schemaDump)) {
  throw "Refusing to overwrite existing dump file in $WorkDir."
}

if ($PSCmdlet.ShouldProcess($WorkDir, "Dump SRC_URL to $customDump and $schemaDump")) {
  & $pgDump $env:SRC_URL --format=custom --no-owner --no-privileges --schema=public --file=$customDump 2>&1 | Tee-Object -FilePath $logFile -Append
  if ($LASTEXITCODE -ne 0) { throw "pg_dump (custom) failed with exit code $LASTEXITCODE" }

  & $pgDump $env:SRC_URL --schema-only --no-owner --no-privileges --schema=public --file=$schemaDump 2>&1 | Tee-Object -FilePath $logFile -Append
  if ($LASTEXITCODE -ne 0) { throw "pg_dump (schema-only) failed with exit code $LASTEXITCODE" }

  $hashCustom = (Get-FileHash $customDump -Algorithm SHA256).Hash
  $hashSchema = (Get-FileHash $schemaDump -Algorithm SHA256).Hash
  Write-Host "SHA256 ($customDump): $hashCustom"
  Write-Host "SHA256 ($schemaDump): $hashSchema"

  & $pgRestore --list $customDump | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "pg_restore --list failed on $customDump" }
  Write-Host "Dump verified readable."
} else {
  Write-Host "[WhatIf] Would run pg_dump (custom + schema-only) to $WorkDir, compute SHA-256, and verify with pg_restore --list."
}

