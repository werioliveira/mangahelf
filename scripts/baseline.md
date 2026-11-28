# Baseline de desempenho — upload de capítulos (Etapa 0)

Roteiro reproduzível para medir tempo e memória (navegador e API) ao enviar um arquivo de 200 MB pelo fluxo atual (síncrono: a API recebe bytes e processa inline).

## Objetivo

Ter um ponto de partida mensurável antes de qualquer alteração no pipeline de upload. As metas numéricas são definidas após a medição real (Plano, regra 5).

## Pré-requisitos

- API local rodando (`go run ./cmd/api` ou `api.exe`) com `S3_ENDPOINT` apontando para o storage desejado.
- Navegador com DevTools aberto (ou Playwright) para a medição do lado do cliente.
- Um arquivo de teste de 200 MB (gerar sob demanda, não commitar):
  - Windows: `fsutil file createnew testdata\large_200mb.bin 209715200`
  - Linux/macOS: `dd if=/dev/zero of=testdata/large_200mb.bin bs=1m count=200`

## Roteiro de medição (API)

1. Anote o RSS da API antes do teste (`measure-baseline.ps1` captura isso automaticamente).
2. Envie o arquivo de 200 MB pelo endpoint de upload atual.
3. Anote: tempo total da requisição, status HTTP, tamanho do corpo recebido pela API e RSS da API após o teste.
4. Repita 3 vezes e registre a mediana.

## Roteiro de medição (navegador)

1. Abra DevTools → Network, marque "Disable cache".
2. Inicie o upload do arquivo de 200 MB na tela de upload.
3. Anote: tempo até `2xx` da requisição de upload, pico de memória da aba (DevTools → Performance / Task Manager) e se houve travamento da UI.
4. Repita 3 vezes e registre a mediana.

## Resultado (preencher após medição ao vivo)

Não há ambiente vivo garantido neste repositório, então os números abaixo estão vazios de propósito. Não inventar valores.

| Medição | Execução 1 | Execução 2 | Execução 3 | Mediana |
|---|---|---|---|---|
| Tempo total upload 200 MB (API) | | | | |
| Status HTTP da API | | | | |
| RSS da API antes (MB) | | | | |
| RSS da API após (MB) | | | | |
| Variação de RSS da API (MB) | | | | |
| Tempo upload 200 MB (navegador) | | | | |
| Pico de memória da aba (MB) | | | | |
| Bytes de imagem recebidos pela API (MB) | | | | |

## Script de medição

`scripts/measure-baseline.ps1` registra tempo e memória da API em torno de um upload de arquivo grande. Execute com uma instância da API já rodando:

```powershell
pwsh scripts/measure-baseline.ps1 -File testdata\large_200mb.bin -Url http://localhost:8080/admin/upload -Out scripts/baseline-results.md
```

Obs.: o endpoint exato depende da versão atual da API (fluxo síncrono). Ajuste `-Url` ao endpoint real antes de rodar.

## Pendente sem ambiente vivo

- Medição real de tempo e memória do navegador e da API com 200 MB.
- Validação de CORS do storage em navegador de verdade (Playwright).
