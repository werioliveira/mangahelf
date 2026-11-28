# Changelog — MangaShelf

## Unreleased
### Adicionado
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

### Atualizado
- Admin séries: exibe `publication_status` (rascunho/agendado/publicado/removido) em vez de `status` na listagem; campo adicionado ao `SeriesAdmin` e query
- Upload de capa: `CoverUploader` integrado à página de edição de série (`cover_storage_key` no Form); CSRF token pré-buscado em `client-layout.tsx` para presign sem 403
- Frontend: guards de `src` vazio em `HeroCarousel` e `RankRow` para evitar warnings de imagem
- Admin séries: `Series` type import corrigido na página de edição

### Corrigido
- Review de capítulos (`admin/series/[id]/review`): bloco de detalhe reescrito (JSX balanceado) — build `next build` volta a passar (27 páginas)
- `Th` em `_components/ui.tsx`: aceita `className` (corrige type error em `upload/page.tsx`)
- Worker: `getRedisAddr` usa `REDIS_ADDR` (não `S3_ENDPOINT`) em `cmd/api` e `cmd/worker`
- Fila: `Enqueue`/`EnqueueIngestItem` usam queue `ingest` e type `ingest_item` corretamente
- Review: polling de 3s quando lista vazia ou capítulo `processing`
- Extração do número do capítulo prioriza o nome do arquivo enviado (`.cbz/.zip`); nomes internos das imagens só como fallback
- Migração `runMigrations` genérica (aplica qualquer `migrations/*` com `up.sql`); `0020` normaliza `status='pending'`→`'uploading'`
- Casts `::int` para `chapters.number` (numeric) em `chapter.go` e `admin.go`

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
