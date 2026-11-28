# requires -Version 5.1
# Runner do teste de carga final (Etapa 10).
#
# Gera os 100 CBZs sinteticos (~20 MB cada, 40 paginas, ~2 GB no total) e imprime
# as instrucoes do cenario e um gabarito de metricas para preencher com evidencia
# em ambiente vivo. NAO envia os arquivos de fato: o envio e feito pela UI, com a
# stack (api + worker + redis + postgres + seaweedfs) no ar.
#
# A geracao e protegida pela flag MANGASHELF_GEN_LOAD (igual ao gerador Go):
#   pwsh scripts/run-load-test.ps1                       # so imprime instrucoes
#   $env:MANGASHELF_GEN_LOAD=1; pwsh scripts/run-load-test.ps1
#   pwsh scripts/run-load-test.ps1 -SkipGeneration        # so imprime o roteiro
[CmdletBinding()]
param(
  [string] $Out = "scripts/load-test-results.md",
  [string] $ApiProcessName = "api",
  [switch] $SkipGeneration
)

$ErrorActionPreference = "Stop"

function Write-Section($title) {
  Write-Host ""
  Write-Host "== $title =="
}

Write-Section "Cenario (Plano Etapa 10)"
Write-Host "100 CBZs (~20 MB, 40 paginas, ~2 GB), 5 com problemas propositais."
Write-Host "Enviar tudo de uma vez por uma maquina comum; revisar com o filtro de"
Write-Host "atencao, corrigir os 5 problematicos e publicar os 95 validos."

if ($SkipGeneration) {
  Write-Section "Geracao ignorada (-SkipGeneration)"
}
elseif ($env:MANGASHELF_GEN_LOAD -ne "1") {
  Write-Section "Geracao protegida"
  Write-Host "MANGASHELF_GEN_LOAD nao esta em 1. Nada foi gerado."
  Write-Host "Para gerar os 100 CBZs, defina a flag e rode novamente:"
  Write-Host "  `$env:MANGASHELF_GEN_LOAD='1'; pwsh scripts/run-load-test.ps1"
  Write-Host "Gerar 2 GB leva tempo e espaco em disco; so execute quando for medir."
  exit 0
}
else {
  Write-Section "Gerando 100 CBZs em testdata/load/"
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  go run ./scripts/gen_load_testdata
  $sw.Stop()
  $genSec = [math]::Round($sw.Elapsed.TotalSeconds, 1)
  Write-Host "Geracao concluida em $genSec s."
}

# --- Coleta automatica possivel: RSS da API (se houver processo com esse nome) ---
$rssBefore = "N/A"
$rssAfter = "N/A"
$proc = Get-Process -Name $ApiProcessName -ErrorAction SilentlyContinue
if ($proc) {
  $rssBefore = [math]::Round($proc.WorkingSet64 / 1MB, 2)
  Write-Host "RSS atual da API ($ApiProcessName): $rssBefore MB (sera comparado ao fim do envio)."
}

Write-Section "Roteiro de execucao (ambiente vivo)"
Write-Host "1. Subir a stack: api, worker, redis, postgres e seaweedfs (deploy/docker-compose.yml)."
Write-Host "2. Gerar as fixtures (etapa acima) e confirmar 100 arquivos em testdata/load/."
Write-Host "3. Na tela /admin/series/[id]/upload, arrastar os 100 CBZs e enviar tudo de uma vez."
Write-Host "4. Acompanhar os estados (SSE) e anotar o tempo ate o primeiro capitulo ficar revisavel."
Write-Host "5. Abrir a revisao com o filtro 'Precisa de atencao'; corrigir os 5 com problema."
Write-Host "6. Publicar os 95 capítulos validos e conferir no leitor."
Write-Host "7. Medir a memoria da aba no DevTools (Performance / Task Manager) durante o envio."

if ($proc) {
  $proc2 = Get-Process -Name $ApiProcessName -ErrorAction SilentlyContinue
  if ($proc2) { $rssAfter = [math]::Round($proc2.WorkingSet64 / 1MB, 2) }
}

# --- Gabarito de metricas (preencher com evidencia; nao inventar valores) ---
$lines = @()
$lines += "# Resultado do teste de carga final (Etapa 10)"
$lines += ""
$lines += "Gerado por: scripts/run-load-test.ps1"
$lines += "Data: $(Get-Date -Format 'yyyy-MM-ddTHH:mm:sszzz')"
$lines += ""
$lines += "Status: PENDENTE DE EVIDENCIA EM AMBIENTE VIVO. Nenhum numero abaixo foi medido agora."
$lines += ""
$lines += "## Metas finais (Plano) e evidencia"
$lines += "| Metrica | Meta | Evidencia |"
$lines += "|---|---|---|"
$lines += "| Tempo total de envio (50 Mbps) | < 8 min | |"
$lines += "| Memoria da aba durante o envio | crescimento < 200 MB | |"
$lines += "| Memoria da API (RSS) | variacao < 50 MB | |"
$lines += "| Bytes de imagem pela API/Next | zero | |"
$lines += "| Tempo para processar os 100 | < 15 min (concorrencia 3) | |"
$lines += "| Cap. processados com sucesso | 95/95 validos; 5 com motivo claro | |"
$lines += "| 1o capitulo revisavel | < 30 s apos o fim do envio dele | |"
$lines += "| Objetos orfaos ao final | zero | |"
$lines += "| Reenvio apos queda de rede | so as partes faltantes | |"
$lines += ""
$lines += "## Coleta automatica (nesta execucao)"
$lines += "| Medicao | Valor |"
$lines += "|---|---|"
$lines += "| RSS da API antes (MB) | $rssBefore |"
$lines += "| RSS da API depois (MB) | $rssAfter |"
$lines += ""
$lines += "## Memoria da aba (manual, DevTools)"
$lines += "Abrir DevTools -> Performance, gravar durante o envio e anotar o pico de memoria da aba."
$lines += ""
$lines += "## Checklist de go-live"
$lines += "- [ ] Todas as metas atingidas, com evidencia anexada."
$lines += "- [ ] Revisao e publicacao dos 95 por uma pessoa, com tempo medido."
$lines += "- [ ] Runbook (docs/RUNBOOK.md) validado: reprocessar, limpar orfaos, restaurar backup, reverter publicacao."
$lines += "- [ ] Plano de reversao (UPLOAD_PIPELINE_ENABLED=false) testado."

$outDir = Split-Path -Parent $Out -ErrorAction SilentlyContinue
if ($outDir) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
$lines | Out-File -FilePath $Out -Encoding utf8

Write-Section "Concluido"
Write-Host "Gabarito de metricas gravado em $Out (preencher com evidencia real)."
Write-Host "Trava de go-live: PENDENTE de evidencia em ambiente vivo."