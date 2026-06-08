# Version note v01: helper for starting a separate Chrome profile with a remote debugging port.

param(
  [string]$UserDataDir = ".\.chrome-xiaoe-auth",
  [int]$Port = 9222,
  [string]$ChromePath = "C:\Program Files\Google\Chrome\Application\chrome.exe"
)

if (-not (Test-Path -LiteralPath $ChromePath)) {
  throw "Chrome not found at $ChromePath. Pass -ChromePath explicitly."
}

$resolvedProfile = Resolve-Path -LiteralPath $UserDataDir -ErrorAction SilentlyContinue
if (-not $resolvedProfile) {
  New-Item -ItemType Directory -Path $UserDataDir | Out-Null
  $resolvedProfile = Resolve-Path -LiteralPath $UserDataDir
}

Start-Process -FilePath $ChromePath -ArgumentList @(
  "--remote-debugging-port=$Port",
  "--user-data-dir=$($resolvedProfile.Path)",
  "--no-first-run"
)

Write-Output "Chrome started with remote debugging port $Port and profile $($resolvedProfile.Path)."

