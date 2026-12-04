# Changelog — MangaShelf

## Unreleased
### Alterado
- **Botões de ação da página `manga/[slug]` menores, reposicionados e sem layout shift**: `SeriesContinueButton`, `FollowButton` e `FavoriteButton` agora usam tamanho compacto (`h-8`, `rounded-lg`, `text-xs`, larguras mínimas fixas) e foram movidos para uma linha de ações logo abaixo dos metadados (antes da avaliação/sinopse). Como são renderizados condicionalmente (estado de loading/dados), adicionado `components/ButtonSkeleton.tsx` (placeholder `animate-pulse` com as mesmas dimensões) renderizado enquanto cada botão carrega — `SeriesContinueButton` deixou de retornar `null` no loading — evitando quebra de layout.
- **Rebranding dos botões "Favoritar" e "Seguir/Salvar" na página `manga/[slug]`**: `FavoriteButton` e `FollowButton` alinhados ao design system (altura `h-9`, `rounded-xl`, `font-semibold`, estados ativos com borda/superfície translúcida e ícone preenchido com leve `scale`). Favorito ativo usa tom rose; Seguir ativo usa tom primary; repouso usa estilo outline consistente com os demais CTAs do herói.

### Corrigido
- **Erro `Cannot read properties of null (reading 'getBoundingClientRect')` no `TooltipBox`** (tooltips dos botões de favorito/seguir em `manga/[slug]`): o `e.currentTarget` era lido dentro do `setTimeout`, mas o React nula o `currentTarget` após o handler. Agora o elemento é capturado antes do timer (`const el = e.currentTarget`) e usado no `getBoundingClientRect`, com guarda contra `null`.
- **Removida a exibição de rating (estrelas) no `RankRow`** (lista de views/popularidade do `PopularList`): mantida apenas a contagem de views (ícone de olho).
- **`PopularList` não exibia dados (ranking vazio)**: o componente cliente `components/PopularList.tsx` importava `fetchRanking` de `lib/api.server.ts`, que é server-only (usa `next/headers` `cookies()` e `API_INTERNAL_URL`) e lançava exceção no navegador — o `catch` caía para `[]` ("Nenhuma leitura neste período"). Adicionado `fetchRanking`/`RankingSeries`/`RankingResponse` ao módulo cliente `lib/api.ts` (usa `API_URL` via `fetchAuth`, com CORS via `EXTRA_ORIGINS`) e `PopularList` passou a consumi-lo. O endpoint `GET /ranking` já retornava dados reais; a migration `0025_series_views` estava aplicada e as views sendo gravadas.
- **Erro 404 em comentários de capítulos (`GET/POST /chapters/{chapter_id}/comments`)**: o `ChapterCommentHandler` existia em `internal/adapters/httpapi/chapter_comments.go` mas não estava registrado em `cmd/api/main.go`, então o backend devolvia 404 nos endpoints de comentários. Adicionada a instância de `ChapterCommentService` e o registro das rotas do handler, seguindo o padrão dos demais handlers.

