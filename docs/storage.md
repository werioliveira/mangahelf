# Storage — SeaweedFS

Configuração atual do storage S3-compatível, conforme `deploy/docker-compose.yml`.

## Serviços (perfil `s3`)

Todos os serviços abaixo só sobem com o perfil `s3`:

`docker compose --profile s3 up -d`

| Serviço | Porta interna | Porta exposta no host | Notas |
|---|---|---|---|
| `seaweed-master` | 9333 | — | Master do SeaweedFS. `-volumeSizeLimitMB=256 -defaultReplication=001` |
| `seaweed-volume` | 8080 | — | Volume (armazena dados dos volumes). `-max=8` volumes |
| `seaweed-filer` | 8888 | — | Filer (namespace + metadados; opcionalmente store externo) |
| `seaweed-s3` | 8333 | 9000:8333 | Gateway S3 compatível. É o endpoint exposto ao host (`S3_ENDPOINT=http://localhost:9000`) |

## Parâmetros relevantes

- `seaweed master`: `-port=9333 -volumeSizeLimitMB=256 -defaultReplication=001`
- `seaweed volume`: `-port=8080 -mserver=seaweed-master:9333 -dir=/data -max=8`
- `seaweed filer`: `-port=8888 -master=seaweed-master:9333`
- `seaweed s3`: `-port=8333 -filer=seaweed-filer:8888`
- CORS do gateway S3: `-cors.allowed-origins=http://localhost:3000,http://localhost:8080`

## Portas

| Porta | Serviço | Exposição |
|---|---|---|
| 9333 | master | interna à rede do compose |
| 8080 | volume | interna à rede do compose |
| 8888 | filer | interna à rede do compose |
| 8333 | gateway S3 | exposta no host como 9000 |
| 9000 | gateway S3 (host) | `S3_ENDPOINT` / `S3_PUBLIC_BASE_URL` no desenvolvimento |

## Perfis do docker compose

- `postgres` — banco (5432)
- `meilisearch` — busca (7700)
- `redis` — cache/fila (6379)
- `imgproxy` — pipeline de imagem (8080 no host)
- `s3` — SeaweedFS completo (master, volume, filer, gateway S3)
- `api` / `worker` — sem perfil, sobem sempre

## Como subir só o storage

```bash
docker compose --profile s3 up -d
```

## CORS

O gateway S3 é iniciado com `-cors.allowed-origins=http://localhost:3000,http://localhost:8080`. Em produção, ajustar para a origem do front e expor o header `ETag` (necessário para `PUT` de partes multipart do navegador). Se a versão do SeaweedFS não suportar CORS por bucket, colocar um reverse proxy (nginx/Caddy) na frente do gateway com esses headers.

## Variáveis de ambiente relacionadas

- `S3_ENDPOINT` — endpoint S3 (ex.: `http://localhost:9000`)
- `S3_PUBLIC_BASE_URL` — URL pública para servir objetos (ex.: `http://localhost:9000`)
- `S3_BUCKET` — bucket (padrão `mangashelf`)
- `S3_ACCESS_KEY` / `S3_SECRET_KEY` — credenciais
- `S3_FORCE_PATH_STYLE=true` — necessário para S3-compatível

## Decisões de produção (Etapa 1)

- Filer store: PostgreSQL (filer persiste metadados no mesmo Postgres) em vez do default LevelDB embarcado — durabilidade e backup unificados. Trade-off: dependência do Postgres disponível antes do filer; latência extra de metadata.
- Replicação: `-defaultReplication=001` (uma réplica) para homologação; produção recomenda `110`/`111` conforme número de volumes.
- Credenciais: uma API/worker com RW e outra read-only para servir imagens; criar via weed shell/config (não subido de fato).
- TTL staging/: expiração documentada; limpeza via DeletePrefix; métricas Prometheus habilitar conforme docs do SeaweedFS.
- CORS: nginx na frente do gateway (deploy/nginx/s3-cors.conf) expondo ETag para PUT de http://localhost:3000 quando a versão não suportar CORS por bucket.
