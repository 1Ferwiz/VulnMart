# VulnMart Phase 3 security suite — Windows PowerShell runner.
# Usage:   .\scripts\sec-test.ps1            # run all tests
#          .\scripts\sec-test.ps1 R1 E42     # run specific finding ids
# The stack must already be running (docker compose up -d --build).
$ErrorActionPreference = "Stop"
$suite = Join-Path $PSScriptRoot "..\tests\security"
Push-Location $suite
try {
    if (-not (Test-Path "node_modules")) {
        Write-Host "Installing security-test dependencies..." -ForegroundColor Cyan
        npm ci
    }
    # Ensure the headless browser for the XSS tests (R2, E8) is present.
    if (-not (Test-Path "$env:USERPROFILE\AppData\Local\ms-playwright")) {
        Write-Host "Installing Chromium for the browser-based XSS tests..." -ForegroundColor Cyan
        npx playwright install chromium
    }
    node run.mjs @args
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
