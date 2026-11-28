# Roadmap: pipeline de upload de capítulos

Stack: Next.js (admin e leitor), Go (API e worker), PostgreSQL, Redis e SeaweedFS. As estimativas assumem uma pessoa desenvolvendo e servem só como ordem de grandeza.

## Objetivo

Permitir que o admin crie uma série e envie conteúdo em qualquer formato (zip, cbz, 7z, rar, pastas ou imagens soltas), revise e reordene páginas e capítulos antes de publicar, com o SeaweedFS confiável como armazenamento. Tudo entra como rascunho e só chega ao leitor depois de uma publicação explícita.

## Decisões de arquitetura

| Tema | Decisão | Motivo |
| --- | --- | --- |
| Upload | Navegador registra itens no lote e marca como completo; a API enfileira o processamento | A API não precisa ser proxy de arquivos gigantes; o worker consome do staging |
| Fila | River (Postgres) em `cmd/worker` | Jobs idempotentes, retentativas e múltiplos workers sobre o mesmo banco; sem dependência do Redis para filas |
| Fonte da verdade | PostgreSQL | Tudo fica no banco; o worker reconstrói o estado a partir dele |
| Extração | `archive/zip` para zip e cbz; limites de arquivos, tamanho descompactado e razão de compressão (zip bomb) | Cobrir os formatos mais usados sem cgo no worker |
| Imagens | Manter arquivo original (jpg/png/webp/avif/gif/bmp/tiff); validar por `image.DecodeConfig`; miniaturas JPEG em Go puro (`image/jpeg`); WebP/AVIF fica para depois via imgproxy | Não quebra nada no build e o leitor consome o original pelo imgproxy |
| Progresso | SSE da API Go (`GET /admin/batches/:id/events`, polling de 800 ms) | Mais simples que WebSocket e suficiente aqui |
| Front | Tela de revisão em `/admin/series/[id]/review` e toggle `publication_status` no formulário da série | Revisar, renomear e publicar capítulos antes de disponibilizar ao leitor |
| Chaves no storage | `staging/{batch}/{item}/...` e `series/{serie}/chapters/{cap}/0001-{hash}.{ext}` | Staging é descartável; chaves finais imutáveis permitem cache longo |

## Status atual (implementado)

- `internal/jobs/ingest.go`: argumentos do job `ingest_item`.
- `cmd/worker/main.go`: worker River que processa `ingest_item`, baixa do staging, extrai/valida imagens (zip e soltas), ordena naturalmente, detecta número de capítulo, grava capítulo + páginas com hash e miniaturas JPEG, atualiza `upload_items` para `ready` e `chapters` para `ready`. Janitor de staging por TTL.
- `migrations/0018_worker_states`: adiciona estado `ready` a `chapters` e `chapter_id` em `upload_items` (idempotência do worker).
- `cmd/api/main.go`: inicializa o cliente River, roda as migrations do River e expõe `apiRiverClient`; enfileira o job ao completar um item de upload.
- `internal/adapters/httpapi/upload.go`: `completeItem` enfileira o processamento; `events` emite SSE com status de itens e do lote.
- `apps/web/app/(admin)/admin/series/[id]/review/page.tsx`: tela de revisão com thumbnails de páginas, renomear capítulo, publicar capítulo/lote e reordenar visualmente.
- `apps/web/app/(admin)/admin/series/[id]/page.tsx`: `publication_status` virou toggle (Rascunho / Publicado) na seção Classificação.

**Pronto quando:** enviar arquivos no upload gera capítulos e páginas no banco, visíveis na tela de revisão, e publicá-los os disponibiliza ao leitor.

## Fase 0: Diagnóstico e capas (1 a 2 dias)

A capa quebrada na página da série indica que a leitura de imagens ponta a ponta ainda não funciona. Resolver isso antes de construir o upload.

- Conferir o que `coverUrl()` devolve e se o host é alcançável pelo navegador.
- Adicionar o host do SeaweedFS em `images.remotePatterns` no `next.config`.
- Decidir como as imagens serão servidas: Next Image direto, ou nginx/CDN na frente do gateway S3.
- Inventariar a config atual do SeaweedFS (master, volume, filer, S3) e como o upload de capa funciona hoje.

**Pronto quando:** uma capa existente aparece na página da série, na home e no admin.

