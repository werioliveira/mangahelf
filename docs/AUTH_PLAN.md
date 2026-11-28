# MangaShelf — Plano de Autenticação, Autorização e Sessão

**Fonte de verdade para IA e devs.** Leia inteiro antes de alterar qualquer código de auth, authz, sessão, CSRF, rate limit, setup ou painel de usuários/cargos.

---

## 0. Como usar este documento

1. **Precedência** (maior vence): `AUTH_PLAN.md` (este) > `AUTH.md` > `ROADMAP.md` (§4, §5, §7) > `CHANGELOG.md`.
2. `AUTH.md` continua sendo a referência de **implementação** (SQL, trechos Go, testes) para tudo que este documento **não** sobrescreve. Onde há divergência, vale a seção 2 deste arquivo (ADRs).
3. `DESIGN_PATTERN.md` rege toda tela do painel admin (seção 13 aponta o que é novo).
4. Trabalhe **uma fase por vez** (seção 12). Não antecipe itens de fases futuras.
5. Se o código atual conflitar com este documento, **não corrija em silêncio**: aplique a regra deste documento e registre a divergência na seção 15.
6. Se algo aqui parecer errado ou impossível, pare e pergunte. Não invente alternativa.
7. O código Go **não** foi lido na elaboração deste plano (só os 4 documentos). Tudo que dependa do código real está marcado como **[VERIFICAR]**.

---

## 1. Objetivo e requisitos de deploy

O MangaShelf é open source e deve ser **fácil de subir**. A **mesma imagem** precisa funcionar, sem alterar código, em:

| Alvo | Particularidades |
|---|---|
| **Easypanel / Coolify** | Proxy próprio (Traefik) termina TLS; app enxerga HTTP interno; Postgres gerenciado como serviço da plataforma; um usuário de banco só; terminal por exec, não por SSH. |
| **VPS pura** | `docker compose up`; pode usar Caddy do próprio repositório (profile opcional) ou rodar até por IP/HTTP em teste. |
| **AWS** | ALB/CloudFront na frente, RDS (um usuário), S3 via IAM role, possivelmente mais de uma réplica. |

Consequências de projeto (obrigatórias):

- **Nenhum requisito de proxy específico.** Segurança (headers, CSRF, IP real, cookie) vive no app, não no Caddyfile.
- **Um único domínio público** (o serviço `web`). A API Go fica na rede interna.
- **Uma variável de URL pública** (`PUBLIC_URL`) deriva todo o resto.
- **Zero passos manuais obrigatórios** além de preencher `.env`/variáveis da plataforma: migrations automáticas, segredos gerados se faltarem, primeiro owner criado por `/setup`.
- **Extras opcionais** (SMTP, Redis, roles separados de Postgres, MFA obrigatório) têm padrão seguro e funcionam desligados.

---

## 2. Decisões (ADRs) — sobrescrevem AUTH.md e ROADMAP.md

Todas **adotadas** (padrões recomendados). Para mudar uma, edite aqui primeiro.

### ADR-01 — `PUBLIC_URL` única
`PUBLIC_URL` (ex.: `https://manga.exemplo.com`, `http://localhost:3000`) é a fonte de:
- esquema → `Secure` do cookie e uso do prefixo `__Host-` (ADR-02);
- host/origin → allowlist de `Origin` do CSRF, `RPID`/`RPOrigins` do WebAuthn, `redirect_uri` do OIDC, base dos links de e-mail.

`APP_ENV` **não** decide mais `Secure`.

### ADR-02 — Nome e flags do cookie
- `PUBLIC_URL` com `https` → cookie `__Host-ms_session`, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, sem `Domain`.
- `PUBLIC_URL` com `http` → cookie `ms_session`, sem `Secure` (o prefixo `__Host-` exige `Secure`; navegador rejeitaria).
- `COOKIE_SECURE=auto|true|false` permite forçar (padrão `auto`).
- Qualquer código que leia o cookie por nome (ex.: middleware do Next por UX) deve aceitar **os dois nomes**.
- Se `PUBLIC_URL` é `http` fora de `localhost` e `APP_ENV=production`, o boot **falha** com mensagem clara, a menos que `ALLOW_INSECURE_HTTP=true` (aviso permanente no log).

### ADR-03 — Sem lockout de conta
Remover `locked_until` (5 falhas/15 min por conta). Motivo: permite negar acesso a qualquer vítima e vaza existência de conta.
Substituir pelo limiter do AUTH.md §8: chaves `ip`, `email_hash`, `ip+email_hash`, com backoff progressivo (`Retry-After = min(2^(n-limite) s, 15 min)`). Após 5 falhas na mesma conta: e-mail de alerta (se houver SMTP) e captcha se a flag existir. A tabela `users` não guarda estado de falhas.

