# Plano: Conexão Front/Back, Sessão, AuthN/AuthZ — Production Ready

Baseado em `docs/AUTH_PLAN.md` (fonte de verdade) e inspecção do código atual.

---

## 1. Estado atual vs plano

**Ja implementado (migracao 0001_core):**
- `groups`, `series.group_id`, `group_members` (ADR-07)
- `roles`, `user_roles`, `role_permissions`, `user_overrides` (RBAC com deny/allow)
- `sessions`, `user_sessions` (tabelas ja existem; scs nao usa ainda)
- `permissions` com `requires_mfa`, `user_totp`, `user_recovery_codes`, `user_webauthn_credentials`
- `vip_plans`, `vip_memberships`, `vip_vouchers` (ADR-06)
- `audit_log`, `bans`, `settings` com defaults
- `scs.SessionManager` com cookie `ms_session`, `Secure` em producao, `SameSite=Lax`, `Lifetime=24h/4h` fixos
- `RenewToken` no login (anti-fixacao)
- Frontend: `next.config.ts` `rewrites` `/api/*` → `:8080`, `API_URL=/api`, `fetchAuth` com redirect 401

**Pendente (de acordo com AUTH_PLAN.md):**
- ADR-03: remover `locked_until` e `failed_login_attempts` de `users`; limiter por IP/email
- ADR-04: TTL de sessão via env (`SESSION_ABSOLUTE_TTL`=720h, `SESSION_IDLE_TTL`=168h, `MAX_SESSIONS_PER_USER`=10)
- ADR-02: cookie `__Host-ms_session` em HTTPS, `ms_session` em HTTP; `COOKIE_SECURE=auto|true|false`
- ADR-09: segredos via env ou `DATA_DIR/secrets.json`
- ADR-10: fluxo `/setup` para primeiro owner (sem terminal)
- ADR-14: remover admin user e seed dev da migration; mover para `seeds/dev/`
- ADR-12: CSRF isenta login/register so do token, nao de Origin/Content-Type
- Rate limiting de login (AUTH.md §8)
- Setup endpoint + CLI de recuperacao
- Headers de seguranca no app (ADR-15)
- Deploy config (Traefik/EasyPanel)

---

## 2. Decisoes de arquitetura (ADRs adotadas)

| ADR | Decisao | Status |
|-----|---------|--------|
| ADR-01 | `PUBLIC_URL` unica; deriva Secure, host, allowlist | Pendente |
| ADR-02 | Cookie `__Host-ms_session` (https) / `ms_session` (http); `COOKIE_SECURE=auto|true|false` | Pendente |
| ADR-03 | Sem `locked_until`; limiter por IP/email_hash/ip+email_hash com backoff | Pendente |
| ADR-04 | TTL configuravel: abs=720h, idle=168h, max_sessions=10 | Pendente |
| ADR-05 | MFA obrigatorio para `role.manage`, `instance.configure` (default true) | Pendente (Fase D) |
| ADR-06 | VIP eh fonte do resolver, nao cargo sincronizado | Ja no codigo (servico VIP) |
| ADR-07 | Grupos ja existem; `series.group_id` ja existe | Ja no banco |
| ADR-08 | Um usuario de Postgres; RLS opcional (hardening.md) | Pendente |
| ADR-09 | Segredos: env > `DATA_DIR/secrets.json` > falha no boot | Pendente |
| ADR-10 | Primeiro owner via `/setup` (sem terminal) | Pendente |
| ADR-12 | CSRF: isento so do token em rotas anonimas; Origin + Content-Type obrigatorios | Pendente |
| ADR-14 | Migrations so schema/dados estruturais; seeds de dev em `seeds/dev/` | Pendente |
| ADR-15 | Headers de seguranca no Next + Go middleware | Pendente |

---

## 3. Topologia (decisao tomada)

**Mesmo dominio, roteamento por caminho:**
- Browser chama `https://PUBLIC_URL/*` (mesma origem para front e back)
- Traefik (ou Caddy/Nginx/ALB) termina TLS e roteia:
  - `PUBLIC_URL/*` → Next.js (web)
  - `PUBLIC_URL/api/*` → Go API (api, sem porta exposta no host)
