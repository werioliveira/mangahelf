# scripts/dev-reaper.ps1
# Inicia o reaper/scheduler do MangaShelf (jobs órfãos + publicação de capítulos agendados).
# Requer: DATABASE_URL, REDIS_ADDR definidas (ou use .env)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$rootDir = Split-Path -Parent $scriptDir

# Carrega .env se existir
$envFile = Join-Path $rootDir ".env"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        if ($_ -match "^([^=]+)=(.*)$") {
            Set-Item -Path "env:$($Matches[1])" -Value $Matches[2]
        }
    }
}

Write-Host "Iniciando MangaShelf reaper (jobs órfãos + scheduler de agendados) ..." -ForegroundColor Cyan
Write-Host "DATABASE_URL: $((Get-Item -Path "env:DATABASE_URL").Value)" -ForegroundColor Gray
$redisAddr = (Get-Item -Path "env:REDIS_ADDR" -ErrorAction SilentlyContinue).Value
if (-not $redisAddr) { $redisAddr = "localhost:6379"; Set-Item -Path "env:REDIS_ADDR" -Value $redisAddr }
Write-Host "REDIS_ADDR: $redisAddr" -ForegroundColor Gray

Set-Location $rootDir
go run ./cmd/reaper