### ADR-04 — TTL de sessão configurável, padrão longo
Substituir `24h/4h` fixos por:
- `SESSION_ABSOLUTE_TTL` (padrão `720h` = 30d)
- `SESSION_IDLE_TTL` (padrão `168h` = 7d)
- `MAX_SESSIONS_PER_USER` (padrão `10`)

A proteção do admin vem de **step-up e MFA recente** (AUTH.md §12), não de sessão curta.

### ADR-05 — MFA obrigatório para permissões críticas, com escape explícito
Padrão: `AUTH_REQUIRE_MFA_FOR_ADMINS=true`. Permissões `requires_mfa` (no mínimo `role.manage`, `instance.configure`) exigem MFA verificado na janela (AUTH.md §12). Logo após o `/setup`, o owner cai num wizard de TOTP (1 minuto).
Com `false`, o catálogo trata essas permissões como `requires_mfa=false` e o painel mostra banner permanente "MFA de administradores desativado".

### ADR-06 — VIP é fonte do resolver, não cargo sincronizado
Mantém-se `vip_memberships (user_id, plan_id, starts_at, expires_at, source)` como fonte de verdade. O resolver ganha uma **4ª fonte** que concede **somente** `content.read_vip` enquanto `starts_at <= now() < expires_at`. Não criar `expires_at` em `user_roles` nem sincronizar VIP para cargo. `CanRead` usa `Can(ContentReadVIP)`; `HasActiveVIP` deixa de existir fora do resolver. **[VERIFICAR]** nomes reais das colunas no schema atual.

### ADR-07 — Grupos desde já, com grupo padrão
Criar `groups (id, name, slug, created_at)` e `series.group_id` (NOT NULL, FK). O `/setup` cria o grupo "Padrão" e o owner vira membro-gestor dele. `group_members.group_id` ganha FK. A UI de gestão de grupos é Fase C+; até lá todo conteúdo vive no grupo padrão e o escopo `Group(ch.GroupID)` já funciona.

### ADR-08 — Postgres com um único usuário por padrão
`DATABASE_URL` único. Os três papéis (`ms_migrator`, `ms_api`, `ms_worker`) e o RLS do AUTH.md §19 viram **modo hardened opcional**, documentado em `docs/hardening.md`, nunca requisito. A imutabilidade de `audit_log` continua garantida pelo **trigger** (independe de papéis).

### ADR-09 — Segredos
Ordem de resolução para `AUTH_ENCRYPTION_KEYS` e `AUTH_HMAC_KEY`:
1. variável de ambiente;
2. arquivo `DATA_DIR/secrets.json` (modo `0600`), gerado no primeiro boot, com aviso no log de que deve estar em volume persistente e ser copiado para backup;
3. se `DATA_DIR` não for gravável e nada foi definido → o boot **falha** imprimindo valores gerados para o operador colar nas variáveis.

Nunca guardar essas chaves no banco (cifram dados do próprio banco).

### ADR-10 — Primeiro owner via `/setup`
Ver seção 10. `cli bootstrap-owner` continua existindo, mas **não** é o caminho principal (exige exec no container).

### ADR-11 — E-mail opcional
`MAIL_DRIVER=log|smtp` (padrão `log`). Com `log`, links de e-mail são escritos no log do servidor (só em `APP_ENV != production` ou com `MAIL_LOG_LINKS=true`).
`AUTH_REQUIRE_EMAIL_VERIFICATION` padrão = `true` se `MAIL_DRIVER=smtp`, senão `false`. Sem SMTP, o admin gera link de reset pelo painel (permissão nova `user.reset_link`, exige MFA e step-up, auditada).

### ADR-12 — CSRF: isenção é só do token
Mutações anônimas (`login`, `register`, `forgot`, `reset`, `mfa/verify`, `email/verify`) são isentas **apenas** do `X-CSRF-Token`. Continuam obrigatórios: Fetch Metadata, `Origin` na allowlist e `Content-Type: application/json`. Corrige a isenção total atual (login CSRF).
Allowlist de Origin = origin de `PUBLIC_URL` + `EXTRA_ORIGINS` (lista opcional, ex.: dev).

### ADR-13 — Códigos de erro e interceptador do front
O front **nunca** decide só pelo status. Tabela de códigos na seção 9. Em particular, `401 reauth_required` abre modal de reautenticação; só `401 unauthorized` redireciona para login.

