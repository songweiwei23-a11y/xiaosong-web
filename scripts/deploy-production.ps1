param([switch]$Yes)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$script = Get-ChildItem -LiteralPath $root -Filter '*.ps1' | Where-Object {
  Select-String -LiteralPath $_.FullName -Pattern '\$deployPath\s*=\s*"/var/www/xiaosong-web"' -Quiet
} | Select-Object -First 1
if (-not $script) { throw 'Production deployment script is missing.' }
if ($Yes) { & $script.FullName -Yes } else { & $script.FullName }
