# Plano: Novas Features (Sem alterar código ainda)

## Estado atual (já implementado)
- Migrations: `0025_series_views`, `0025_user_favorites`, `0026_series_ratings`, `0027_reading_history`, `0028_reading_progress`, `0029_chapter_comments`, `0030_admin_pagination_indexes`
- Serviços Go: `favorites.go`, `rating.go`, `reading_history.go`, `chapter_comments.go`, `ranking.go`, `search.go`, `chapter.go`, `series.go`
- Comentários: já implementados
- Favoritos: já implementados (botão ❤)
- Histórico/Progresso de leitura: implementado (plano em `docs/Plano historico de leitura.md`)
- Rankings: conectados à API real

---

## 1. Seguir série com notificação (seguir/avisar)

**Motivo:** Usuário quer ser avisado quando sai novo capítulo de uma série que acompanha.

**Modelo (migration aditiva `0031_series_follows`):**
- Tabela `series_follows`: `user_id, series_id, followed_at, notified_until` (PK composta `user_id+series_id`)
- Coluna `last_notified_chapter_number` em `series_follows` (denormalizado)

**Backend (Go):**
- `internal/services/series_follows.go`: `Follow(ctx,userID,seriesID)`, `Unfollow`, `ListFollows(userID, cursor, limit)`, `GetFollowsToNotify()` (séries com novo capítulo após `notified_until`)
- Handlers: `POST /me/follows/{series_id}`, `DELETE /me/follows/{series_id}`, `GET /me/follows`
- Job/tarefa: após publicar capítulo, disparar notificação para followers (tabela `notifications` ou email/webhook)

**Frontend (Next.js):**
- Botão "Seguir" / "Seguindo" na página da série (toggle)
- Ícone de sino com badge na navbar quando há notificações não lidas
- Página `/me/notificações` (lista de novos capítulos de séries seguidas)

**Casos de borda:** unfollow silencioso se não seguido; seguir série privada só se tiver acesso; não notificar capítulos despublicados.

---

## 2. Busca com filtros

**Motivo:** Busca atual é simples; precisa de filtros por gênero, tipo, status, acesso, ordenação.

**Backend (Go):**
- Estender `internal/services/search.go`: aceitar `genre`, `type`, `status`, `access`, `sort` (relevância, views, rating, atualização), `cursor`, `limit`
- Endpoint `GET /search?query=&genre=&type=&status=&sort=&cursor=&limit=`
- Usar `search_vector` (migração 0011) + filtros SQL diretos

**Frontend (Next.js):**
- Página `/search` com barra de busca + chips de filtro (gênero, tipo, status, acesso)
- Ordenação por dropdown
- Skeleton loading (já adicionado pelo agente de skeletons)

**Casos de borda:** query vazia retorna populares; filtro sem resultado mostra vazio; caracteres especiais escapados no tsvector.

---

## 3. Estatísticas de leitura

**Motivo:** Usuário quer ver quantos capítulos leu, séries concluídas, tempo estimado.

**Modelo (reaproveitar `reading_history` / `reading_progress` + nova tabela opcional `reading_stats`):**
- Agregar a partir de `chapter_reads` (quando terminar capítulo) e `reading_progress` (último lido)
- Ou tabela `user_reading_stats`: `user_id, chapters_read, series_completed, minutes_read, updated_at`

**Backend (Go):**
- `internal/services/reading_stats.go`: `GetStats(userID)` lendo de `chapter_reads` + `reading_progress`
- Endpoint `GET /me/reading-stats`

**Frontend (Next.js):**
- Seção no perfil (`/profile`): cards "Capítulos lidos", "Séries concluídas", "Tempo lido", "Série favorita por rating"
- Barra de progresso geral

**Casos de borda:** usuário sem histórico mostra zeros; stats recalculadas sob demanda (não em tempo real a cada leitura).

---

## 4. Capítulos marcados como lidos

**Motivo:** Check visual na lista de capítulos da série.

**Reaproveitamento:** `chapter_reads` (migração 0028/0027) já marca capítulo como lido quando termina.

**Backend (Go):**
- Endpoint `GET /me/chapter-reads?series_id=` retorna IDs lidos do usuário
- Marcar lido automaticamente quando `page == page_count` no reading progress