### ADR-14 — Seeds
Migrations contêm **apenas schema e dados estruturais** (catálogo de permissões, cargos de sistema, configurações padrão). Proibido usuário, senha ou conteúdo de exemplo em migration. Seeds de dev ficam em `seeds/dev/*.sql`, rodados só por `make seed-dev` / `cli seed dev`, que **recusa** rodar com `APP_ENV=production`. As migrations 0001 (admin) e 0014 (séries de dev) devem ser **refatoradas** conforme isso.

### ADR-15 — Headers de segurança no app
CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP e `frame-ancestors 'none'` são emitidos pelo Next (`headers()` em `next.config`) e por middleware do Go para respostas da API. O Caddyfile do repositório pode repetir, mas não é a única fonte. HSTS só quando `PUBLIC_URL` é `https`.

---

## 3. Topologia

```
Browser
  │  https://PUBLIC_URL        (único domínio público)
  ▼
[ Proxy da plataforma: Traefik / Caddy / ALB / Cloudflare ]
  ▼
[ web (Next.js) ]  ──rewrites /api/*──►  [ api (Go) ]  ──►  [ Postgres ]
                                              ▲
                                       [ worker (Go) ]
```

Regras:

- `api` e `worker` **não** publicam porta no host (`expose`, nunca `ports`). Motivo: `TRUSTED_PROXIES=private` seria falsificável se a API fosse acessível direto.
- Browser chama sempre `/api/...` (mesma origem). `NEXT_PUBLIC_API_URL=/api`. **Sem CORS no Go** (negar por padrão).
- Server Components/Route Handlers chamam `API_INTERNAL_URL` (ex.: `http://api:8080`). **Nunca** `localhost:8080` fixo.
- **SSR autenticado:** qualquer fetch server-side que dependa do usuário (leitor de capítulo VIP/early, `/me`) repassa o cookie original, usa `cache: "no-store"` e repassa `X-Forwarded-For` do cliente. Páginas ISR/cache **jamais** contêm dado específico de usuário nem URLs de imagens restritas. Fetch público (catálogo) pode ser cacheado e **não** repassa cookie.
- Upload usa URL pré-assinada direto no storage (não passa pelo proxy do Next). O bucket precisa de CORS para `PUBLIC_URL` (documentar no guia de S3).

Mapeamento por plataforma:

| Plataforma | Serviços públicos | Observação |
|---|---|---|
| Easypanel/Coolify | só `web` (com domínio) | `api`, `worker`, Postgres internos; sem Caddy. |
| VPS pura | `web` (+ Caddy via `--profile caddy`) | Caddy opcional só termina TLS e repassa. |
| AWS | ALB → `web` | RDS, S3 por IAM role (`S3_ACCESS_KEY` vazio), `TRUSTED_PROXIES` inclui a sub-rede do ALB. |

---

## 4. Configuração (variáveis de ambiente)

| Variável | Padrão | Descrição |
|---|---|---|
| `PUBLIC_URL` | **obrigatória** | URL pública do site (ADR-01). |
| `APP_ENV` | `production` | `development` relaxa só logs/links de e-mail, **não** cookie. |
| `API_INTERNAL_URL` | `http://api:8080` | Usada pelo Next no servidor. |
| `NEXT_PUBLIC_API_URL` | `/api` | Browser, mesma origem. |
| `DATABASE_URL` | **obrigatória** | Um usuário só (ADR-08). |
| `AUTO_MIGRATE` | `true` | Migrations no boot com advisory lock. |
| `DATA_DIR` | `/data` | Volume persistente (segredos, storage local). |
| `AUTH_ENCRYPTION_KEYS` | gerada (ADR-09) | `1:base64key,2:base64key`; 32 bytes cada. |
| `AUTH_HMAC_KEY` | gerada (ADR-09) | HMAC de e-mail em rate limit e recovery codes. |
| `TRUSTED_PROXIES` | `private` | `private` = `10/8, 172.16/12, 192.168/16, 127/8, ::1, fc00::/7`; aceita CIDRs extras. |
| `CLIENT_IP_HEADER` | `X-Forwarded-For` | Cloudflare: `CF-Connecting-IP`. |
| `SESSION_ABSOLUTE_TTL` | `720h` | ADR-04. |
| `SESSION_IDLE_TTL` | `168h` | ADR-04. |
| `MAX_SESSIONS_PER_USER` | `10` | Revoga as mais antigas. |
| `COOKIE_SECURE` | `auto` | ADR-02. |
| `ALLOW_INSECURE_HTTP` | `false` | ADR-02. |
| `EXTRA_ORIGINS` | vazio | Origins extras no CSRF (dev). |
| `AUTH_REQUIRE_MFA_FOR_ADMINS` | `true` | ADR-05. |
| `AUTH_REQUIRE_EMAIL_VERIFICATION` | auto | ADR-11. |
| `MAIL_DRIVER` | `log` | `log` ou `smtp`. |
| `SMTP_HOST/PORT/USER/PASS/FROM` | vazio | Obrigatórios se `smtp`. |
| `BOOTSTRAP_OWNER_EMAIL` / `BOOTSTRAP_OWNER_PASSWORD` | vazio | Só se não existir owner (seção 10). |
| `CACHE_DRIVER` | `memory` | `redis` obrigatório com mais de 1 réplica da API. |
| `AUTH_DRIVER` | `builtin` | `builtin` ou `oidc` (Fase E). |
| `AUTH_HIBP_CHECK` | `false` | k-anonymity; fail-open. |