- Cookie `ms_session` definido no dominio raiz, enviado automaticamente em `/api/*`
- Sem CORS entre front/back (mesma origem)

---

## 4. Tarefas ordenadas (executar uma por vez)

### Fase A — Estabilizacao e portabilidade

#### Tarefa 1: Session store em PostgreSQL
A tabela `sessions` ja existe na migration. Configurar `scs` para usar store em Postgres (não memória).
- Arquivos: `cmd/api/main.go`, `internal/services/auth_service.go`
- Critério: `scs.New()` com `Store` em Postgres; login grava; logout revoga; `LoadAndSave` lê/grava no banco.

#### Tarefa 2: Remover `locked_until` e `failed_login_attempts` (ADR-03)
Nova migration remove as colunas de `users`. Substituir por limiter de taxa (IP, email_hash, ip+email_hash) com backoff progressivo.
- Arquivos: nova migration, `internal/services/auth_service.go`, `internal/adapters/httpapi/auth.go`
- Critério: login nao grava falhas em `users`; limiter aplica `Retry-After`; 429 apos limite.

#### Tarefa 3: TTL de sessão via env (ADR-04)
Substituir `24h/4h` fixos por `SESSION_ABSOLUTE_TTL` (720h), `SESSION_IDLE_TTL` (168h), `MAX_SESSIONS_PER_USER` (10).
- Arquivos: `cmd/api/main.go`, `internal/config/config.go`
- Critério: valores vem de env; scs configurado com esses TTLs.

#### Tarefa 4: Hardening do cookie (ADR-02)
Cookie `__Host-ms_session` + `Secure` quando `PUBLIC_URL` é https; `ms_session` sem `Secure` quando http. `COOKIE_SECURE=auto|true|false`. Falha no boot se http em producao sem `ALLOW_INSECURE_HTTP`.
- Arquivos: `cmd/api/main.go`, `internal/config/config.go`, `.env.example`
- Critério: cookie certo por esquema; boot falha em http na producao sem flag.

#### Tarefa 5: CSRF correto (ADR-12)
Rotas anonimas (login, register, forgot, reset, mfa/verify, email/verify) isentas **so** do `X-CSRF-Token`. Continuam obrigatorias: Fetch Metadata, `Origin` na allowlist, `Content-Type: application/json`.
- Arquivos: `internal/auth/csrf.go`, `cmd/api/main.go`
- Critério: login sem CSRF token mas com Origin valido funciona; mutacao sem Origin retorna 403.

#### Tarefa 6: Rate limiting de login (AUTH.md §8)
Limiter por `ip`, `email_hash`, `ip+email_hash` com backoff progressivo (`Retry-After = min(2^(n-limite) s, 15 min)`). Fail-closed em login/MFA/reset.
- Arquivos: `internal/services/auth_service.go`, `internal/adapters/httpapi/auth.go`
- Critério: 5 falhas no mesmo IP → 429; email_hash por HMAC; nao enumera contas.

#### Tarefa 7: Fluxo /setup (ADR-10)
Primeiro owner sem terminal. Token de setup (32 bytes), hash gravado, impresso no log. `GET /setup/status`, `POST /setup`. `BOOTSTRAP_OWNER_*` como alternativa.
- Arquivos: `internal/adapters/httpapi/auth.go` (novas rotas), `internal/services/auth_service.go`, nova migration `setup_tokens`
- Critério: sem owner → `/setup` funciona; com owner → `/setup` retorna 404; `BOOTSTRAP_OWNER_*` cria no boot e ignora depois.

#### Tarefa 8: Logout e revogacao de sessao
Logout marca sessao como revogada na tabela `user_sessions`. Endpoint `/auth/sessions` lista; `/auth/sessions/{id}/revoke` e `/auth/sessions/revoke-others`.
- Arquivos: `internal/adapters/httpapi/auth.go`, `internal/services/auth_service.go`
- Critério: logout invalida sessao no banco; listagem mostra `user_agent`, `ip` truncado, `last_seen_at`, flag `current`.

