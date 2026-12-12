$ErrorActionPreference = 'Continue'
$endpoints = @(
  @{ Name = 'Prisma Pooled'; Host = 'pooled.db.prisma.io'; Port = 5432 },
  @{ Name = 'Prisma Direct'; Host = 'db.prisma.io'; Port = 5432 }
)

Write-Host "=== Bill Aura DB Connectivity Diagnostic ($(Get-Date -Format o)) ==="
foreach ($ep in $endpoints) {
  Write-Host "`n[$($ep.Name)] $($ep.Host):$($ep.Port)"
  try {
    $dns = Resolve-DnsName -Name $ep.Host -ErrorAction Stop | Select-Object -ExpandProperty IPAddress
    Write-Host "  DNS: $($dns -join ', ')"
  } catch {
    Write-Host "  DNS ERROR: $($_.Exception.Message)"
  }

  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  try {
    $tcp = Test-NetConnection -ComputerName $ep.Host -Port $ep.Port -WarningAction SilentlyContinue
    $sw.Stop()
    Write-Host "  TCP: $($tcp.TcpTestSucceeded) ($($sw.ElapsedMilliseconds) ms)"
  } catch {
    $sw.Stop()
    Write-Host "  TCP ERROR: $($_.Exception.Message)"
  }
}