### Validações no boot (falhar com mensagem clara)
- `PUBLIC_URL` ausente ou inválida.
- `http` fora de localhost em produção sem `ALLOW_INSECURE_HTTP`.
- `MAIL_DRIVER=smtp` sem `SMTP_*`.
- `CACHE_DRIVER=memory` com indício de múltiplas réplicas (aviso, não erro).
- Chaves ausentes e `DATA_DIR` não gravável (ADR-09).
- `AUTH_ENCRYPTION_KEYS` com tamanho de chave diferente de 32 bytes.
- Combinações inválidas de flags (ROADMAP §3.3).

Endpoint `GET /healthz` (sem auth, sem dados sensíveis): verifica banco e migrations aplicadas. Usado por Coolify, Easypanel e ALB.

---

## 5. Sessões

Implementação conforme **AUTH.md §5** (scs, store com `sha256(token)`, `user_sessions` para revogação, `Establish` como único caminho de login), com estes ajustes:

- TTLs e limite de sessões vêm de env (ADR-04).
- Cookie conforme ADR-02.
- Conteúdo da sessão: apenas `sid`, `uid`, `auth_time`, `mfa_at`, `csrf`. **Nunca** roles/permissões.
- `RenewToken` em login, MFA, passkey, OIDC, reauth e registro (já aplicado no CHANGELOG; manter).
- Tabela de renovação/revogação de AUTH.md §5.5 vale integralmente.
- `Authenticate` lê `users.status` do banco a cada request. Erro de banco **não** vira anônimo (responde 500).
- **Controle de sessão para o usuário:** `GET /auth/sessions` (lista com `user_agent`, `ip` truncado, `last_seen_at`, flag `current`), `POST /auth/sessions/{id}/revoke`, `POST /auth/sessions/revoke-others`. Revogar sessão de **outro** usuário exige `user.ban` ou `role.manage` conforme o caso, é auditado e nunca revela dados de sessões fora do alvo.
- Banimento/suspensão: `RevokeAll` imediato.

---

## 6. CSRF

Implementação conforme **AUTH.md §7**, com ADR-12:

1. Métodos não seguros: se `Sec-Fetch-Site` existir, deve ser `same-origin` ou `none`.
2. Se `Origin` existir, deve estar na allowlist derivada de `PUBLIC_URL` (+ `EXTRA_ORIGINS`).
3. Requisição autenticada: `X-CSRF-Token` == `csrf` da sessão (`subtle.ConstantTimeCompare`).
4. Requisição anônima: `Content-Type: application/json` obrigatório.
5. `/admin/*`: além do acima, header `X-MS-Admin: 1`.

Nenhuma mutação por `GET`. Logout é `POST`. O token CSRF é entregue em `GET /auth/me` (e `GET /auth/csrf`).

---

## 7. IP real e rate limit

### IP real
Algoritmo (`ClientIP`):
1. `ip = RemoteAddr`. Se **não** estiver em `TRUSTED_PROXIES` → retorna `ip` (ignora headers).
2. Se estiver: percorre o header configurado **da direita para a esquerda**, pulando entradas que estão em `TRUSTED_PROXIES`; a primeira não confiável é o cliente.
3. Se `CLIENT_IP_HEADER` for de valor único (`CF-Connecting-IP`), usa o valor direto (já validado como IP).
4. Se tudo for confiável ou inválido → `RemoteAddr`.

A cadeia típica (Browser → Traefik → Next → Go) tem 2+ saltos confiáveis; `private` cobre. Em AWS, adicionar a sub-rede do ALB se não for privada.

### Limiter
Regras e tabela de limites: **AUTH.md §8.2–8.3** (verificar limiter **antes** do argon2; fail-closed em login/MFA/reset; 429 com `Retry-After`; `email_hash` por HMAC).
Backend: `memory` por padrão. Com `CACHE_DRIVER=redis`, usar INCR+TTL. Documentar no README que múltiplas réplicas da API sem Redis dividem o limite por réplica.

---

## 8. Autorização

Implementação conforme **AUTH.md §14–§16**, com:

