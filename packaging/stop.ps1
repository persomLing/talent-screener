$ErrorActionPreference = "SilentlyContinue"

$packageRoot = Split-Path $PSScriptRoot -Parent
$nodePath = Join-Path $packageRoot "runtime\node.exe"
$pidFile = Join-Path $packageRoot ".talent-screener.pid"

if (-not (Test-Path -LiteralPath $pidFile)) {
  Write-Host "人才筛选器当前没有运行。"
  Start-Sleep -Seconds 1
  exit 0
}

$savedPid = [int](Get-Content -LiteralPath $pidFile -Raw)
$process = Get-Process -Id $savedPid -ErrorAction SilentlyContinue
if ($process -and $process.Path -eq $nodePath) {
  Stop-Process -Id $savedPid
  Write-Host "人才筛选器已停止。"
} else {
  Write-Host "没有找到对应的运行进程。"
}
Remove-Item -LiteralPath $pidFile -Force
Start-Sleep -Seconds 1
