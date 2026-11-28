# Runbook — Pipeline de upload de capítulos

## Serviços
- `api` (cmd/api): orquestra lotes/multipart, SSE, publicação.
- `worker` (cmd/worker): consome jobs Asynq `ingest_item` (Redis).
- `reaper` (cmd/reaper): limpeza de multiparts abandonados, lotes parados e objetos órfãos.

## Variáveis relevantes
- `DATABASE_URL`, `REDIS_ADDR`/`CACHE_DRIVER=redis`, `STORAGE_DRIVER=s3`, `S3_*`.
- `ENABLE_WORKER=true` liga o enqueuer Asynq real na API.
- Reaper: `REAPER_INTERVAL` (default 15m), `REAPER_STALE_BATCH_HOURS` (24h),
  `REAPER_ABANDONED_MULTIPART_HOURS` (1h), `REAPER_ORPHAN_PREFIX` (`staging/`),
  `REAPER_METRICS_PORT` (8082).

## Reprocessar item / capítulo
- Fila de mortos (Asynq archived): `GET /admin/uploads/dead`.
- Reprocessar: `POST /admin/uploads/{id}/requeue`.
- Reprocessar um item manualmente: reenfileirar `ingest_item` com `{item_id}` (o worker é idempotente por `upload_item_id`).

## Limpar órfãos
- O `reaper` remove prefixos `staging/` sem item referenciado no banco e aborta multiparts abandonados.
- Execução avulsa: `go run ./cmd/reaper` (faz uma varredura imediata e depois por intervalo).
- Dívida conhecida: se o `upload_id` do multipart não foi persistido no item (Etapa 3), o reaper
  não consegue abortar o multipart no storage; ele limpa o prefixo e marca o item como `cancelled`.

## Reverter uma publicação
- `POST /admin/chapters/{id}/unpublish` (published -> ready).
- Para lote, despublicar cada capítulo; a reversão é por capítulo (não há cópia de imagens; só estado).

## Backup e restauração (SeaweedFS)
- Backup: `weed backup` (filer) ou snapshot dos volumes (`seaweed_volume`).
- Restauração: subir um ambiente limpo, restaurar o filer/volumes e abrir um capítulo para validar.
- Teste de restauração deve ser executado em ambiente isolado antes de produção.

## Observabilidade
- Métricas Prometheus: `/metrics` na API e no reaper (`REAPER_METRICS_PORT`).
- Logs estruturados (slog) com `batch_id`, `item_id`, `chapter_id`.
- Alertas sugeridos: fila parada (Asynq pending alto), disco do SeaweedFS, taxa de falha de ingestão.

## Testes de caos (roteiro)
1. Matar API/worker/Redis/Postgres em momentos diferentes durante um lote: o reaper reconcilia estados presos.
2. Reiniciar o SeaweedFS no meio do processamento: reenfileirar itens afetados.
3. Encher o disco do volume: o sistema deve falhar de forma clara (erro de storage no item).
4. Restaurar backup num ambiente limpo e abrir um capítulo.