### Regras fixas
- Zero checagem de papel/flag (`role ==`, `IsAdmin`, `IsVIP`, `isStaffOrEditor`) fora do resolver. `isStaffOrEditor` deve ser **removido** (Fase B).
- Toda rota registrada via `authz.Router.Handle` com `Policy` (`Public`, `Authenticated`, `Require`). `TestEveryRouteHasPolicy` roda no CI.
- Escopo vem do **recurso no banco**, nunca do body/query.
- 404 quando o usuário não tem relação com o recurso; 403 quando enxerga mas falta a permissão.
- Erro de banco/authz resulta em **negação**.

### Resolver (algoritmo final)
1. Usuário inativo → nega. Permissão desconhecida → nega.
2. `requires_mfa` e sessão sem MFA na janela → nega (se ADR-05 ativo).
3. Reúne fontes do escopo numa query: `role_global`, `role_group`, `override`, `vip` (ADR-06).
4. Qualquer `override` com `effect=deny` → **nega**.
5. `override allow` → permite.
6. `role_group` → permite. 7. `role_global` → permite.
8. `vip` → permite **somente** se `perm == content.read_vip`.
9. Padrão → nega.

Filtros de validade: overrides com `expires_at`; vínculos com `status = 'active'` (migration 0012). **[VERIFICAR]** se a coluna `status` foi adicionada em `roles` ou `user_roles`/`group_members`; o resolver deve filtrar ativo em **ambos** os vínculos (global e de grupo) e em `roles` se a coluna estiver lá.

### Catálogo de permissões (acréscimos a AUTH.md §14.1)
`user.reset_link` (gerar link de reset; `requires_mfa=true`), `user.sessions_revoke` (revogar sessões de terceiros). As demais seguem o AUTH.md. Catálogo é constante tipada; `SyncCatalog` no boot; owner recebe permissões novas por migration.

### Anti-escalação
**AUTH.md §15** integralmente (position, "só concede o que possui", último owner, serializable, nunca atribuir `owner` fora de `/setup`/transferência).

### Conteúdo (`CanRead`)
Resolver único conforme ROADMAP §5.2, trocando `HasActiveVIP` e `isStaffOrEditor` por `Can`:
- equipe: `Can(SeriesEdit | ChapterPublish | ReportHandle, GroupScope(ch.GroupID))`;
- VIP: `Can(ContentReadVIP, GlobalScope())`.

`/chapters/{id}/pages` chama `CanRead` **antes** de gerar qualquer URL; VIP/early com URL assinada de 5–15 min e `Cache-Control: private`. Negação: `403 vip_required` se o capítulo é listado publicamente, senão `404`.

**Decisão de produto pendente (não implementar sem confirmação):** hoje os endpoints públicos listam só `access='public'`. Se séries/capítulos VIP/early devem aparecer na listagem com cadeado, a regra muda para "listar tudo que está `published`, restringir só as páginas". Ver seção 15.

---

## 9. Contratos de API (auth)

### Endpoints
| Método e rota | Policy | Observação |
|---|---|---|
| `GET /healthz` | Public | Banco + migrations. |
| `GET /auth/me` | Public | Anônimo retorna `{ "user": null }`; autenticado retorna o objeto abaixo. |
| `GET /auth/csrf` | Authenticated | Token da sessão. |
| `POST /auth/register` | Public | `202 {"status":"check_email"}` sempre (sem enumeração). |
| `POST /auth/login` | Public | Resposta genérica; MFA pendente retorna `{"mfa_required":true}`. |
| `POST /auth/logout` | Authenticated | `204`. |
| `POST /auth/password/forgot` | Public | `202` genérico. |
| `POST /auth/password/reset` | Public | Token no corpo (vem do fragmento `#token=`). |
| `POST /auth/password/change` | Authenticated + recent auth | Revoga outras sessões. |
| `POST /auth/email/verify` / `resend` | Public / Authenticated | |
| `POST /auth/reauth` | Authenticated | Atualiza `auth_time`/`mfa_at`. |
| `POST /auth/mfa/verify` | Public (sessão pendente) | |
| `POST /auth/mfa/totp/begin` / `confirm` | Authenticated + recent auth | |
| `GET /auth/sessions`, `POST /auth/sessions/{id}/revoke`, `POST /auth/sessions/revoke-others` | Authenticated | |
| `GET /setup/status`, `POST /setup` | Public (token) | Seção 10; 404 após existir owner. |

Rotas `/admin/*` seguem `Require(perm, scope)` (AUTH.md §16) e o mapa da seção 13.

