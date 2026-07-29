$ErrorActionPreference = "Stop"

$packageRoot = Split-Path $PSScriptRoot -Parent
$appDir = Join-Path $packageRoot "app"
$nodePath = Join-Path $packageRoot "runtime\node.exe"
$pidFile = Join-Path $packageRoot ".talent-screener.pid"
$logDir = Join-Path $packageRoot "logs"
$url = "http://127.0.0.1:37891/search"

if (-not (Test-Path -LiteralPath $nodePath)) {
  throw "便携运行环境不完整：缺少 runtime\node.exe"
}

if (Test-Path -LiteralPath $pidFile) {
  $savedPid = [int](Get-Content -LiteralPath $pidFile -Raw)
  $running = Get-Process -Id $savedPid -ErrorAction SilentlyContinue
  if ($running -and $running.Path -eq $nodePath) {
    Start-Process $url
    exit 0
  }
}

New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$stdout = Join-Path $logDir "server.out.log"
$stderr = Join-Path $logDir "server.err.log"
$arguments = @(
  "node_modules\vinext\dist\cli.js",
  "start",
  "--host",
  "127.0.0.1",
  "--port",
  "37891"
)

$process = Start-Process `
  -FilePath $nodePath `
  -ArgumentList $arguments `
  -WorkingDirectory $appDir `
  -WindowStyle Hidden `
  -RedirectStandardOutput $stdout `
  -RedirectStandardError $stderr `
  -PassThru

Set-Content -LiteralPath $pidFile -Value $process.Id -Encoding ASCII

$ready = $false
for ($attempt = 0; $attempt -lt 50; $attempt++) {
  Start-Sleep -Milliseconds 200
  if ($process.HasExited) {
    break
  }
  try {
    $response = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 2
    if ($response.StatusCode -eq 200) {
      $ready = $true
      break
    }
  } catch {
    # The local server is still starting.
  }
}

if (-not $ready) {
  if (Test-Path -LiteralPath $stderr) {
    Get-Content -LiteralPath $stderr -Tail 20
  }
  Read-Host "启动失败，请把 logs 文件夹发给技术支持。按回车关闭"
  exit 1
}

Start-Process $url