## Fase 1: Fundação do SeaweedFS e storage (3 a 5 dias)

- Subir master, volume server, filer e gateway S3 no docker-compose com volumes persistentes e health checks.
- Escolher o store do filer para produção (PostgreSQL ou Redis em vez do store embutido) e definir a replicação (por exemplo `001`) e o limite de tamanho de volume.
- Expor somente o gateway S3, nunca master ou volume.
- Criar credenciais S3 separadas: uma para a API/worker e outra só leitura, se fizer sentido.
- Configurar CORS no bucket para o upload direto do navegador.
- Criar um pacote Go `storage` com interface pequena: iniciar multipart, assinar parte, completar, abortar, copiar, deletar prefixo, URL pública.
- Política de limpeza do `staging/` por TTL (regra de path no filer) mais um job de varredura como segunda barreira.
- Métricas Prometheus e alertas de volume cheio.

**Pronto quando:** teste automatizado sobe, copia e apaga um arquivo de 2 GB pelo gateway; reiniciar o volume server não perde dados.

## Fase 2: Modelo de dados e API de lotes (1 semana)

Tabelas principais:

- `upload_batches`: série, usuário, status (`uploading`, `processing`, `review`, `published`, `failed`), criado em.
- `upload_items`: lote, nome original, tipo (archive, folder, image), chave de staging, tamanho, status, mensagem de erro.
- `chapters`: ganha `status` (`draft`, `processing`, `ready`, `published`), número como `numeric(8,2)` para capítulos como 12.5, `UNIQUE (series_id, number)`, acesso e data de liberação.
- `chapter_pages`: capítulo, posição, chave no storage, largura, altura, bytes, checksum.

Endpoints Go (todos exigindo papel admin):

- `POST /admin/batches` cria o lote.
- `POST /admin/batches/:id/items` registra o arquivo e inicia o multipart; retorna `uploadId` e URLs das partes.
- `POST /admin/batches/:id/items/:item/complete` finaliza o multipart e enfileira o processamento.
- `GET /admin/batches/:id` devolve capítulos e páginas detectados; `GET /admin/batches/:id/events` é o stream SSE.
- `PATCH` de capítulos e páginas (renomear, renumerar, reordenar, mover, remover) e `POST /admin/batches/:id/publish`.

**Pronto quando:** o fluxo completo funciona via curl e com testes de integração, sem front.

## Fase 3: Upload no admin (1 semana)

- Rota `/admin/series/[id]/upload` com área de arrastar e soltar para arquivos, pastas e imagens.
- Fila de envio no cliente com concorrência limitada, progresso por arquivo, pausa, cancelamento e retomada.
- Pastas viram capítulos pela estrutura (`Cap 1/`, `Cap 2/`); imagens soltas formam um capítulo único a ser nomeado.
- Validação antes de enviar: extensões permitidas, tamanho máximo, limite de arquivos por lote.
- Lista de itens com status vindo do SSE e erro legível por item, com botão de tentar de novo.

**Pronto quando:** enviar 20 arquivos de 200 MB cada, com queda de conexão no meio, termina sem perda e sem duplicar.

## Fase 4: Worker de ingestão (1,5 semana)

Cada item vira um job Asynq idempotente:

1. Baixar do staging em arquivo temporário (nunca carregar tudo em memória).
2. Extrair com limites: máximo de arquivos, tamanho descompactado, razão de compressão (zip bomb), bloqueio de path traversal (zip-slip), detecção de arquivo com senha.
3. Ignorar lixo (`__MACOSX`, `.DS_Store`, `Thumbs.db`) e aceitar só imagens reais, validadas por `image.DecodeConfig`.
4. Ordenação natural dos nomes (2 antes de 10).
5. Detectar o número do capítulo por regex no nome do arquivo ou da pasta (`Cap 12`, `ch.12.5`, `Chapter_012`); marcar como "precisa de revisão" quando houver ambiguidade.
6. Converter para WebP, gerar miniaturas, gravar `chapter_pages` com dimensões e checksum.
7. Atualizar status e publicar o evento de progresso.

Adicionar zip e cbz primeiro, depois 7z e rar, cada um com seus arquivos de teste problemáticos.

**Pronto quando:** uma pasta com 50 capítulos em arquivos mistos gera 50 capítulos em `draft` com páginas na ordem certa, e um arquivo corrompido falha só o item dele.

