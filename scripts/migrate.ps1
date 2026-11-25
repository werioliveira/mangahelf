# scripts/migrate.ps1
# Runs the MangaShelf database migration inside the podman postgres container.
# Usage: pwsh scripts/migrate.ps1 [--down]

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$rootDir   = Split-Path -Parent $scriptDir
$migrationDir = Join-Path $rootDir "migrations/0001_core"

function Fail {
    param([string]$Message)
    Write-Host "ERROR: $Message" -ForegroundColor Red
    exit 1
}

$down = $false
foreach ($a in $args) {
    if ($a -eq "--down") { $down = $true }
    elseif ($a -in @("-h", "--help", "-?")) {
        Write-Host "Usage: pwsh scripts/migrate.ps1 [--down]"
        exit 0
    }
}

$sqlName = if ($down) { "down.sql" } else { "up.sql" }
$sqlPath = Join-Path $migrationDir $sqlName

if (-not (Test-Path $sqlPath -PathType Leaf)) {
    Fail "Migration file not found: $sqlPath"
}

if (-not (Get-Command podman -ErrorAction SilentlyContinue)) {
    Fail "podman is not installed or not on PATH. Install Podman to run migrations."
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
Write-Host "Migration: $sqlName" -ForegroundColor Cyan

$remoteSql = "/tmp/mangahelf_$sqlName"

# Copy SQL into the container
$cpArgs = @("cp", $sqlPath, "${container}:$remoteSql")
podman @cpArgs
if ($LASTEXITCODE -ne 0) {
    Fail "Failed to copy '$sqlPath' into container '$container' at '$remoteSql'."
}

# Run migration
$psqlArgs = @("exec", $container, "psql", "-U", "mangashelf", "-d", "mangashelf", "-f", $remoteSql)
podman @psqlArgs
if ($LASTEXITCODE -ne 0) {
    $null = podman exec $container rm -f $remoteSql 2>&1
    Fail "Migration '$sqlName' failed in container '$container'."
}

# Cleanup temp file
$null = podman exec $container rm -f $remoteSql 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Warning "Migration applied, but could not remove '$remoteSql' from container '$container'."
}

Write-Host "Migration '$sqlName' applied successfully to container '$container'." -ForegroundColor Green
