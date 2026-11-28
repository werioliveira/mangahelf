# Teste de carga final — roteiro (Etapa 10)

Roteiro reproduzível do teste de carga que antecede o go-live. O objetivo é provar o
cenário real (100 capítulos, ~2 GB) antes de usar em produção. Ver metas e trava em
[`docs/GO_LIVE.md`](../docs/GO_LIVE.md).

> Este roteiro **não executa** o envio automaticamente. O envio é feito pela UI de
> upload, com a stack no ar, para medir memória da aba e da API em condições reais.

## Pré-requisitos

- Stack no ar: `api`, `worker`, `redis`, `postgres` e `seaweedfs`
  (`deploy/docker-compose.yml`).
- `UPLOAD_PIPELINE_ENABLED=true` (padrão) para o fluxo novo estar ativo.
- Espaço em disco para ~2 GB de fixtures.

## 1. Gerar as fixtures

O gerador é protegido pela flag `MANGASHELF_GEN_LOAD` (não roda por acidente):

```powershell
$env:MANGASHELF_GEN_LOAD='1'
go run ./scripts/gen_load_testdata
```

Gera 100 CBZs (`cbz_001.cbz` … `cbz_100.cbz`), ~20 MB cada, 40 páginas, em
`testdata/load/`. Cinco deles (a cada 20) contêm um problema proposital
(`../../escape.jpg`, path traversal) para exercer o filtro de atenção.

## 2. Executar e medir

Com a stack no ar e as fixtures geradas, use o runner, que imprime o roteiro e
grava um gabarito de métricas:

```powershell
$env:MANGASHELF_GEN_LOAD='1'
pwsh scripts/run-load-test.ps1
# ou, para só imprimir o roteiro sem gerar:
pwsh scripts/run-load-test.ps1 -SkipGeneration
```

Passos manuais durante o envio:

1. Abrir `/admin/series/[id]/upload` e arrastar os 100 CBZs; enviar tudo de uma vez.
2. Acompanhar os estados via SSE; cronometrar até o **primeiro** capítulo ficar revisável.
3. Anotar o **tempo total** de envio (meta: < 8 min em 50 Mbps).
4. No DevTools → Performance, medir o **pico de memória da aba** (meta: crescimento < 200 MB).
5. Medir o **RSS da API** antes/depois (meta: variação < 50 MB). O runner captura isso
   automaticamente se houver um processo chamado `api`.
6. Confirmar que a API/Next **não recebem bytes de imagem** (só JSON; corpo < 1 MB).

## 3. Revisar e publicar

1. Abrir a revisão com o filtro **"Precisa de atenção"**.
2. Corrigir os 5 capítulos com problema (o motivo aparece por item).
3. Publicar os 95 válidos e conferir no leitor (ordem, sem salto de layout).
4. Medir o tempo de uma pessoa revisar/publicar os 95 (meta da trava de go-live).

## 4. Registrar evidência

Preencher o gabarito em `scripts/load-test-results.md` (gerado pelo runner) e anexar
logs/prints à descrição do PR. **Não inventar métricas**: sem ambiente vivo, a trava
de go-live permanece pendente de evidência.

## Reversão

Para desligar o novo fluxo sem perder dados, ver o plano de reversão em
[`docs/GO_LIVE.md`](../docs/GO_LIVE.md) (`UPLOAD_PIPELINE_ENABLED=false`).