### `GET /auth/me`
```json
{
  "user": { "id": "uuid", "email": "a@b.c", "username": "ana", "email_verified": true, "status": "active" },
  "permissions": ["admin.view", "series.edit"],
  "mfa": { "enrolled": true, "verified_recently": true, "required": true },
  "csrf": "token",
  "session": { "id": "uuid", "auth_time": "2026-11-25T12:00:00Z" }
}
```
`permissions` = permissões em escopo **global** já resolvidas (inclui `requires_mfa` aplicado). Serve **só para UX** (esconder menu/botão). O servidor revalida tudo.

### Códigos de erro (campo `code` no JSON)
| Status | `code` | Front faz |
|---|---|---|
| 401 | `unauthorized` | Redireciona para `/auth/login?next=...` |
| 401 | `reauth_required` | Abre modal de reautenticação e repete a ação |
| 403 | `mfa_required` | Pede o código TOTP (reauth com MFA) |
| 403 | `mfa_enrollment_required` | Leva ao wizard de MFA |
| 403 | `forbidden` | Toast "Você não tem permissão" |
| 403 | `vip_required` | Mostra tela de VIP |
| 403 | `csrf_*` | Recarrega `/auth/me` e tenta uma vez |
| 429 | `rate_limited` | Mostra tempo de espera (`Retry-After`) |
| 503 | `hash_busy` | "Tente novamente em instantes" |

O interceptador global de 401 atual deve ser reescrito para essa tabela (ADR-13).

---

## 10. Primeiro acesso (setup)

Objetivo: instalar no Easypanel/Coolify sem abrir terminal.

1. No boot, após migrations: se **não existe** usuário com cargo `owner` ativo e `BOOTSTRAP_OWNER_*` está vazio, gera token de setup (32 bytes `crypto/rand`), grava só o **hash** (tabela própria `setup_tokens`; `auth_tokens.purpose` não inclui `setup`), e imprime no log uma linha destacada com a URL `PUBLIC_URL/setup` e o token. Regenera a cada boot enquanto não houver owner.
2. `GET /setup/status` → `{ "needs_setup": true|false }`. A página `/setup` só renderiza se `true`; caso contrário, `404`.
3. `POST /setup { token, email, username, password }`: rate limit por IP; valida política de senha; cria usuário com `email_verified_at = now()`, cargo de sistema `owner`, grupo "Padrão" (ADR-07); consome o token; `Establish` (nova sessão); responde indicando o próximo passo (wizard de MFA se ADR-05 ativo).
4. Concorrência: a criação do owner ocorre em transação com lock; dois `POST /setup` simultâneos → só um vence.
5. Com `BOOTSTRAP_OWNER_EMAIL/PASSWORD` definidos e sem owner, cria o owner no boot (sem token) e **ignora** as variáveis depois. Logar aviso para o operador remover a senha do ambiente.
6. Depois de existir owner: `/setup` e `/setup/status` deixam de funcionar (`404`).

### CLI de recuperação (documentar em `docs/runbooks/`)
- `cli bootstrap-owner` (mantido)
- `cli reset-password <email>` → imprime link de reset de uso único
- `cli mfa-reset <email>` → remove TOTP/recovery do usuário, revoga sessões, audita
- `cli sessions revoke-all <email>`

Todos auditados com ator `cli`.

---

## 11. Problemas conhecidos a corrigir primeiro (Fase A)

Origem: CHANGELOG × este plano.

| # | Problema | Correção |
|---|---|---|
| 1 | Migration 0001 cria `admin@mangashelf.local / admin123` | ADR-14: remover da migration; seed só em `seeds/dev`. Se já houver instalações, documentar troca de senha. |
| 2 | Migration 0014 semeia séries/capítulos de dev | ADR-14: mover para `seeds/dev`. |
| 3 | `locked_until` por conta | ADR-03. Remover coluna/lógica; usar limiter. |
| 4 | CSRF isenta login/register por completo | ADR-12. |
| 5 | Interceptador 401 → login | ADR-13. |
| 6 | `Secure` derivado de `APP_ENV` | ADR-01/02. |
| 7 | `api.server.ts` com `http://localhost:8080` | `API_INTERNAL_URL`. |
| 8 | Sessão 24h/4h fixa | ADR-04. |
| 9 | Leitor SSR sem cookie do usuário | Seção 3 (SSR autenticado). |
| 10 | Headers só no Caddyfile | ADR-15. |
| 11 | `GetUserByID` sem hash (já corrigido) | Manter; teste de regressão. |
| 12 | CHANGELOG com linhas duplicadas (home page) | Limpar na próxima edição. |

---

## 12. Fases

Cada fase termina quando **todos** os critérios passam e o checklist da seção 14 está verde.

