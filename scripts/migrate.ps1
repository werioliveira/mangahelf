# scripts/migrate.ps1
# Runs the MangaShelf database migration inside the podman postgres container.
# Usage: pwsh scripts/migrate.ps1 [--down]

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$rootDir   = Split-Path -Parent $scriptDir
$migrationDir = Join-Path $rootDir "migrations"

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

if (-not (Get-Command podman -ErrorAction SilentlyContinue)) {
    Fail "podman is not installed or not on PATH. Install Podman to run migrations."
}

# Detect running container (name contains "postgres", fall back to any running container)
$names = podman ps --format '{{.Names}}' 2>&1
if ($LASTEXITCODE -ne 0) {
    Fail "Could not list podman containers (is the podman daemon running?): $names"
}

$container = $null
if ($names) {
    $container = ($names | Where-Object { $_ -like "*postgres*" } | Select-Object -First 1)
}
if (-not $container -and $names) {
    $container = ($names | Select-Object -First 1)
}
if (-not $container) {
    Fail "No running podman container with 'postgres' in name was found. Start the database container first."
}

Write-Host "Container: $container" -ForegroundColor Cyan

# Get all migration directories sorted
$migrationDirs = Get-ChildItem -Path $migrationDir -Directory | Sort-Object Name

if ($down) {
    $migrationDirs = $migrationDirs | Sort-Object Name -Descending
}

foreach ($dir in $migrationDirs) {
    $sqlName = if ($down) { "down.sql" } else { "up.sql" }
    $sqlPath = Join-Path $dir.FullName $sqlName
    if (-not (Test-Path $sqlPath -PathType Leaf)) {
        Write-Host "Skipping $($dir.Name) (no $sqlName)" -ForegroundColor Yellow
        continue
    }

    Write-Host "Applying $($dir.Name)/$sqlName ..." -ForegroundColor Cyan
    $remoteSql = "/tmp/mangahelf_$($dir.Name)_$sqlName"

    $cpArgs = @("cp", $sqlPath, "${container}:$remoteSql")
    podman @cpArgs
    if ($LASTEXITCODE -ne 0) {
        Fail "Failed to copy '$sqlPath' into container '$container'."
    }

    $psqlArgs = @("exec", $container, "psql", "-U", "mangashelf", "-d", "mangashelf", "-f", $remoteSql)
    podman @psqlArgs
    if ($LASTEXITCODE -ne 0) {
        $null = podman exec $container rm -f $remoteSql 2>&1
        Fail "Migration '$($dir.Name)/$sqlName' failed in container '$container'."
    }

    $null = podman exec $container rm -f $remoteSql 2>&1
    Write-Host "  OK" -ForegroundColor Green
}

Write-Host "All migrations applied successfully." -ForegroundColor Green
