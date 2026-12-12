<#
.SYNOPSIS
  Runs 04-verify.sql against SRC_URL and DST_URL and diffs the outputs.
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [Parameter(Mandatory = $true)][string]$WorkDir
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not $env:SRC_URL) { throw "SRC_URL is not set." }
if (-not $env:DST_URL) { throw "DST_URL is not set." }

$psql = (Get-Command psql -ErrorAction SilentlyContinue).Source
if (-not $psql) {
  $psql = (Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1).FullName
}
if (-not $psql) { throw "psql not found." }

$srcOut = Join-Path $WorkDir "04-verify-src.txt"
$dstOut = Join-Path $WorkDir "04-verify-dst.txt"
$sqlFile = Join-Path $PSScriptRoot "04-verify.sql"

if ($PSCmdlet.ShouldProcess($WorkDir, "Run 04-verify.sql on SRC_URL and DST_URL and diff")) {
  & $psql $env:SRC_URL -v ON_ERROR_STOP=1 -f $sqlFile | Out-File -FilePath $srcOut -Encoding utf8
  if ($LASTEXITCODE -ne 0) { throw "Verification query failed on SRC_URL" }

  & $psql $env:DST_URL -v ON_ERROR_STOP=1 -f $sqlFile | Out-File -FilePath $dstOut -Encoding utf8
  if ($LASTEXITCODE -ne 0) { throw "Verification query failed on DST_URL" }

  $diff = Compare-Object (Get-Content $srcOut) (Get-Content $dstOut)
  if ($diff) {
    $diff | Format-Table -AutoSize
    throw "VERIFICATION FAILED: Source and destination outputs differ!"
  }
  Write-Host "VERIFICATION PASSED: Source and destination match."
} else {
  Write-Host "[WhatIf] Would run $sqlFile against SRC_URL and DST_URL and diff results."
}

