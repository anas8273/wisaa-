<#
.SYNOPSIS
  Enables a persistent local Chrome/Edge browser on 127.0.0.1:9222 so Wisaa scripts and local
  Antigravity agents can automatically fall back to your computer's browser without stopping.
.USAGE
  powershell -ExecutionPolicy Bypass -File project/scripts/enable-user-browser.ps1
#>
param(
  [int]$Port = 9222,
  [string]$ProfileDir = (Join-Path $env:LOCALAPPDATA 'Wisaa\AgentBrowserProfile')
)

$ErrorActionPreference = 'Stop'
$cdpUrl = "http://127.0.0.1:$Port"

function Test-CdpReady {
  param([string]$Url)
  try {
    $res = Invoke-RestMethod -Uri "$Url/json/version" -TimeoutSec 2
    return $res
  } catch {
    return $null
  }
}

$existing = Test-CdpReady -Url $cdpUrl
if ($existing) {
  Write-Host "[OK] Local browser CDP is already running at $cdpUrl ($($existing.Browser))" -ForegroundColor Green
} else {
  $candidates = @(
    $env:WISAA_BROWSER_BIN,
    $env:CHROME_BIN,
    (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
    (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe'),
    (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
    (Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\Application\msedge.exe')
  ) | Where-Object { $_ -and (Test-Path $_) }

  $browserExe = $candidates | Select-Object -First 1
  if (-not $browserExe) {
    Write-Error "Could not find Google Chrome or Microsoft Edge. Install Chrome/Edge or set `$env:CHROME_BIN."
    exit 1
  }

  New-Item -ItemType Directory -Force -Path $ProfileDir | Out-Null
  Write-Host "[INFO] Launching persistent local browser: $browserExe" -ForegroundColor Cyan
  Write-Host "[INFO] Profile: $ProfileDir | CDP: $cdpUrl" -ForegroundColor Cyan

  Start-Process -FilePath $browserExe -ArgumentList @(
    "--remote-debugging-port=$Port",
    "--user-data-dir=$ProfileDir",
    "--no-first-run",
    "--no-default-browser-check",
    "chrome://inspect/#remote-debugging"
  ) | Out-Null

  $ready = $null
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 300
    $ready = Test-CdpReady -Url $cdpUrl
    if ($ready) { break }
  }

  if (-not $ready) {
    Write-Warning "Browser launched, but $cdpUrl did not respond yet. Verify port $Port is free."
    exit 1
  }
  Write-Host "[OK] Local browser CDP ready at $cdpUrl ($($ready.Browser))" -ForegroundColor Green
}

Write-Host ""
Write-Host "Next steps (one-time):" -ForegroundColor Yellow
Write-Host "  1. For Antigravity /browser in local CLI/IDE: turn ON 'Allow remote debugging for this browser instance' on chrome://inspect/#remote-debugging"
Write-Host "  2. For Wisaa CDP scripts to prefer this browser first, set:"
Write-Host "       `$env:WISAA_USE_USER_BROWSER = '1'"
Write-Host "       `$env:WISAA_CDP_URL = '$cdpUrl'"
Write-Host "     (Even without env vars, Wisaa scripts automatically fall back to $cdpUrl if headless launch fails.)"

if (Get-Command agy -ErrorAction SilentlyContinue) {
  Write-Host ""
  Write-Host "[INFO] Antigravity CLI (agy) detected — Remote Control status:" -ForegroundColor Cyan
  & agy remote-control status
}
