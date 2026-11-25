# scripts/reset.ps1
# Drops and recreates the public schema, then runs the up migration.
# Usage: pwsh scripts/reset.ps1

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition

function Fail {
    param([string]$Message)
    Write-Host "ERROR: $Message" -ForegroundColor Red
    exit 1
}

if (-not (Get-Command podman -ErrorAction SilentlyContinue)) {
    Fail "podman is not installed or not on PATH. Install Podman to reset the database."
}

# Detect running container (name contains "mangashelf-postgres", fall back to exact match)
$names = podman ps --format '{{.Names}}' 2>&1
if ($LASTEXITCODE -ne 0) {
    Fail "Could not list podman containers (is the podman daemon running?): $names"
}

$container = $null
if ($names) {
    $container = ($names | Where-Object { $_ -like "*mangashelf-postgres*" } | Select-Object -First 1)
}
if (-not $container -and $names) {
    $container = ($names | Where-Object { $_ -eq "mangashelf-postgres" } | Select-Object -First 1)
}
if (-not $container) {
    Fail "No running podman container named 'mangashelf-postgres' (or containing that name) was found. Start the database container first."
}

Write-Host "Container: $container" -ForegroundColor Cyan

# Drop and recreate public schema
Write-Host "Dropping and recreating public schema ..." -ForegroundColor Cyan
$resetArgs = @("exec", $container, "psql", "-U", "mangashelf", "-d", "mangashelf", "-c", "DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
podman @resetArgs
if ($LASTEXITCODE -ne 0) {
    Fail "Failed to drop/recreate the public schema in container '$container'."
}
Write-Host "public schema reset." -ForegroundColor Green

# Run up migration
Write-Host "Running up migration ..." -ForegroundColor Cyan
& (Join-Path $scriptDir "migrate.ps1")
