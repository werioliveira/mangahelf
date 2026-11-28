# requires -Version 5.1
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string] $File,
  [Parameter(Mandatory = $true)][string] $Url,
  [string] $Out = "scripts/baseline-results.md",
  [string] $ApiProcessName = "api",
  [int] $TimeoutSec = 900
)

$ErrorActionPreference = "Stop"

if (!(Test-Path -LiteralPath $File)) {
  throw "Arquivo nao encontrado: $File"
}

$fileSizeMB = [math]::Round((Get-Item -LiteralPath $File).Length / 1MB, 2)

$procBefore = Get-Process -Name $ApiProcessName -ErrorAction SilentlyContinue
$rssBeforeMB = if ($procBefore) { [math]::Round($procBefore.WorkingSet64 / 1MB, 2) } else { "N/A" }

$stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
$status = "N/A"
$responseBytes = 0
$errorDetail = $null

try {
  $res = Invoke-WebRequest -Method POST -Uri $Url -InFile $File -ContentType "application/octet-stream" -TimeoutSec $TimeoutSec -UseBasicParsing
  $status = $res.StatusCode
  $responseBytes = [math]::Round(([string]::Length($res.Content) / 1MB), 2)
} catch {
  $errorDetail = $_.Exception.Message
  if ($_.Exception.Response -is [System.Net.HttpWebResponse]) {
    $status = [int]$_.Exception.Response.StatusCode
  }
} finally {
  $stopwatch.Stop()
}

$elapsedMs = $stopwatch.ElapsedMilliseconds

$procAfter = Get-Process -Name $ApiProcessName -ErrorAction SilentlyContinue
$rssAfterMB = if ($procAfter) { [math]::Round($procAfter.WorkingSet64 / 1MB, 2) } else { "N/A" }
$rssDeltaMB = if ($rssBeforeMB -is [float] -and $rssAfterMB -is [float]) { [math]::Round($rssAfterMB - $rssBeforeMB, 2) } else { "N/A" }

$lines = @()
$lines += "# Resultado da medicao de baseline"
$lines += ""
$lines += "Gerado por: scripts/measure-baseline.ps1"
$lines += "Data: $(Get-Date -Format 'yyyy-MM-ddTHH:mm:sszzz')"
$lines += ""
$lines += "## Configuracao"
$lines += "| Item | Valor |"
$lines += "|---|---|"
$lines += "| Arquivo de teste | $File |"
$lines += "| Tamanho do arquivo (MB) | $fileSizeMB |"
$lines += "| Endpoint da API | $Url |"
$lines += "| Processo da API | $ApiProcessName |"
$lines += ""
$lines += "## Resultado"
$lines += "| Medicao | Valor |"
$lines += "|---|---|"
$lines += "| Tempo total do upload (ms) | $elapsedMs |"
$lines += "| Status HTTP da API | $status |"
$lines += "| RSS da API antes (MB) | $rssBeforeMB |"
$lines += "| RSS da API apos (MB) | $rssAfterMB |"
$lines += "| Variacao de RSS da API (MB) | $rssDeltaMB |"
$lines += "| Corpo da resposta (MB) | $responseBytes |"
if ($errorDetail) {
  $lines += "| Erro | $errorDetail |"
}
$lines += ""
$lines += "## Tabela consolidada (preencher apos repeticoes)"
$lines += ""
$lines += "| Medicao | Execucao 1 | Execucao 2 | Execucao 3 | Mediana |"
$lines += "|---|---|---|---|---|"
$lines += "| Tempo total upload 200 MB (API) | | | | |"
$lines += "| Status HTTP da API | | | | |"
$lines += "| RSS da API antes (MB) | | | | |"
$lines += "| RSS da API apos (MB) | | | | |"
$lines += "| Variacao de RSS da API (MB) | | | | |"
$lines += "| Tempo upload 200 MB (navegador) | | | | |"
$lines += "| Pico de memoria da aba (MB) | | | | |"
$lines += "| Bytes de imagem recebidos pela API (MB) | | | | |"
$lines += ""
$lines += "## Navegador (medicao manual)"
$lines += "Abrir DevTools -> Network (cache desativado), enviar o arquivo de 200 MB na tela de upload e anotar o tempo da requisicao e o pico de memoria da aba (Performance / Gerenciador de Tarefas do navegador). Repetir 3 vezes."
$lines += ""
$lines += "## Pendente sem ambiente vivo"
$lines += "- Medicao real de tempo e memoria do navegador e da API com 200 MB."
$lines += "- Validacao de CORS do storage em navegador de verdade (Playwright)."

$outDir = Split-Path -Parent $Out -ErrorAction SilentlyContinue
if ($outDir) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }

$lines | Out-File -FilePath $Out -Encoding utf8

Write-Host "Resultado gravado em $Out"
Write-Host "Tempo: $elapsedMs ms | Status: $status | RSS antes: $rssBeforeMB MB | RSS apos: $rssAfterMB MB | Delta: $rssDeltaMB MB"