**Frontend (Next.js):**
- Na página da série `/manga/[slug]`, lista de capítulos com check (✓) nos lidos
- No leitor, ao terminar último capítulo, marcar lido e oferecer "próximo capítulo"

**Casos de borda:** reler capítulo anterior não desmarca; chapter_reads só acumula (conforme plano de histórico).

---

## 5. Recomendações

**Motivo:** Sugerir séries com base no histórico/rating do usuário.

**Backend (Go):**
- `internal/services/recommendations.go`:
  - Por gênero das séries que o usuário seguiu/avaliou bem
  - Por séries com rating alto e acess view pública
  - "Se você gostou de X, tente Y" (mesmo gênero + rating similar)
- Endpoint `GET /me/recommendations?cursor=&limit=`
- Endpoint público `GET /recommendations?series_id=` (semelhantes por gênero/tags)

**Frontend (Next.js):**
- Seção "Recomendados para você" no home (usuário logado)
- Seção "Séries similares" na página da série

**Casos de borda:** usuário novo sem histórico mostra populares; sem similar suficiente mostra em alta.

---

## 6. Tags de conteúdo

**Motivo:** Classificar séries por tema/conteúdo e avisos (ex.: violência, ecchi, isekai).

**Modelo (migration aditiva `0032_content_tags`):**
- Tabela `content_tags`: `id, slug, label, description, category (genre|content_warning|theme)`, color
- Tabela `series_tags`: `series_id, tag_id` (M:N)

**Backend (Go):**
- CRUD admin: `GET/POST/PATCH/DELETE /admin/content-tags`
- Associação série↔tag: endpoints em série (adicionar/remover tag)
- Filtro de busca por tag (integrar na busca com filtros)

**Frontend (Next.js):**
- Badges de tag na página da série e cards
- Seção "Gerenciar tags" no admin
- Filtro por tag na busca

**Casos de borda:** tag excluída desassocia séries; série sem tags mostra "Sem tags".

---

## 7. RSS / Webhook

**Motivo:** Integração externa e leitores de feed.

**Backend (Go):**
- Endpoint público `GET /rss/series/{series_id}.xml` (últimos capítulos publicados)
- Endpoint público `GET /rss/all.xml` (últimos capítulos do site)
- Webhook: `POST /admin/webhooks` (cadastrar URL + eventos: `chapter.published`, `series.created`)
- Disparar webhook assíncrono (não bloquear a resposta da publicação)

**Casos de borda:** webhook com falha não deve falhar a publicação; retry limitado; RSS respeita `publication_status='published'` e `access='public'`.

---

## 8. Moderação de relatos (reports)

**Motivo:** Usuário reporta conteúdo inadequado; admin revisa.

**Modelo (migration aditiva `0033_reports`):**
- Tabela `reports`: `id, reporter_id, target_type (series|chapter|comment), target_id, reason, status (pending|resolved|dismissed), created_at, resolved_at, resolved_by`

**Backend (Go):**
- `internal/services/reports.go`: `CreateReport`, `ListReports(status, cursor, limit)`, `ResolveReport`, `DismissReport`
- Endpoints: `POST /reports` (auth), `GET /admin/reports`, `POST /admin/reports/{id}/resolve`, `POST /admin/reports/{id}/dismiss`
- Permissão admin: `report.handle`

**Frontend (Next.js):**
- Botão "Reportar" em série, capítulo e comentário (modal com motivo)
- Página `/admin/reports` com tabela, filtros por status, ação resolver/dispensar
- Badge na navbar admin com contagem de reports pendentes

**Casos de borda:** usuário não pode reportar o próprio conteúdo duas vezes; report anônimo não permitido; admin não resolve próprio report.

---

## Ordem sugerida de implementação
1. Seguir série + notificação (depende de favorites já existentes)
2. Busca com filtros (aproveita search_vector existente)
3. Capítulos marcados como lidos (aproveita chapter_reads existente)
4. Estatísticas de leitura (aproveita reading_history/progress)
5. Tags de conteúdo (nova migration + admin CRUD)
6. Recomendações (depende de ratings/history/tags)
7. RSS/Webhook (endpoint simples, baixo custo)
8. Moderação de relatos (nova migration + admin UI)

Cada feature deve ter: migration, serviço Go, handlers/rotas, testes, frontend, e atualização do CHANGELOG.md.

Não alterei nada ainda. Este é só o plano.
