# scripts/reset.ps1
# Reseta o banco de dados e roda todas as migrations.
# Usage: pwsh scripts/reset.ps1

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$rootDir   = Split-Path -Parent $scriptDir

# Detect running postgres container
$names = podman ps --format '{{.Names}}' 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Could not list podman containers." -ForegroundColor Red
    exit 1
}

$container = $null
if ($names) {
    $container = ($names | Where-Object { $_ -like "*postgres*" } | Select-Object -First 1)
}
if (-not $container) {
    Write-Host "ERROR: No running postgres container found." -ForegroundColor Red
    exit 1
}

Write-Host "Container: $container" -ForegroundColor Cyan
Write-Host "Resetting database..." -ForegroundColor Yellow

podman exec $container psql -U mangashelf -d mangashelf -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Failed to reset database." -ForegroundColor Red
    exit 1
}

Write-Host "Database reset. Running migrations..." -ForegroundColor Green

# Run migrate.ps1
& (Join-Path $scriptDir "migrate.ps1")