#### Tarefa 9: Configuracao de boot e validacoes (secao 4 AUTH_PLAN)
Validacoes no boot: `PUBLIC_URL` obrigatoria, http na producao sem `ALLOW_INSECURE_HTTP` falha, chaves ausentes com `DATA_DIR` nao gravavel falha, `AUTH_ENCRYPTION_KEYS` 32 bytes.
- Arquivos: `internal/config/config.go`, `cmd/api/main.go`
- Critério: boot falha com mensagem clara para cada invalidez; `/healthz` verifica banco + migrations.

#### Tarefa 10: Headers de seguranca (ADR-15)
CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP, `frame-ancestors 'none'`. Emitido pelo Next (`headers()`) e middleware Go. HSTS so quando https.
- Arquivos: `apps/web/next.config.ts`, `cmd/api/main.go` (middleware)
- Critério: `next build` passa; headers presentes em respostas.

#### Tarefa 11: Deploy (Traefik/EasyPanel)
`docker-compose.yml` sem proxy obrigatorio (Caddy em profile opcional). `api` e `worker` usam `expose` (sem `ports`). `.env.example` com todas variaveis. Guias para Easypanel/Coolify, VPS, AWS.
- Arquivos: `deploy/docker-compose.yml`, `deploy/.env.example`, `docs/implantação.md`
- Critério: `docker compose up` sobe Postgres, API, frontend; Traefik roteia por caminho; TLS termina no proxy.

---

## 5. Pergunta em aberto (bloqueante para a Tarefa 11)

**Prefixo `/api` no Traefik:** O Traefik deve remover o prefixo `/api` (`stripPrefix`) antes de enviar para o Go, ou o Go recebe a rota completa `/api/auth/login` e monta rotas do chi com esse prefixo?

- **Recomendação:** Traefik **remove** o prefixo (`stripPrefix` ou `ReplacePath`), e o Go monta rotas sem `/api` (ex.: `/auth/login`, `/api/auth/me` vira `/auth/me` internamente). O `next.config.ts` `rewrites` de `/api/*` para `:8080` serve so para dev local sem proxy; em producao o Traefik faz o roteamento.
- Alternativa: Go monta rotas com prefixo `/api/*` e Traefik passa adiante (menos limpo, acopla o codigo ao proxy).

Responda a esta pergunta antes de iniciar a Tarefa 11 (deploy). As tarefas 1-10 nao dependem dela.

---

## 6. Critérios de aceitação gerais (Definition of Done)

- [ ] `go build ./...` e `go vet ./...` passam
- [ ] `next build` passa
- [ ] Nenhuma credencial, senha ou segredo em migration, codigo ou log
- [ ] Funciona em HTTPS atras de proxy e em HTTP direto (cookie por esquema)
- [ ] Todas as rotas registradas com `Policy`; `TestEveryRouteHasPolicy` verde
- [ ] Escopo derivado do recurso no banco, nunca do cliente
- [ ] 404 vs 403 conforme seção 8 do AUTH_PLAN
- [ ] Mutacao sensivel grava `audit_log` na mesma transacao
- [ ] Respostas de auth sem enumeração de contas
- [ ] Testado em HTTPS atras de proxy e em HTTP direto

---

## 7. Pergunta para o usuario

Antes de iniciar a implementacao da **Tarefa 11 (deploy/Traefik)**, preciso saber:

**O Traefik (EasyPanel) deve remover o prefixo `/api/` (`stripPrefix`) antes de encaminhar para a API Go, ou a API recebe a URL completa (ex.: `/api/auth/login`) e monta as rotas do chi com esse prefixo?**

Minha recomendacao: Traefik remove o prefixo (`stripPrefix`/`ReplacePath`), e o Go monta rotas sem `/api` (ex.: `/auth/login`, `/auth/me`). O `next.config.ts` `rewrites` de `/api/*` para `:8080` serve so para dev local sem proxy.

Se voce concordar com a recomendacao, inicio a implementacao da Tarefa 1. Se preferir a alternativa, ajusto o plano antes de começar.
