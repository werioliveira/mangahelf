# scripts/dev-worker.ps1
# Inicia o worker Asynq/Redis do MangaShelf em modo desenvolvimento.
# Requer: DATABASE_URL, REDIS_ADDR, STORAGE_DRIVER definidas (ou use .env)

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

$port = (Get-Item -Path "env:PORT" -ErrorAction SilentlyContinue).Value
if (-not $port) { $port = "8080" }

Write-Host "Iniciando MangaShelf worker (Asynq/Redis) ..." -ForegroundColor Cyan
Write-Host "DATABASE_URL: $((Get-Item -Path "env:DATABASE_URL").Value)" -ForegroundColor Gray
$redisAddr = (Get-Item -Path "env:REDIS_ADDR" -ErrorAction SilentlyContinue).Value
if (-not $redisAddr) { $redisAddr = "localhost:6379"; Set-Item -Path "env:REDIS_ADDR" -Value $redisAddr }
Write-Host "REDIS_ADDR: $redisAddr" -ForegroundColor Gray

Set-Location $rootDir
go run ./cmd/worker