### Fase A — Estabilizar e tornar portável
**Tarefas:** itens da seção 11; `PUBLIC_URL` + cookie + `ClientIP` + `TRUSTED_PROXIES`; carregamento de config com validações (seção 4); segredos gerados (ADR-09); `AUTO_MIGRATE` com advisory lock; `/healthz`; `API_INTERNAL_URL`; headers de segurança no app; compose sem proxy obrigatório (Caddy em profile) e `expose` sem `ports` para api/worker.
**Pronto quando:** a mesma imagem sobe com login funcionando (1) via Traefik com HTTPS, (2) por `http://IP` com `ALLOW_INSECURE_HTTP`, (3) atrás de proxy simulando ALB; testes de CSRF, cookie por esquema e `ClientIP` (cadeia com 2 saltos, header forjado, `RemoteAddr` não confiável) passam; nenhuma credencial em migration.

### Fase B — Autorização de verdade
**Tarefas:** resolver com "deny vence tudo" e 4ª fonte VIP; `Policy/Router` + `TestEveryRouteHasPolicy`; migrar **todas** as rotas `/admin/*` e demais para `Require(...)`; remover `isStaffOrEditor`; `CanRead` via `Can`; `groups` + `series.group_id` + FK em `group_members` (ADR-07); `GET /auth/me`; `/setup` + CLI de recuperação; `audit_log` na mesma transação das mutações.
**Pronto quando:** matriz de testes do AUTH.md §21.1 verde contra Postgres real; nenhuma ocorrência de `isStaffOrEditor`/`HasActiveVIP` fora do resolver (semgrep); instalação limpa → `/setup` → owner logado sem terminal.

### Fase C — Gestão no painel
**Tarefas:** telas de Cargos (matriz de permissões), Usuários (detalhe, sessões, ban, link de reset), Auditoria; "Minhas sessões" na conta; anti-escalação (AUTH.md §15); menu filtrado por `permissions`; modais de confirmação conforme DESIGN_PATTERN.
**Pronto quando:** admin cria cargo, atribui a usuário, revoga sessão e vê tudo no audit log; testes de escalação (AUTH.md §21.2) verdes, incluindo concorrência e último owner.

### Fase D — MFA e step-up
**Tarefas:** TOTP (cifrado, replay protegido), recovery codes, `reauth`, `RequireRecentAuth`, modal de reautenticação, wizard de MFA pós-setup, banner ADR-05.
**Pronto quando:** `role.manage` e `instance.configure` só funcionam com MFA na janela; testes de TOTP replay e reuso de token verdes.

### Fase E — Identidade externa
Passkeys, OIDC e OAuth social (AUTH.md §11.3 e §13). `AUTH_DRIVER` alterna sem mudar código.

### Em paralelo à Fase A — artefatos de deploy
`deploy/docker-compose.yml` sem proxy obrigatório; template Coolify/Easypanel (só `web` exposto); guia AWS (ALB, RDS, S3 por IAM role, `TRUSTED_PROXIES`); `docs/runbooks/` (recuperação de conta, rotação de chaves, reset de MFA).

---

## 13. Frontend e painel (DESIGN_PATTERN.md)

### Regras
- Todas as telas admin seguem `DESIGN_PATTERN.md` (tokens, `PageHeader`, `Panel`, `Modal`, `useToast`, estados de carga/erro/vazio, caixa de frase, sem `alert()`).
- Páginas públicas de auth (`/auth/login`, `register`, `forgot`, `reset`, `verify`, `mfa`) seguem o estilo do site público, não do painel.
- Link de reset/verificação usa **fragmento** (`#token=`) e a página define `Referrer-Policy: no-referrer`.
- O front esconde por UX com `permissions` de `/auth/me`; nunca decide segurança.
- Client injeta `X-CSRF-Token` e, em `/admin/*`, `X-MS-Admin: 1`.

### Sidebar (`GROUPS`)
| Grupo | Itens | Visível com |
|---|---|---|
| Geral | Dashboard | `admin.view` |
| Catálogo | Séries, Capítulos | `series.edit` / `chapter.publish` |
| Usuários | Usuários, Cargos | `user.view` / `role.manage` |
| VIP | Planos | `vip.manage` |
| Sistema | Auditoria | `audit.view` |
| Configurações | Geral, Busca, Interface, Interno | `instance.configure` |

(Grupo com 1 item vira link direto, conforme o DESIGN_PATTERN. Se um usuário só enxerga um item de um grupo, o grupo também colapsa para link direto.)

