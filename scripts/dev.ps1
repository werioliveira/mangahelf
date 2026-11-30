# scripts/dev.ps1
# Inicia backend, worker, reaper e frontend em paralelo (mesmo que `npm run dev`).
# Requer: concurrently instalado (npm install concurrently)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$rootDir = Split-Path -Parent $scriptDir

Write-Host "Iniciando MangaShelf (backend + worker + reaper + frontend) ..." -ForegroundColor Cyan

Set-Location $rootDir

# Verifica se o concurrently está disponível
if (-not (Get-Command concurrently -ErrorAction SilentlyContinue)) {
    Write-Host "Instalando concurrently..." -ForegroundColor Yellow
    npm install -g concurrently
}

Start-Process pwsh -ArgumentList "-File", (Join-Path $scriptDir "dev-backend.ps1") -WindowStyle Normal
Start-Process pwsh -ArgumentList "-File", (Join-Path $scriptDir "dev-worker.ps1") -WindowStyle Normal
Start-Process pwsh -ArgumentList "-File", (Join-Path $scriptDir "dev-reaper.ps1") -WindowStyle Normal
Start-Process pwsh -ArgumentList "-File", (Join-Path $scriptDir "dev-frontend.ps1") -WindowStyle Normal

Write-Host "Serviços iniciados em janelas separadas." -ForegroundColor Green
Write-Host "API:      http://localhost:8080" -ForegroundColor Gray
Write-Host "Frontend: http://localhost:3000" -ForegroundColor Gray
Write-Host "Worker:   job de ingestão (Asynq/Redis)" -ForegroundColor Gray
Write-Host "Reaper:   jobs órfãos + scheduler de capítulos agendados" -ForegroundColor Gray