### Adicionado
- **Moderação de relatos** (Feature #8 do plano `docs/Plano novas features.md`):
  - Migration `0033_reports`: tabela `reports` (`id`, `reporter_id`, `target_type` [`comment`], `target_id`, `reason`, `status` [`pending`|`resolved`|`dismissed`], `created_at`, `resolved_at`, `resolved_by`) com índice único `(reporter_id, target_type, target_id)` evitando denúncia duplicada e índices de status/alvo. Foco em **comentários** (conteúdo gerado por usuários)
  - Serviço Go `internal/services/reports.go`: `CreateReport` (valida alvo [`comment`], motivo, comentário existente e proíbe denunciar o próprio comentário), `ListReports(status, cursor, limit)` com paginação por cursor, `ResolveReport`, `DismissReport` (admin não pode processar a própria denúncia) e `CountPendingReports`
  - Handlers HTTP `internal/adapters/httpapi/reports.go`: `POST /reports` (autenticado), `GET /admin/reports` e `GET /admin/reports/pending-count` (permissão `report.view`), `POST /admin/reports/{id}/resolve` e `POST /admin/reports/{id}/dismiss` (permissão `report.handle`); rotas registradas em `cmd/api/main.go`
  - Frontend Next.js: componente `ReportButton` (modal com motivo/detalhes) adicionado a cada comentário; página `/admin/reports` com tabela, filtro por status (segmented) e ações resolver/dispensar; item "Denúncias" no menu admin com badge de contagem de pendentes (`usePendingReportsCount`)
  - Tipos e hooks SWR em `lib/api.ts` (`Report`, `createReport`, `useAdminReports`, `resolveReport`, `dismissReport`, `usePendingReportsCount`)
  - Casos de borda: denúncia anônima não permitida; usuário não denuncia o próprio comentário nem repete denúncia do mesmo comentário; admin não resolve/dispensar a própria denúncia
- **Recomendações** (Feature #5 do plano `docs/Plano novas features.md`):
  - Serviço Go `internal/services/recommendations.go`:
    - `GetRecommendationsForUser`: recomendações personalizadas baseadas nos gêneros das séries seguidas/avaliadas bem (rating >= 4), séries com alta avaliação pública (rating >= 4.0 e >= 5 avaliações), e séries semelhantes por tags das séries bem avaliadas
    - `GetSimilarSeries`: endpoint público para séries similares por gênero (demography), tags e tipo (manga/manhwa/manhua)
    - Fallback para séries populares quando não há histórico suficiente
    - Ordenação por score de relevância e paginação com cursor
  - Handlers HTTP: `GET /me/recommendations?cursor=&limit=` (autenticado) e `GET /recommendations?series_id=` (público)
  - Frontend Next.js: seção "Recomendados para você" no home (usuário logado) com componente `RecommendedForYou`; seção "Séries similares" na página da série com componente `SimilarSeries`
  - Componentes reutilizáveis com skeleton loading, tags coloridas, razão da recomendação e score
  - Tipos TypeScript compartilhados em `lib/api-types.ts` e hooks SWR em `lib/api.ts`
  - Casos de borda: usuário novo sem histórico mostra populares; sem similar suficiente mostra em alta

- **Seguir série com notificações** (Feature #1 do plano `docs/Plano novas features.md`):
  - Migration `0031_series_follows`: tabela `series_follows` com `user_id`, `series_id`, `followed_at`, `notified_until`, `last_notified_chapter_number` (PK composta)
  - Serviço Go `internal/services/series_follows.go`: `Follow`, `Unfollow`, `IsFollowing`, `ListFollows`, `GetFollowsToNotify`, `GetFollowsToNotifyForUser`, `UpdateNotifiedUntil`
  - Handlers HTTP: `POST /me/follows/{series_id}`, `DELETE /me/follows/{series_id}`, `GET /me/follows`, `GET /me/notifications`
  - Frontend: botão "Seguir/Seguindo" na página da série (`FollowButton`), ícone de sino com badge na navbar (`NotificationBell` atualizado para consumir API real), página `/me/notificacoes` com lista de novos capítulos das séries seguidas, link no menu do perfil
- **Correções e melhorias no recurso "Seguir série"**:
  - API contract: JSON response fields agora usam camelCase (ex: `seriesId`, `coverStorageKey`, `followedAt`, `lastNotifiedChapterNumber`, `chapterNumber`, `chapterTitle`, `seriesId`, `seriesTitle`, `seriesSlug`, `createdAt`, `nextCursor`)
  - Cover URLs: handlers retornam URLs completas via `/api/media/cover/{storageKey}` em vez de apenas storage keys
  - Cursor pagination: migrado para usar helpers compartilhados `ParseCursor`/`EncodeCursor` (base64 + RFC3339Nano) para consistência com `reading_history`
  - Sentinel errors: `ErrFollowUserNotFound` e `ErrFollowSeriesNotFound` mapeados para HTTP 404 (em vez de 400)
  - Migration: `last_notified_chapter_number` agora `NOT NULL DEFAULT 0`; removido índice parcial redundante; adicionado índice composto `(user_id, notified_until, last_notified_chapter_number)` para queries de notificação
  - Rate limiting: endpoints `/me/follows/*` e `/me/notifications` agora protegidos (60 req/min por IP)
  - Re-follow: não reseta mais `notified_until` e `last_notified_chapter_number` (mantém progresso de notificação)
  - Deduplicação: `GetFollowsToNotify` e `GetFollowsToNotifyForUser` compartilham lógica via helper privado `getFollowsToNotify`
  - Tipos compartilhados: `NotificationItem`, `FollowItem`, `coverUrl`, `fetchNotifications` movidos para `lib/api-types.ts` (evita duplicação entre `api.ts` e `api.server.ts`)
  - Conflito de nomes: tipo `Notification` renomeado para `NotificationItem` para evitar colisão com Web Notifications API global
  - FollowButton: adicionado optimistic update para follow (requer `seriesTitle`, `seriesSlug` como props)
  - NotificationBell: migrado para `next/image` com `sizes` adequado
  - Página de notificações: adicionado error boundary com botão de retry
  - Mensagens de erro: português → inglês (consistência com resto do código Go)
- **Busca com filtros** (Feature #2 do plano `docs/Plano novas features.md`):
  - Backend Go: `internal/services/search.go` estendido com `SearchInput` aceitando `genre`, `type`, `status`, `access`, `sort` (relevance, views, rating, updated), `cursor`, `limit`
  - Endpoint `GET /search?q=&genre=&type=&status=&access=&sort=&cursor=&limit=` usando `search_vector` (migração 0011) + filtros SQL diretos
  - Handler `internal/adapters/httpapi/search.go` atualizado com novos parâmetros de query e resposta enriquecida (type, status, rating, cover_url, next_cursor)
  - Frontend Next.js: página `/search` reescrita com barra de busca + chips de filtro (gênero, tipo, status, acesso) e ordenação por dropdown (Select searchable)
- Frontend: página `/library` migrada para usar a mesma API de busca com filtros (consistência entre `/search` e `/library`)
- Skeleton loading aplicado nas listagens (primitivos `Skeleton` do design system)
- **Estatísticas de leitura** (Feature #4 do plano `docs/Plano novas features.md`):
  - Serviço Go `internal/services/reading_stats.go`: `GetStats(userID)` agregando `chapter_reads` (capítulos lidos) e `reading_progress` (séries iniciadas/concluídas), além de série favorita por rating em `series_ratings` e tempo estimado de leitura; sem nova migration (calculado sob demanda a partir das tabelas existentes)
  - Endpoint `GET /me/reading-stats` (autenticado) retornando `chaptersRead`, `seriesCompleted`, `seriesStarted`, `minutesRead` e `favoriteSeries` em camelCase
  - Rota registrada em `cmd/api/main.go`
  - Frontend Next.js: hook `useReadingStats`/`fetchReadingStats` em `lib/api.ts`; seção no perfil (`/profile`) com cards "Capitulos lidos", "Series concluidas", "Tempo lido", "Serie favorita por rating", barra de progresso geral e componente `ReadingStats`
  - Caso de borda: usuario sem historico mostra zeros e estado vazio na serie favorita

- **Capítulos marcados como lidos** (Feature #3 do plano `docs/Plano novas features.md`):
  - Backend Go: endpoint `GET /me/chapter-reads?series_id=` em `internal/adapters/httpapi/reading_history.go` retornando IDs dos capítulos lidos pelo usuário (`chapter_reads` da migração 0028)
  - Marcação automática de capítulo como lido quando `page == page_count` no `RecordProgress` (já implementado em `internal/services/reading_history.go`)
  - Frontend Next.js: página da série `/manga/[slug]` exibe checkmark (✓) nos capítulos lidos do usuário logado
  - Frontend Next.js: leitor (`/manga/[slug]/capitulos/[n]`) mostra toast "Capítulo concluído" com botão "Próximo capítulo" ao terminar a última página, quando há próximo capítulo disponível
  - Caso de borda: reler capítulo anterior não desmarca; `chapter_reads` só acumula (conforme plano de histórico)

- **Tags de conteúdo** (Feature #5 do plano `docs/Plano novas features.md`):
  - Migration `0032_content_tags`: tabelas `content_tags` (id, slug, label, description, category, color) e `series_tags` (M:N series↔tags) com índices
  - Serviço Go `internal/services/content_tags.go`: CRUD admin (`ListContentTags`, `GetContentTag`, `CreateContentTag`, `UpdateContentTag`, `DeleteContentTag`), associação série↔tag (`AddTagToSeries`, `RemoveTagFromSeries`, `ListSeriesTags`, `GetSeriesWithTags`)
  - Handlers HTTP: `GET/POST/PATCH/DELETE /admin/content-tags`, `POST/DELETE /admin/series/{id}/tags/{tag_id}`, `GET /admin/tags?q=` (sugestões para autocomplete)
  - Endpoint público de busca `GET /search?tag=` integrado com filtros existentes
  - Permissões `content_tag.view` e `content_tag.manage` no catálogo de autorização
  - Frontend Next.js: badges de tag na página da série (`/manga/[slug]`) e nos cards (`CoverCard`), seção "Gerenciar tags" no admin (`/admin/content-tags`) com modal de criação/edição (slug, label, descrição, categoria, cor), filtro por tag na página `/search` e componente `SearchFilters`, link no menu admin "Catálogo → Tags de conteúdo"

- **RSS / Webhook** (Feature #7 do plano `docs/Plano novas features.md`):
  - Migration `0033_webhooks`: tabela `webhooks` (`id`, `url`, `secret`, `events`, `is_active`, `failure_count`, `last_failure_at`) para registro de webhooks com eventos `chapter.published` e `series.created`
  - Serviço Go `internal/services/rss.go`: `GenerateSeriesFeed` (últimos capítulos de uma série) e `GenerateAllFeed` (últimos capítulos do site), respeitando `publication_status='published'` e `access='public'`
  - Serviço Go `internal/services/webhook.go`: CRUD admin de webhooks, `DispatchWebhookAsync` para envio assíncrono via fila (Asynq), assinatura HMAC-SHA256 no header `X-MangaShelf-Signature`, retry automático com backoff e contagem de falhas
  - Handlers HTTP: `GET /rss/series/{series_id}.xml` e `GET /rss/all.xml` (públicos, cache 5 min); `POST/GET/PATCH/DELETE /admin/webhooks` (permissão `settings.manage`/`settings.view`)
  - Job assíncrono `webhook_dispatch` no worker (`cmd/worker`) para não bloquear a resposta de publicação/criação de série
  - Integração no `PublishHandler`: dispara webhook `chapter.published` ao publicar capítulo único ou em lote
  - Integração no `AdminHandler`: dispara webhook `series.created` ao criar nova série
  - Frontend Next.js: link RSS na página da série (`/manga/[slug]`) e no header (feed global `/rss/all.xml`)
  - Casos de borda: webhook com falha não falha a publicação; retry limitado (max 5 pelo Asynq); RSS filtra apenas séries/capítulos publicados e públicos

- Pipeline de upload de capítulos (Go + Next.js) seguindo `docs/Plano de implementação upload de capítulos com travas de teste.md`:
  - Migrações `0015`–`0020` (auth hardening, FK de grupos, pipeline de upload, estados do worker, warning de item, `upload_state`)
  - `internal/uploadstate`: máquina de estados `ItemState`/`ChapterState` com `CanTransition`/`Transition`
  - `internal/services/upload.go` + `upload_process.go`: upload multipart sem bytes em memória, extração de ZIP em streaming, deduplicação, detecção de número do capítulo
  - `internal/queue` (Asynq/Redis) + `cmd/worker`: processamento assíncrono de itens, reaper de jobs órfãos (`internal/reaper`)
  - `internal/realtime`: SSE (snapshot + `Last-Event-ID` + fallback polling) para atualização da tela de revisão
  - `internal/observability`: métricas Prometheus
  - Rotas HTTP: `internal/adapters/httpapi/upload.go`, `chapters.go` (reordenar páginas, renumerar), `publish.go` (publicar/despublicar transacional, invalidação de cache, deleção de objetos)
  - Frontend: `apps/web/lib/upload.ts`, páginas `admin/series/[id]/upload` (drag-and-drop, fila de arquivos) e `admin/series/[id]/review` (revisão, reordenação DnD, edição de número/título, publicação)
  - Feature flag `UPLOAD_PIPELINE_ENABLED` (API 503 + worker pausa) e `docs/GO_LIVE.md`, `docs/RUNBOOK.md`, `docs/storage.md`
  - `cmd/reaper` + `internal/reaper`, `scripts/run-load-test.ps1`, `scripts/load_test.md`, `testdata/` e geradores
- Módulo de autenticação reforçado: passkeys/WebAuthn (`internal/auth/passkey.go`, `webauthn.go` renomeado), reautenticação (`reauth.go`), recovery codes (`recovery.go`), remoção do `internal/auth/http.go` obsoleto
- Componentes frontend: `Countdown`, `ProfileDropdown`, `SeriesCover`, `reauth-modal`, `recovery-codes-display`; páginas `account/`, `auth/logout/`, `auth/passkey/`, `setup/`, `admin/audit/`, `admin/roles/`
- `Th` (ui.tsx) passa a aceitar `className` opcional (usado nas tabelas de upload/revisão)
- Migrações de progresso/estados editoriais/agendamento:
  - `0021_editorial_state`: colunas `has_conflict`, `number_ambiguous` em `chapters`
  - `0022_upload_progress`: coluna `uploaded_bytes` em `upload_items` + índice
  - `0023_chapter_scheduling`: coluna `scheduled_at` em `chapters` + índice
  - `0024_upload_item_progress`: colunas `pages_total`, `pages_done`, `heartbeat_at`, `error_code` em `upload_items` + índice de heartbeat
- `internal/uploadstate`: `CanTransitionChapter`/`TransitionChapter` (eixo editorial)
- `internal/services/chapter.go`: `Publish`, `Unpublish`, `PublishBatch`, `Schedule`, `PublishScheduled` (publicação/agendamento transacional)
- `internal/services/chapter_edit.go` + rotas: `ResolveConflict`, `AddPage`, `ReplacePage`, `DeletePage`, `SetCover` (`maxPageEditBytes = 100 MB`)
- `internal/services/chapter_order.go`: `NeedsAttention`, `ReorderPages` (ordenação por `page_number`, sem mover arquivos)
- `internal/services/admin.go`: `UpdateChapterAdmin` aceita `scheduled_at` (RFC3339 futuro força `state='scheduled'`); acesso `early` sem `public_at` agenda `now()+1h`
- `cmd/api`: `GET /readyz` público (checks `db`/`storage`/`redis`, bypass em `setupRequiredMiddleware`)
- `cmd/reaper`: goroutine scheduler que publica capítulos `scheduled` vencidos (`SCHEDULER_INTERVAL`, default 1m)
- Endpoints de lote/upload (aditivos):
  - `GET /admin/batches/{id}` (lote + itens com `uploaded_bytes`, `chapter_id`, `pages_total/done`, `heartbeat_at`, `error_code`)
  - `GET /admin/series/{id}/batches?active=true` (lotes não-terminais da série)
  - `POST /admin/batches/{id}/items/{item}/retry` (reprocessa item `failed` → `queued`)
  - `POST /admin/batches/{id}/items/{item}/progress` (bytes enviados, idempotente)
  - Snapshot SSE (`/events`) passa a incluir `chapter_id`, `pages_total/done`, `error_code`, `heartbeat_at`
- Worker (`upload_process.go`): emite `heartbeat_at`, `pages_total` (pós-extração) e `pages_done` (por página); `markFailed` grava `error_code`
- Frontend — store de upload (`lib/upload-store.tsx`):
  - Hidratação do servidor: `hydrateBatch`, `hydrateActiveBatchForSeries`, `retryServerItem`
  - Derivação de estado do lote: `summarizeBatch` (`uploading|processing|needs_attention|done` + contadores), `isStuck`, `hasBytesInFlight`, `itemName`
  - SSE `onItem` com novos campos; `beforeunload` restringido a bytes em envio
- Frontend — revisão (`admin/series/[id]/review`):
  - `PendingItemCard` (stepper Enviando→Enviado→Na fila→Processando→Pronto, barra, Cancelar/Retry, aviso de item preso)
  - Refetch de capítulos disparado por SSE (signature) + re-hidratação a cada 3s + fallback lento
  - Toast "Capítulo X pronto para revisar" e seleção automática do primeiro pronto
  - Resumo do lote no painel de detalhe quando nada selecionado; estados vazios contextuais
  - Checkboxes + "Todos" + barra "Publicar (N)" (publicação por seleção)
- Frontend — upload (`admin/series/[id]/upload`): stepper do lote, texto "Arquivos enviados. Processando no servidor…", auto-redirect ao fim dos bytes, botão "Ir para Revisão" liberado sem bytes em flight
- Frontend — indicador global `GlobalUploadIndicator` no header do admin ("Upload: X enviando, Y processando" com link para a revisão)
- Aba `admin/chapters`: ações em lote (`POST /admin/chapters/bulk` `{ids, action}` delete|publish|unpublish), filtros (acesso/conflito/ordenação), badge "Conflito", agendamento (`datetime-local` "Publicar em") e reordenação de páginas no modal de edição (↑/↓ + `PUT .../pages/order`)
- Título automático de capítulo (`"Capítulo " + número`) e home ordenando capítulos por número (desc) antes de exibir
- Carregamento esqueleto (skeleton loading): primitivos do design system (`Skeleton`, `SkeletonTable`, `SkeletonRows`, `SkeletonForm`) em `apps/web/app/(admin)/admin/_components/ui.tsx`; aplicado em páginas públicas (favoritos, histórico de leitura, busca) e admin (séries, revisão, configurações, usuários, VIP)
- Paginação com cursor e infinite scroll nos admin: listagem de capítulos com parâmetros `cursor`/`limit`, `IntersectionObserver` para carregar mais ao chegar ao fim, total de itens e mensagem "Fim da lista"; mapa de séries carregado via loop de cursor; dashboard admin trata resposta paginada (`items`)
- Merge de progresso de leitura local no login: hook `useReadingProgress` (progresso por capítulo/série em `localStorage` + `recordReadingProgress`) e `mergeLocalProgressOnLogin` na página de login, que envia o progresso local salvo quando é mais recente que o do servidor; leitor grava progresso ao navegar entre páginas
- Reescrita da página de série (`/manga/[slug]`): cards de estatística (avaliação, visualizações, capítulos, status), integração de `FavoriteButton`, `SeriesRating` e `SeriesContinueButton`, selo "NOVO" no capítulo mais recente, `Countdown` para acesso antecipado, hero redesenhado com gradiente e badge de tipo, linha de meta com cores por status
- Favoritos com API real: serviço `FavoriteService` (adicionar/remover/verificar/listar) e handler `GET/POST/DELETE /favorites` autenticados; botão `FavoriteButton` na página de série; página de favoritos consumindo a API real
- Rankings e recomendações iniciais: serviço `RankingService` (`RecordView` com dedup de 30 min por usuário/IP, `Ranking` por período `daily`/`weekly`/`monthly`), rota pública `GET /ranking`, registro de views no leitor ao carregar páginas (`/chapters/{id}/pages`); Top 10 dinâmico na home baseado no ranking semanal de visualizações
- Sistema de avaliações de séries (estrelas 1–5): serviço `RatingService` (`Rate` com upsert e atualização atômica do cache `rating_avg`/`rating_count` em `series`), handler `POST /ratings` e componente `SeriesRating`
- Comentários de capítulos: serviço `ChapterCommentService` (criar, listar com cursor e ordenação recentes/top, editar, excluir com soft delete, toggle like via `comment_reactions`), handler de comentários e componente `ChapterComments` no leitor; respostas aninhadas (`parent_id`/`root_id`), comentários fixados, contagem de likes e respostas
- Migrações `0025`–`0030`: `0025_series_views` (tabela `series_views` + índices), `0025_user_favorites` (tabela `user_favorites`), `0026_series_ratings` (tabela `series_ratings` e colunas de cache `rating_avg`/`rating_count` em `series`), `0027_reading_history` (tabela `reading_history`), `0028_reading_progress` (coluna `history_enabled` em `users`, tabelas `reading_progress` e `chapter_reads`), `0029_chapter_comments` (tabela `chapter_comments`; `up_reactions.sql` com `comment_reactions`), `0029_chapter_number_numeric` (coluna `number_numeric` com backfill em lotes e índice `CONCURRENTLY`, estratégia zero-downtime), `0030_admin_pagination_indexes` (índices compostos `created_at`/`id` em `series` e `chapters`)

### Atualizado
- Worker e reaper recompilados com código atualizado (heartbeat/páginas ativos); nenhum container/volume afetado
- Upload de capa: `CoverUploader` integrado à página de edição de série (`cover_storage_key` no Form); CSRF token pré-buscado em `client-layout.tsx` para presign sem 403
- Frontend: guards de `src` vazio em `HeroCarousel` e `RankRow` para evitar warnings de imagem
- Admin séries: `Series` type import corrigido na página de edição
- Revisão: `showPublished` inicia `false` (publicados ocultos por padrão); pré-seleção apenas de capítulos pendentes (nunca pré-seleciona um publicado)
- Revisão: polling sempre ativo (curto com atividade, espaçado ocioso) + reconciliação dos pendentes com os capítulos carregados (some card quando o capítulo já existe)
- Bandeja de transferências (`UploadTray`): visível na revisão como único indicador de progresso; filtra por `serverStatus` (esconde `ready`/`cancelled`)
- Upload: status local pós-envio passa a `uploaded` ("Enviado. Aguardando processamento") em vez de `ready`; contadores alinhados ao `serverStatus`
- Upload: limpa o lote terminal (sem envio/processamento) e o lote de outra série, deixando a tela limpa para novo envio
- `beforeunload` dispara apenas enquanto há bytes em envio (não durante o processamento do worker)
- `catalog.go` `lookupChapter` retorna `public_at`; página do capítulo distingue "Acesso Antecipado" (early com `public_at` futuro) de "Conteúdo VIP"
- Capítulos com acesso antecipado: ao zerar o contador, o cadeado/"Disponível agora" some (fica igual aos demais capítulos) — `Countdown` retorna `null` e inclui o cadeado

### Corrigido
- Review de capítulos (`admin/series/[id]/review`): bloco de detalhe reescrito (JSX balanceado) — build `next build` volta a passar (27 páginas)
- `Th` em `_components/ui.tsx`: aceita `className` (corrige type error em `upload/page.tsx`)
- Worker: `getRedisAddr` usa `REDIS_ADDR` (não `S3_ENDPOINT`) em `cmd/api` e `cmd/worker`
- Fila: `Enqueue`/`EnqueueIngestItem` usam queue `ingest` e type `ingest_item` corretamente
- Review: polling de 3s quando lista vazia ou capítulo `processing`
- Extração do número do capítulo prioriza o nome do arquivo enviado (`.cbz/.zip`); nomes internos das imagens só como fallback
- Migração `runMigrations` genérica (aplica qualquer `migrations/*` com `up.sql`); `0020` normaliza `status='pending'`→`'uploading'`
- Casts `::int` para `chapters.number` (numeric) em `chapter.go` e `admin.go`
- Review 500 (`admin/series/[id]/review`): resolvido após restart limpando cache stale (rota 200/307)
- `upload-store.ts` → `.tsx` (JSX no provider)
- Auto-redirect do upload não dispara mais com itens de lote anterior (só após envio em andamento nesta página)
- Duplicação "processando" + capítulo pronto na lista: cards pendentes reconciliados com capítulos carregados (por `chapterId`) + re-hidratação periódica via `GET /batch`
- Publicação por checkbox: "Publicar (N)" usa `checkedIds` (antes só o botão de detalhe publicava)
- Capítulos em upload não apareciam na revisão: polling/hidratação garantem que apareçam sem F5
- Mensagem "exclusivo para VIP" incorreta em capítulos early: `lookupChapter` retorna `public_at` e a página distingue acesso antecipado de VIP

### Segurança
- Login: recusa autenticação por senha quando `password_hash` é NULL (contas apenas OIDC/social); qualquer senha deixava entrar
- Login: erro genérico "email ou senha invalidos" para contas inativas/não verificadas (evita enumeração de e-mails/status)
- Login/Registro: rotação de ID de sessão (`sm.RenewToken`) após autenticar, mitigando fixação de sessão
- Cookie `ms_session`: `Secure` derivado do ambiente (`APP_ENV=production`), não hardcoded em `false`
- Endpoints públicos (`/series/by-slug/{slug}`, `/chapters?series_id=`, `/search`) expõem apenas séries/capítulos `access='public'` e `publication_status='published'`; diferenciam 404 de 500 em erros de banco
- `GetUserByID` não popula mais `PasswordHash` no objeto devolvido (evita vazar hash argon2)
- Migração `0011_search_vector`: coluna `search_vector` (tsvector gerado) + índice GIN em `series` para busca full-text
- Login: bloqueio de conta (`locked_until`) após 5 falhas consecutivas por 15 minutos (rate limiting/anti-bruteforce)
- Middleware CSRF: valida `X-CSRF-Token` em requisições que alteram estado (POST/PUT/PATCH/DELETE), isenta `/auth/login` e `/auth/register`; emite token em respostas GET
- `isStaffOrEditor`: verifica `status='active'` em `group_members` e `roles` (revogação de associação/cargo)
- `getSeries`: diferencia `sql.ErrNoRows` (404) de erros de banco (500)
- Migração `0012_authz_status`: coluna `status` em `group_members` e `roles`
- Migração `0013_cms_seed`: seed idempotente de configurações do CMS (grupos site/search/ui/internal)
- Compatibilidade mobile: sessão por cookie (SCS) mantida para web/WebView; para app mobile nativo recomenda-se token Bearer (`Authorization`) coexistente com cookies, sem alterar o fluxo de sessão existente
- Home page: reescrita para consumir a API real (`/series?public_only=true`, `/chapters?series_id=`) em vez de mockdata (`@/lib/data`)
- CMS: opções travadas para chaves de configuração (`image_pipeline`: imgproxy/static, `search_engine`: postgres/meilisearch, `ui_theme`: light/dark/system, etc.) renderizadas como `<select>` no painel admin
- Migração `0014_series_seed`: seed de séries e capítulos de desenvolvimento (inclui série VIP-only e capítulo rascunho para testar controle de acesso)
- Frontend: `next.config.ts` `images.remotePatterns` permite `http://localhost:8081/insecure/plain/**` (imgproxy) para `next/image` sem erro de host não configurado
- Home page: design restaurado com `HeroCarousel`, `Top10`, `PopularList`, `UpdateCard`, alimentado pela API real (`/series?public_only=true`, `/chapters?series_id=`) em vez de mockdata (`@/lib/data`)
- Home page: design restaurado com `HeroCarousel`, `Top10`, `PopularList`, `UpdateCard`, alimentado pela API real (`/series?public_only=true`, `/chapters?series_id=`) em vez de mockdata (`@/lib/data`)
- Página de série (`/manga/[slug]`): corrigida importação de `fetchSeriesBySlug`/`listChaptersBySeries`/`coverUrl` para vir de `@/lib/api.server` (Server Component) em vez de `@/lib/api` (client-only), eliminando o erro "Attempted to call fetchSeriesBySlug() from the server"
- Página de série: corrigido `Cannot read properties of null (reading 'sort')` — `listChaptersBySeries` agora trata retorno null com `?? []` antes do `.sort()`
- Padrão Next.js corrigido: `api.server.ts` contém todas as funções de fetch server-side (`fetchSeriesBySlug`, `listChaptersBySeries`, `lookupChapterPages`, `searchSeries`, `fetchSettings`, `updateSetting`); `api.ts` (`"use client"`) contém apenas SWR hooks (`useSearchSeries`, `useSettings`, `useThemeSettings`, `useChapterLookup`, `useChapterPages`, `useChapterLookupAndPages`) + tipos + `coverUrl`; páginas server-side importam de `@/lib/api.server`, nunca de `@/lib/api`
- Página do leitor de capítulos (`/manga/[slug]/capitulos/[n]`): reescrita para usar a API real (`lookupChapterPages`) em vez de mock data (`@/lib/data`); navegação entre capítulos funcionando
- Página de ranking (`/ranking`): reescrita para usar a API real (`fetchSeriesList`) em vez de mock data (`@/lib/data`)
- Página de biblioteca (`/library`): reescrita para usar a API real (`fetchSeriesList`) em vez de mock data (`@/lib/data`); mapeamento de tipo API → tipo componente
- Página VIP do usuário (`/vip`): status de assinatura, resgate de voucher, lista de planos conectada à API (`/vip/plans`, `/vip/me`, `/vip/voucher`)
- Página VIP admin (`/admin/vip`): listar, criar, editar e excluir planos; corrigidos tipos (removidos `price`/`is_active` inexistentes); endpoint DELETE `/admin/vip/plans/{id}` adicionado
- Serviço VIP (Go): `CreatePlan`, `ListPlans`, `GrantVip`, `RedeemVoucher`, `GetVipStatus`, `CreateVoucher`, `UpdatePlan`, `DeletePlan` implementados
- Handler VIP (Go): rotas `/vip/plans`, `/vip/grant`, `/vip/voucher`, `/vip/me`, `/admin/vip/plans` registradas
- Resolvedor CanRead integrado ao endpoint `/chapters/{id}/pages` (proteção VIP/early/vip_only)
- Sessão: `sm.Lifetime` (24h) e `sm.IdleTimeout` (4h) configurados no scs
- Sessão: cookie `ms_session` com `SameSite=Lax` — Next.js `rewrites` proxy `/api/*` → backend na mesma origem, resolvendo envio de cookie em `fetch()` cross-port (`localhost:3000` → `localhost:8080`)
- Frontend: `API_URL` passa a ser `/api` (relativo, mesma origem) via `NEXT_PUBLIC_API_URL=/api` no `.env`
- Frontend: `fetchAuth` em `api.ts` com redirecionamento automático para `/auth/login` em 401; interceptador global de 401 em `client-layout.tsx`
- Backend: `api.server.ts` usa `http://localhost:8080` diretamente (server-to-server, sem restrição SameSite)

## 0.3.0 — 2026-11-24 · Frontend Público e Catálogo API
### Adicionado
- Backend: rota GET /search registrada (SearchHandler) retornando séries completas com ranqueamento
- Backend: SeriesService.GetByIDs para busca em lote por IDs
- Backend: SeriesService.GetBySlug + rota GET /series/by-slug/{slug}
- Backend: ChapterService.List aceita filtro opcional series_id; GET /chapters?series_id=
- Frontend: página pública de série conectada à API real (fetchSeriesBySlug, listChaptersBySeries, coverUrl via imgproxy)
- Frontend: lib/api.ts expõe Series, coverUrl e helpers de busca de série/capítulos

### Atualizado
- Auth service: corrigido Register/CreateOIDCUser/GetUserByEmail para usar novas colunas do schema (status, email_verified_at)
- Migration 0001_core: adicionados dados de seed (roles, permissions, role_permissions, user_roles) para o usuário admin
- Migration 0001_core: adicionadas tabelas ausentes (settings, vip_*, audit_log, bans), corrigido escape JSON nos defaults
- Media service: uploads de capa não exigem mais series_id/chapter_number
- Migration 0001_core: corrigida seção defaults, adicionado usuário admin (admin@mangashelf.local / admin123)
- Media handler: corrigido conflito de registro de rotas (montagem duplicada /admin no chi)
- package.json: scripts dev/build/test/lint restaurados, db:migrate apontando para 0001_core
- Access resolver: corrigido isStaffOrEditor para fazer join group_members -> role_permissions diretamente
- Frontend capítulos: botão de excluir com modal de confirmação
- Componente Modal: prop size (sm/md/lg/full); SeriesForm agora usa modal full-screen
- SeriesForm: sidebar de navegação sticky, removido texto de atenção, CoverUploader exibe prévia local durante upload
- SeriesService: CRUD completo com todos os campos (type, status, demography, original_language, release_year, cover_storage_key, public_at)
- Media handler: rotas movidas para /admin, adicionados kind e public_url ao presign
- Endpoint reader: permite acesso anônimo a capítulos públicos (controle de acesso pelo resolvedor CanRead)
- Admin handler: adicionados endpoints POST/DELETE /admin/chapters e POST/PATCH/DELETE /admin/series

### Validado
- go build ./... verde
- go vet ./... verde
- next build (frontend) verde

## 0.2.0 — 2026-11-05 · Auth & AuthZ Backend
### Adicionado
- internal/auth: sistema completo de autenticação
  - Hash Argon2id com semáforo de concorrência, política de senhas, NFKC normalization
  - Sessões SCS com store hashed (SHA256), cookie __Host-/ms_session httpOnly, SameSite=Lax, idle/absolute TTL, revogação
  - CSRF: Fetch Metadata + Origin allowlist + token por sessão (X-CSRF-Token)
  - Rate limiting com backoff progressivo, HMAC email hash
  - One-time tokens (verify_email/reset/change_email) com consumo atômico
  - MFA TOTP (AES-256-GCM), recovery codes HMAC-SHA256
  - WebAuthn/Passkeys (discoverable, sign count, clone detection)
  - Flows completos de auth (register/login/logout/forgot/reset/change/verify/reauth)
  - Auditoria append-only com trigger imutável
- internal/authz: autorização deny-by-default, resolver com deny vence allow, anti-escalação por posição, policy router com checagem em CI
- internal/audit: logging estruturado
- Schema auth (0009): users, sessions, user_sessions, auth_tokens, TOTP, recovery codes, WebAuthn, permissions/roles/role_permissions/user_roles/group_members/user_overrides, bans, audit_log
- Novas rotas auth/OIDC integradas

### Removido
- internal/services/auth.go, internal/services/auth/service.go, internal/services/auth_test.go (antigo)
- internal/services/oidc/auth.go (stub antigo)
- internal/adapters/httpapi/middleware/auth.go

### Atualizado
- go.mod/go.sum com novas dependências
- cmd/api/main.go: sessões SCS, CORS com OPTIONS, registro de rotas auth/admin/settings/vip/reader/catalog/media
- internal/services/auth_service.go: novo serviço integrado com SCS
- internal/adapters/httpapi/*: handlers atualizados
- deploy/.env.example: variáveis auth

### Validado
- go build ./... verde
- go test ./... verde

## 0.1.0 — 2026-11-04 · Fundação, Catálogo, Upload, Leitor, VIP, Admin v1

### Fundação
- Monorepo: /cmd/api, /cmd/worker, /internal, /apps/web, /migrations, /api, /deploy, /docs
- Config/ports/adapters base
- Migrations 0001-0008 iniciais
- Docker Compose perfis, Caddyfile com headers de segurança, OpenAPI, CI básico

### Autenticação/Catálogo (MVP)
- Auth com argon2id, sessões cookie httpOnly
- CRUD séries/capítulos
- Rotas auth/catalog

### Storage & Upload
- S3-compatível primário, worker processa ZIP, publicação automática
- ImageURLBuilder imgproxy/static

### Leitor
- Páginas por capítulo com AccessResolver único
- Rotas leitor/lookup

### VIP
- Planos, vouchers, concessão, status

### Painel Admin v1
- Rotas /admin/* protegidas por staff

### Frontend
- Next.js 15 App Router