### Páginas novas
| Rota | Conteúdo | Permissão |
|---|---|---|
| `/admin/roles` | Lista de cargos, editor com matriz de permissões, posição | `role.manage` |
| `/admin/users` (detalhe em modal) | Cargos, sessões ativas, ban, "gerar link de reset" | `user.view` + ações por permissão |
| `/admin/audit` | Tabela filtrável por usuário, ação e período | `audit.view` |
| `/account/sessions` | Minhas sessões e "sair dos outros dispositivos" | Authenticated |
| `/account/security` | Trocar senha, MFA, recovery codes | Authenticated |
| `/setup` | Criação do primeiro owner | Token de setup |

Textos: ações "Revogar sessão", "Gerar link de reset", "Banir usuário", "Salvar cargo". Nome da ação igual no botão e no toast.

---

## 14. Definition of Done e anti-padrões

### Checklist de merge
- [ ] Nenhuma checagem de role/flag; só `authz.Can` com `Perm` tipada.
- [ ] Toda rota registrada com `Policy`; `TestEveryRouteHasPolicy` verde.
- [ ] Escopo derivado do recurso no banco, nunca do cliente.
- [ ] 404 vs 403 conforme seção 8.
- [ ] Mutação sensível grava `audit_log` na mesma transação.
- [ ] Erros de authz/DB resultam em negação.
- [ ] Respostas de auth sem enumeração de contas.
- [ ] Nenhum segredo, senha ou credencial em código, migration, log ou repositório.
- [ ] Funciona sem SMTP, sem Redis, com um único usuário de Postgres.
- [ ] Testado em HTTPS atrás de proxy e em HTTP direto (cookie por esquema).
- [ ] Testes unitários, de integração e (se aplicável) fuzz adicionados.
- [ ] Divergências registradas na seção 15; ADR atualizado se houve decisão nova.

### Anti-padrões proibidos
Os 18 de **AUTH.md §23**, mais:
19. Derivar `Secure`/prefixo do cookie de `APP_ENV`.
20. Isentar rota anônima de Origin/Fetch Metadata no CSRF.
21. Redirecionar para login com base só em `401` (ignorar `code`).
22. Credencial, usuário ou senha em migration.
23. Lockout de conta em `users` (usar limiter).
24. Confiar em `X-Forwarded-For` sem checar `RemoteAddr` contra `TRUSTED_PROXIES`.
25. Publicar porta da API no host.
26. `localhost` fixo para a API em código server-side.
27. Fetch autenticado no servidor sem repassar cookie, ou com cache.
28. Exigir Caddy/Traefik específico para qualquer comportamento de segurança.

---

## 15. Registro de divergências e pendências

Preencha ao trabalhar. Cada item: data, descrição, decisão.

### Verificar no código (não lido na elaboração deste plano)
- [ ] **[VERIFICAR]** Schema real de `vip_memberships` (colunas, `starts_at` existe?) para a 4ª fonte do resolver.
- [ ] **[VERIFICAR]** Em qual tabela a migration 0012 adicionou `status` (`roles` vs `user_roles`/`group_members`).
- [ ] **[VERIFICAR]** Se `group_members.group_id` já tem tabela/FK e se `series` já tem `group_id`.
- [ ] **[VERIFICAR]** Se o hasher usa semáforo, limite de parâmetros no `Verify` e hash dummy no login (AUTH.md §4, §10.2).
- [ ] **[VERIFICAR]** Se o store de sessão guarda `sha256(token)` (AUTH.md §5.2).
- [ ] **[VERIFICAR]** Se `Authenticate` trata erro de banco como 500 (e não anônimo).
- [ ] **[VERIFICAR]** Se o cadastro devolve resposta idêntica para e-mail novo/existente e se o tempo é equivalente.
- [ ] **[VERIFICAR]** Quais rotas existentes não têm `Policy` ou usam checagem de "staff".

### Decisão de produto pendente
- [ ] Séries/capítulos VIP e `early` devem aparecer na listagem pública com cadeado (restringindo só as páginas) ou ficar ocultos? Hoje ficam ocultos (CHANGELOG, "Endpoints públicos").

### Divergências já decididas (CHANGELOG × AUTH.md)
| Tema | CHANGELOG | AUTH.md | Vale |
|---|---|---|---|
| Nome do cookie | `ms_session` | `__Host-ms_session` | ADR-02 (depende do esquema) |
| Lockout | `locked_until` | backoff por limiter | ADR-03 |
| Sessão | 24h / 4h | 30d / 7d | ADR-04 (env, padrão 30d/7d) |
| Erro de login para conta inativa | genérico sempre | revela só após senha correta | AUTH.md §10.2 (revelar bloqueio apenas após senha correta) |
| CSRF anônimo | isenta login/register | Origin + Content-Type | ADR-12 |
| VIP | `vip_*` próprio | cargo com validade | ADR-06 (fonte do resolver) |
| Proxy | Caddy | Caddy | ADR-15 e seção 3 (qualquer proxy) |