## Fase 5: Tela de revisão (1,5 a 2 semanas)

A tela mais importante do fluxo.

- Duas colunas: capítulos detectados à esquerda e grade de páginas à direita.
- Reordenar páginas e capítulos por arrastar, com alternativa por teclado.
- Renomear e renumerar capítulo, remover páginas, mover páginas entre capítulos, definir capa do capítulo.
- Ações em lote: renumerar em sequência, aplicar acesso (público, VIP, antecipado com data) a vários capítulos.
- Avisos visíveis: número duplicado, buraco na numeração, página muito pequena ou de proporção estranha, item com erro.
- Grade virtualizada e miniaturas carregadas sob demanda.
- Alterações salvas com debounce, com indicador de "salvo".

**Pronto quando:** revisar e reordenar 30 capítulos de 80 páginas sem travar e sem perder alterações ao recarregar.

## Fase 6: Publicação e leitor (1 semana)

- Publicação idempotente: copiar de `staging/` para o caminho final, depois virar o status em uma única transação no Postgres, e só então limpar o staging. Se falhar no meio, repetir é seguro.
- Invalidar cache e atualizar `updated_at` da série, que alimenta a home.
- Leitor usando largura e altura das páginas para reservar espaço antes do carregamento.
- Headers de cache longos (`immutable`) nas imagens finais.
- Exclusão de capítulo e de série removendo também os objetos do storage.

**Pronto quando:** publicar um lote aparece na home e no leitor imediatamente, e excluir um capítulo libera o espaço no SeaweedFS.

## Fase 7: Robustez e operação (1 semana)

- Reaper de órfãos: multiparts abortados, lotes antigos, objetos sem referência no banco.
- Retentativas com backoff e fila de mortos visível no admin.
- Logs estruturados com `batch_id` e `item_id`, métricas de duração e falhas por etapa.
- Deduplicação por checksum: avisar quando um capítulo idêntico já foi enviado.
- Rate limit e quota por usuário admin.
- Backup do SeaweedFS (`filer.backup` ou replicação para outro disco/região) e teste de restauração.
- Suíte de testes com arquivos hostis: zip bomb, nomes com unicode e caminhos absolutos, RAR com senha, imagem truncada, 7z enorme.

**Pronto quando:** a lista de testes de caos abaixo passa.

## Testes de caos do storage

- Subir 2 GB, derrubar a rede no meio e retomar.
- Reiniciar o volume server durante o envio.
- Enviar 50 capítulos em paralelo.
- Matar o worker no meio de um item e confirmar que o job reexecuta sem duplicar páginas.
- Excluir um capítulo e conferir que os objetos saíram do SeaweedFS.

## Riscos principais

| Risco | Mitigação |
| --- | --- |
| Suporte a RAR5 e 7z em Go ser incompleto | Provar na Fase 0/1 com arquivos reais; manter `7zz` no container como fallback |
| Memória e disco do worker em arquivos grandes | Streaming, arquivos temporários, limite de concorrência por worker |
| Detecção errada de número de capítulo | Sempre passar pela tela de revisão e destacar os casos ambíguos |
| libvips exigir cgo e complicar o build | Imagem Docker dedicada para o worker; alternativa: CLI `vips` |
| Perda de dados no SeaweedFS | Replicação, backup testado e métricas de volume |

## Extras para depois

- Importar de URL ou de outra fonte.
- Versionamento de capítulo (substituir páginas mantendo histórico).
- Detecção automática de páginas duplicadas ou em branco.
- Agendamento de publicação.
- Lotes com aprovação por mais de uma pessoa.

## Ordem recomendada e marcos

1. **Marco A (Fases 0 e 1):** imagens servidas corretamente e storage sólido.
2. **Marco B (Fases 2 a 4):** enviar arquivos e ver capítulos detectados no banco.
3. **Marco C (Fases 5 e 6):** revisar, publicar e ler.
4. **Marco D (Fase 7):** pronto para uso diário com volume real.

## Perguntas em aberto

- Qual é o formato final das imagens: manter o original ou converter tudo para WebP?
- Haverá mais de uma pessoa fazendo upload ao mesmo tempo (quota, permissões por série)?
- Qual o tamanho típico e máximo de um lote?
- O leitor será rolagem vertical (webtoon), paginado, ou ambos?
- Já existe backup do SeaweedFS hoje?
