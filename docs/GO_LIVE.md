# Go-live — Teste de carga final (Etapa 10)

Este documento consolida a Etapa 10 do plano: provar o cenário real (100 capítulos,
~2 GB) antes de produção e definir o plano de reversão. A trava de go-live **só fecha
com evidência anexada** (log, print de métrica, saída de teste ou vídeo curto).

> Status atual: **PENDENTE DE EVIDÊNCIA EM AMBIENTE VIVO.** Não há ambiente vivo neste
> repositório; nenhum número das metas foi medido. Preencher a coluna "Evidência" ao
> executar o roteiro e anexar ao PR.

## Cenário do teste de carga

- Gerar 100 CBZs sintéticos (~20 MB cada, 40 páginas, ~2 GB no total), 5 com problemas
  propositais (path traversal), para exercer o filtro de atenção.
- Enviar tudo de uma vez, numa máquina comum com conexão normal (~50 Mbps), pela UI de
  upload (multipart direto ao storage).
- Revisar com o filtro **"Precisa de atenção"**, corrigir os 5 problemáticos e publicar
  os 95 válidos.

Roteiro completo e reproduzível: [`scripts/load_test.md`](../scripts/load_test.md).

## Metas finais e evidência

| Métrica | Meta | Evidência |
| --- | --- | --- |
| Tempo total de envio (conexão de 50 Mbps) | menos de 8 min, dominado pela rede | |
| Memória da aba durante o envio | crescimento menor que 200 MB | |
| Memória da API (RSS) | variação menor que 50 MB | |
| Bytes de imagem pela API ou pelo Next | zero | |
| Tempo para processar os 100 capítulos | menos de 15 min com concorrência 3 | |
| Capítulos processados com sucesso | 95 de 95 válidos; os 5 problemáticos falham com motivo claro | |
| Tempo para o primeiro capítulo ficar revisável | menos de 30 s após o fim do envio dele | |
| Objetos órfãos ao final | zero | |
| Reenvio após derrubar a rede | só as partes faltantes | |

## Passos para executar

1. **Gerar as fixtures** (protegido por flag):
   ```powershell
   $env:MANGASHELF_GEN_LOAD='1'
   go run ./scripts/gen_load_testdata
   ```
2. **Subir a stack**: `api`, `worker`, `redis`, `postgres` e `seaweedfs`
   (`deploy/docker-compose.yml`), com `UPLOAD_PIPELINE_ENABLED=true`.
3. **Enviar**: abrir `/admin/series/[id]/upload`, arrastar os 100 CBZs e enviar tudo de
   uma vez. Acompanhar estados via SSE e cronometrar até o 1º capítulo ficar revisável.
4. **Revisar com o filtro de atenção**: abrir a revisão, filtrar "Precisa de atenção",
   corrigir os 5 capítulos com problema (motivo por item).
5. **Publicar** os 95 válidos e conferir no leitor (ordem, sem salto de layout).
6. **Coletar métricas**: usar `scripts/run-load-test.ps1` (RSS da API e gabarito) e medir
   a memória da aba manualmente no DevTools. Preencher a tabela acima e anexar evidência.

## Plano de reversão

O novo fluxo pode ser desligado **sem perder dados** por uma feature flag:

- `UPLOAD_PIPELINE_ENABLED` (default `true`).
- Com `false`:
  - **API** não enfileira novos jobs e responde `503` (com `Retry-After`) nas rotas de
    escrita de `/admin/batches`; leituras (`GET`) continuam disponíveis.
  - **Worker** pausa o consumo (não inicia o servidor Asynq); os jobs já persistidos no
    Redis não são descartados e voltam a ser consumidos ao reativar a flag.
- Reverter é só reativar `UPLOAD_PIPELINE_ENABLED=true` e reiniciar `api`/`worker`. Nada
  de dado é apagado; o estado continua no Postgres e no storage.

Variável documentada em `deploy/.env.example` e repassada no `deploy/docker-compose.yml`.

## Trava de go-live

- [ ] Todas as metas da tabela atingidas, com evidência anexada. **(pendente)**
- [ ] Revisão e publicação dos 95 capítulos por uma pessoa de verdade, com tempo medido. **(pendente)**
- [ ] Runbook escrito e validado: reprocessar, limpar órfãos, restaurar backup e reverter
      publicação — ver [`docs/RUNBOOK.md`](RUNBOOK.md). **(pendente de validação em ambiente vivo)**
- [ ] Plano de reversão (`UPLOAD_PIPELINE_ENABLED=false`) testado. **(pendente)**

## Referências

- Runbook operacional: [`docs/RUNBOOK.md`](RUNBOOK.md).
- Roteiro do teste de carga: [`scripts/load_test.md`](../scripts/load_test.md).
- Runner de carga: `scripts/run-load-test.ps1`.
- Plano completo: [`docs/Plano de implementação upload de capítulos com travas de teste.md`](Plano%20de%20implementação%20upload%20de%20capítulos%20com%20travas%20de%20teste.md).