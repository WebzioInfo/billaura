<#
.SYNOPSIS
  Verifies Prisma 6.19.3 CLI and runs read-only prisma migrate diff against DST_URL.
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not $env:DST_URL) { throw "DST_URL is not set." }

if ($PSCmdlet.ShouldProcess("DST_URL", "Check Prisma 6.19.3 and run prisma migrate diff")) {
  $ver = (npx --no-install prisma -v | Out-String)
  if ($ver -notmatch '6\.19\.3') {
    throw "Expected Prisma CLI 6.19.3, got:`n$ver"
  }
  npx --no-install prisma migrate diff --from-url $env:DST_URL --to-schema-datamodel backend/prisma/schema.prisma --exit-code
  if ($LASTEXITCODE -ne 0) {
    throw "Schema diff non-empty or failed (exit code $LASTEXITCODE)."
  }
  Write-Host "Schema check PASSED (no drift)."
} else {
  Write-Host "[WhatIf] Would verify Prisma 6.19.3 and run npx --no-install prisma migrate diff against DST_URL."
}
