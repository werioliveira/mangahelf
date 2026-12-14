# Plano - App Mobile MangaShelf (Android) - v2

## 1. Visão geral

App Android focado em **leitura**, consumindo a API REST existente (contrato em `api-spec.yaml`, OpenAPI 3.0.3). Prioridade absoluta: **performance e leveza** (startup rápido, rolagem fluida no leitor, baixo consumo de RAM/APK).

**Stack:** React Native + Expo (SDK atual) + TypeScript, com `expo prebuild` (workflow bare/CNG), Hermes e Nova Arquitetura (Fabric/JSI). Sem Expo Go em produção; usar development build.

**Contexto do produto:** o MangaShelf é um SaaS **open source e self-hosted**: cada usuário/organização roda a sua instância. **Decisão atual:** o app **não pede servidor ao usuário** e não se conecta a vários sites. O desenvolvedor/dono de cada CMS define a URL da API **no build** (`EXPO_PUBLIC_API_URL` / perfil EAS): **um build por site**. Sem URL no build, o app roda em modo demonstração (mock) apenas para desenvolvimento.

**Decisões já tomadas:**

| Tema | Decisão |
|------|---------|
| Painel admin | Fora do app. Fica somente no web. |
| VIP/assinatura | Fora do app. Nenhuma tela de planos, checkout, voucher ou cupom. Assinatura só no site. |
| Criptografia dos downloads | Não usar. Armazenamento privado do app (sem permissões de storage). |
| Framework | Expo "seco" otimizado, sem bibliotecas redundantes. |
| Auth mobile | Bearer **somente para mobile**, como credencial separada da sessão web (seção 3.1). |
| Distribuição | APK direto agora; Play Store possível depois. |
| Imagens | Servidas via **imgproxy** (um por instância). O backend devolve URLs assinadas na largura pedida; o app trata `url` como opaco (seção 3.4). |
| Home | Sem `/home` na v1: composta com endpoints existentes. |
| VIP offline | Download fica no aparelho; leitura exige VIP válido (seção 7). |

## 2. Escopo funcional (MVP)

| Módulo | Funcionalidades |
|--------|-----------------|
| Servidor | Sem tela de servidor para o usuário. A URL da instância é definida no build pelo desenvolvedor (`EXPO_PUBLIC_API_URL`). |
| Autenticação | Login, cadastro, logout, lista/revogação de sessões. |
| Catálogo | Home, ranking, busca com filtros, detalhe da série, lista de capítulos. |
| Leitura | Leitor vertical (webtoon/mangá) e paginado, progresso, preload, prefs de leitura. |
| Favoritos | Adicionar, remover, listar. |
| Seguir + notificações | Seguir série e central de notificações **dentro do app** (polling). |
| Histórico | Continuar lendo, histórico, limpar histórico. |
| Offline | Baixar capítulos para ler sem internet. |
| Conteúdo VIP | O app **respeita** o status VIP para liberar/bloquear capítulos, sem vender nada. |

**Fora do MVP (v2+):** comentários, avaliações, recomendações personalizadas (endpoint já existe, fácil de adicionar), push remoto (FCM), biometria, MFA.

---

## 3. O que o OpenAPI revelou (e muda o plano)

### 3.1 Autenticação mobile por Bearer (exclusiva do mobile, sem abrir superfície nova)

**Situação atual:** a API só autentica por cookie `session`. `POST /auth/login` e `/auth/register` retornam apenas `{ user_id, email }`; `GET /auth/me` retorna só `{ user_id }`. Não há recuperação de senha (sai do MVP). Já existem `GET /auth/sessions`, `POST /auth/sessions/{id}/revoke` e `/auth/sessions/revoke-others`, que serão reaproveitados.

**Premissa honesta:** "só funciona no mobile" **não pode ser imposto criptograficamente**. Qualquer cliente HTTP consegue mandar um header, e como o projeto é open source e self-hosted, attestation (Play Integrity etc.) não se aplica. O objetivo realista e suficiente é: **o token mobile é um tipo de credencial separado, que não serve no web, nunca chega ao navegador, é revogável e não enfraquece a segurança atual.** Bearer em si não é mais fraco que cookie (é inclusive imune a CSRF); os riscos reais são vazamento (XSS, logs, URL) e confusão entre tipos de sessão. O desenho abaixo fecha esses dois.

**Regras de implementação (backend):**

1. **Endpoints próprios:** `POST /auth/mobile/login` e `POST /auth/mobile/register` (reusam o mesmo serviço, validações, lockout e rate limit do login atual; só muda a entrega da credencial). Os endpoints web continuam idênticos e **nunca** devolvem token no corpo.
2. **Token opaco, não JWT:** 32 bytes de `crypto/rand`, codificados em base64url, com prefixo fixo (ex.: `msm_`) para facilitar secret scanning e redação em logs. No banco guarda-se **apenas o hash SHA-256**; comparação em tempo constante; o valor em claro é mostrado uma única vez. Opaco permite revogação imediata; JWT não.
3. **Tipo de sessão:** coluna `client_type` (`web` | `mobile`) na tabela de sessões. O middleware aceita **cookie somente para sessões `web`** e **Bearer somente para sessões `mobile`**. Assim, um cookie roubado não vira Bearer, e um token mobile não vale como cookie.
4. **Só no header `Authorization`:** nunca aceitar token em query string, body ou cookie (vaza em logs, histórico e referer).
5. **Defesa em profundidade contra uso por navegador:** se a requisição trouxer `Origin` (browser) junto com Bearer, responder `401`. Não é fronteira de segurança (quem tem o token pode omitir o header), apenas garante que o token não funcione a partir de JS em página web.
6. **Sem CORS para o app:** o React Native nativo não usa CORS. Não adicionar origins para o mobile.
7. **CSRF:** se existe middleware CSRF para cookie, ele só pode ser dispensado quando a autenticação for um Bearer válido de sessão `mobile`. Requisições com cookie continuam protegidas como hoje.
8. **Expiração:** expiração por inatividade (ex.: 30 dias, deslizante) + teto absoluto (ex.: 90 dias), depois exige novo login. Refresh token rotativo é opcional: com token opaco e revogável no servidor, rotação traz pouco ganho no MVP. Revisitar se o modelo de ameaça mudar.
9. **Revogação:** logout revoga a sessão no servidor; troca de senha revoga todas as sessões mobile; `/auth/sessions` passa a mostrar `client_type` e nome do dispositivo (a partir do `User-Agent`/`X-App-Version`), e o revoke existente funciona sem alteração.
10. **Rate limit e logs:** mesmos limites do login atual (por IP e por conta) com `429`; o header `Authorization` é **sempre redigido** em access logs, erros e Sentry.
11. **Transporte:** HTTPS obrigatório (ver cliente abaixo).

**Regras no cliente (app):**
- Token em `expo-secure-store` (`WHEN_UNLOCKED`), nunca em SQLite/AsyncStorage, nunca em logs.
- `allowBackup="false"` no manifest, para o backup do Android não extrair dados da sessão.
- `usesCleartextTraffic=false` em produção; `http://` só em desenvolvimento/LAN, definido no build (`.env` local), nunca digitado pelo usuário.
- Em `401`: limpar token, voltar ao login.

**Testes de segurança obrigatórios (backend):**
- Cookie de sessão web enviado como Bearer → `401`.
- Token mobile enviado como cookie → `401`.
- Token revogado, expirado ou com hash inexistente → `401`.
- Bearer junto com `Origin` → `401`.
- Token na query string → ignorado (`401`).
- Login web **não** retorna token; login mobile retorna uma vez.
- Nenhum log/erro contém o token ou o header `Authorization`.
- Troca de senha invalida sessões mobile.

> Como não tenho acesso ao código Go, não validei como o middleware atual extrai a sessão. Vale revisar esse ponto (sobretudo CSRF e logs) antes de implementar.

### 3.2 Home sem endpoint agregado (v1)

Decisão: **não criar `/home` agora**. A home é montada com chamadas existentes em paralelo (`Promise.all`), cada seção independente (uma falha não derruba as outras):

| Seção | Endpoint |
|-------|----------|
| Continuar lendo | `GET /me/reading-history?limit=10` (logado) |
| Ranking | `GET /ranking?period=weekly&limit=20` |
| Últimas atualizações | `GET /search?sort=updated&limit=20` |
| Seguindo | `GET /me/follows?limit=10` (logado) |

Cada seção usa só campos de card (`id`, `slug`, `title`, `cover_url`, `type`). Cache curto em memória/SQLite para abrir instantâneo e revalidar em segundo plano. Reavaliar `/home` na v2 se medirmos que as 3-4 chamadas pesam em rede móvel.

### 3.3 Listas sem paginação (risco de performance)

| Endpoint | Problema |
|----------|----------|
| `GET /chapters?series_id=` | Retorna **array completo**, sem limit/cursor. Séries com 1000+ capítulos geram payload grande. |
| `GET /favorites` | Array completo, sem paginação. |
| `GET /me/notifications` | Array completo, sem paginação. |
| `GET /series` | Usa `limit/offset` (máx. 100), sem cursor. |

Já têm cursor: `GET /search` (`next_cursor`), `/me/reading-history`, `/me/follows` (`nextCursor`, note a diferença de nome), `/me/recommendations`.

**Pedido ao backend:** paginação por cursor em `/chapters`, `/favorites` e `/me/notifications`; e um campo de resumo nos capítulos (número, título, `is_new`, `access`) sem campos desnecessários. No app, as listas longas usam FlashList com carga incremental.

### 3.4 Imagens do leitor (imgproxy, um por backend)

**Contexto:** cada usuário roda o seu backend, então cada instância tem o **seu próprio imgproxy** (e, se quiser, o seu cache/CDN). Não existe CDN compartilhado e o app não pode assumir que exista. Redimensionamento e conversão para WebP ficam no imgproxy, **não no Go**. O `servePageImage` (`/api/pages?key=`) continua como origem/fallback e **não precisa ganhar `w`/`format`** (isso substitui a decisão anterior).

**Princípio central: o app trata `url` como opaco.** `GET /chapters/{id}/pages` já devolve `url` por página. O app só envia uma **dica de largura** e o backend decide a URL:

```
GET /chapters/{id}/pages?w=1080
→ [{ number, url, width, height, storage_key }]
```

- Com imgproxy: `url` aponta para o imgproxy, com preset, extensão `.webp` e assinatura.
- Sem imgproxy (instância simples): `url` segue sendo `/api/pages?key=...` com a imagem original. O app funciona igual nos dois casos, sem flag no cliente.
- `w` é opcional e retrocompatível; o backend faz *snap* para o preset configurado mais próximo.

**Por que o app não monta a URL do imgproxy:** a assinatura (key/salt) **não pode ficar no APK** (open source, APK extraível). Sem assinatura o imgproxy vira um redimensionador aberto (DoS e custo). **Quem assina é o backend.**

**Configuração recomendada do imgproxy (por instância):**
- URLs **assinadas** (`IMGPROXY_KEY` / `IMGPROXY_SALT`).
- **Somente presets** (`IMGPROXY_ONLY_PRESETS=true`): sem dimensões arbitrárias vindas do cliente. Exemplo: `w720`, `w1080`, `w1440`, com `resize:fit:<W>:0` (altura automática), qualidade e WebP definidos no preset. Fecha o vetor de explosão de variantes.
- `IMGPROXY_MAX_SRC_RESOLUTION` e timeouts de download para limitar abuso e custo.
- `IMGPROXY_USE_ETAG=true` e TTL longo (páginas são imutáveis).
- Cache na frente (nginx/Varnish/Cloudflare, o que a instância tiver) é muito recomendado; sem ele o imgproxy reprocessa a cada pedido.
- WebP por **extensão explícita** na URL (mais simples e cacheável que negociar por `Accept`). AVIF só se um dia valer o custo de CPU.

**Escolha da largura no app:**
- Padrão: maior preset ≤ largura da tela em px (mínimo 720); tela de 1080 px usa `w1080`.
- Configuração do usuário **"Qualidade das imagens"**: Economia de dados (`w720`) / Padrão / Alta. Vale também para **downloads**, que passam a salvar a variante escolhida (menos espaço) em vez da original.

**Capas e miniaturas:** `Series.cover_url` e `SearchSeriesResult.cover_url` já vêm prontos. Já `FollowItem` e o histórico trazem só `cover_storage_key`. **Decisão (implementada): NÃO pedir `cover_url` no backend para esses itens.** O app reconstrói a URL da capa app-side a partir da `cover_storage_key` (`src/lib/images.ts`):

- `coverUrl(key)` monta `{imgproxy}/insecure/plain/s3://mangashelf/{key}`, com base em `EXPO_PUBLIC_IMGPROXY_URL` ou, em falta, `{protocolo}//{hostname}:8081` da URL da API definida no build.
- `resolveCoverUrl(url, key)` prefere a `storage_key` (a `cover_url` vinda do servidor pode trazer `localhost` embutido, inválido no aparelho). Se só houver `cover_url` com o marcador `/insecure/plain/s3://mangashelf/`, extrai a chave e reconstrói.

Não há como o app assinar URLs de imgproxy (a assinatura não pode ficar no APK); o backend assina as URLs de páginas (`/chapters/{id}/pages`) e o app as trata como opacas.

**Cuidados que o imgproxy não resolve sozinho:**
1. **Controle de acesso (VIP):** uma URL de imgproxy assinada e cacheável é, na prática, um link público. O bloqueio (`403`) só ocorre em `/chapters/{id}/pages`. Quem obtiver a URL de um capítulo VIP acessa a imagem enquanto ela existir/estiver em cache. Mitigação: para `vip_only`/`early_access`, usar URLs com **expiração** (o imgproxy tem a opção `expires`; confirmar na sua versão) e sem cache público. Para capítulos públicos o risco é irrelevante. É decisão de produto/segurança sua; aqui só fica explícito.
2. **Páginas muito altas (webtoon/manhwa):** altura de milhares de pixels pode passar do limite de textura da GPU (comum 4096-8192 px em aparelhos fracos). Redimensionar por largura ajuda, mas tiras longas podem precisar de **fatiamento** na ingestão ou tiles no app. Testar com o pior caso do seu catálogo.
3. **`width`/`height`:** o app calcula a altura exibida por proporção (`largura da tela × height / width`), então funciona com valores originais ou redimensionados, desde que a proporção seja a mesma.

**Resumo para o backend (Go):** adicionar `w` opcional a `/chapters/{id}/pages`, mapear para preset, **assinar a URL** e devolver em `url`; devolver `cover_url` em follows/histórico; manter `/api/pages` como está.

### 3.5 Progresso de leitura: rotas reais

O plano antigo citava `POST /chapter-reads`, que **não existe**. As rotas reais:

| Ação | Endpoint |
|------|----------|
| Salvar progresso | `PUT /me/reading-progress` com `{ series_id, chapter_id, page, page_count, client_ts }` → `204` |
| Capítulos lidos de uma série | `GET /me/chapter-reads?series_id=` → `{ chapter_ids }` (ou `GET /me/reading-progress/{series_id}` → `{ read_chapter_ids }`) |
| Histórico | `GET /me/reading-history?cursor=&limit=` |
| Limpar | `DELETE /me/reading-history` e `DELETE /me/reading-history/{series_id}` |
| Ligar/desligar histórico | `GET/PUT /me/history-enabled` |

Observações:
- O `PUT` tem **rate limit (`429`)**: o app deve fazer **debounce** (ex.: salvar ao trocar de capítulo e a cada N segundos/páginas, não a cada scroll).
- `client_ts` em ms já suporta a **fila offline** com resolução por timestamp.
- Itens de `/me/reading-history` (conforme `ListHistory` do backend): `series_id`, `chapter_id`, `chapter_number`, `chapter_title`, `series_title`, `series_slug`, `cover_storage_key`, `page` e um timestamp (`read_at` ou `updated_at`). O schema `ReadingHistoryItem` será adicionado ao spec; **confirmar o nome exato do timestamp** antes de gerar os tipos.
- Note que o histórico traz `cover_storage_key` e não `cover_url`: o app não pode montar a URL (assinatura fica no backend), então o backend deve devolver `cover_url` (seção 3.4).

### 3.6 Outros pontos

- Slug: use `GET /series/by-slug/{slug}` (não existe `/series/{slug}`). Para abrir capítulo por número: `GET /chapters/lookup?series_slug=&number=`.
- Séries e capítulos têm campo `access`: `public | vip_only | early_access`. É isso que o app usa para exibir cadeado.
- `GET /public/settings` retorna `{ key, value, type, setting_group }`. Chaves confirmadas do grupo de leitura: `reading_direction` (string, padrão `"ltr"`), `reader_fit_mode` (string, padrão `"width"`) e `preload_pages` (number, padrão `3`). O app usa esses valores como padrão da instância e permite override local do usuário.
- `/auth/me` não traz VIP: o app chama `GET /vip/me` (`{ active, plan, expires_at, days_remaining }`) após login e em intervalos.
- Seguir: `POST/DELETE /me/follows/{series_id}`, `GET /me/follows`. Notificações: `GET /me/notifications`, `PATCH /me/notifications` (`{ notificationId, read }`), `POST /me/notifications/read-all`.
- Não há endpoint de **push token**. Push remoto exige criar `POST /me/push-tokens` + worker que dispara FCM. Fica para v2; no MVP, polling de `/me/notifications` ao abrir o app e ao voltar ao foreground.
- A API **não tem versionamento** (`/v1`) nem header de versão. Como app instalado não atualiza junto com o backend, recomendo `X-App-Version` e prefixo `/v1` antes de publicar.

---

## 4. Endpoints usados pelo app (todos existentes, salvo indicação)

| Área | Endpoint |
|------|----------|
| Auth | `POST /auth/mobile/register`, `POST /auth/mobile/login` (novos), `POST /auth/logout`, `GET /auth/me`, `GET /auth/sessions`, `POST /auth/sessions/{id}/revoke`, `POST /auth/sessions/revoke-others` |
| Catálogo | `GET /series`, `GET /series/by-slug/{slug}`, `GET /ranking`, `GET /filters`, `GET /search` |
| Capítulos | `GET /chapters?series_id=`, `GET /chapters/lookup`, `GET /chapters/{id}/pages`, `GET /api/pages?key=` |
| Favoritos | `GET /favorites`, `POST /favorites`, `DELETE /favorites/{series_id}` |
| Seguir | `GET /me/follows`, `POST/DELETE /me/follows/{series_id}`, `GET/PATCH /me/notifications`, `POST /me/notifications/read-all` |
| Leitura | `PUT /me/reading-progress`, `GET /me/reading-progress/{series_id}`, `GET /me/chapter-reads`, `GET/DELETE /me/reading-history`, `GET/PUT /me/history-enabled` |
| Status VIP | `GET /vip/me` (somente leitura) |
| Config | `GET /public/settings` |
| **Novos (aprovados e já implementados)** | `POST /auth/mobile/login`, `POST /auth/mobile/register`, Bearer no middleware (somente sessões `mobile`), `w`/`format=webp` em `/chapters/{id}/pages` (URL assinada do imgproxy em `url`), paginação por cursor em `/chapters`, `/favorites`, `/me/notifications`, envelope `{items, next_cursor}` (sem `limit`/`cursor` preserva array legacy) |
| **Novos (recomendados)** | `/v1` e `X-App-Version` antes de publicar; push tokens (v2) |
| **Adiados** | `GET /home` (v2), push tokens (v2) |

**Removidos do plano:** todos os `/admin/*`, `/vip/plans`, `/vip/voucher`, `/vip/coupon`, `/webhooks/*`, MFA (não implementado), `/setup`, RSS, comentários e avaliações (v2).

---

## 5. Arquitetura (enxuta)

```
mobile/
├── app/                          (Expo Router)
│   ├── _layout.tsx
│   ├── (tabs)/
│   │   ├── index.tsx             Home
│   │   ├── search.tsx
│   │   ├── library.tsx           Favoritos + Seguindo + Baixados
│   │   └── profile.tsx           Conta, histórico, sessões, prefs
│   ├── series/[slug].tsx
│   ├── read/[slug]/[number].tsx  Leitor
│   ├── notifications.tsx
│   └── (auth)/login.tsx, register.tsx
├── components/
│   ├── SeriesCard.tsx            (memo)
│   ├── ChapterRow.tsx            (memo)
│   ├── Reader/
│   │   ├── VerticalReader.tsx
│   │   ├── PagedReader.tsx
│   │   └── PageImage.tsx
│   └── DownloadButton.tsx
├── lib/
│   ├── api/                      cliente tipado (openapi-typescript + openapi-fetch)
│   ├── auth.ts                   SecureStore + interceptor 401
│   ├── db.ts                     expo-sqlite
│   ├── downloads.ts              expo-file-system
│   ├── progressQueue.ts          fila offline de progresso
│   └── notifications.ts          polling
└── app.json / eas.json
```

Navegação em 4 abas (Home, Busca, Biblioteca, Perfil) em vez de 6 telas soltas: menos telas montadas, menos memória.

**Estado:** Zustand com seletores finos para sessão, prefs e fila de downloads. Dados de servidor com cache simples (TanStack Query é opcional; se quiser o mínimo de dependências, cache em memória + SQLite basta).

**Cliente da API:** gerar tipos com `openapi-typescript` a partir do `api-spec.yaml` e usar `openapi-fetch` (cerca de 6 KB), sem axios.

---

## 6. Leitor (o coração da performance)

- **Lista:** `FlashList` com `estimatedItemSize`/`overrideItemLayout` calculado de `width`/`height` da API (altura = largura da tela × height/width). Sem "pulo" de layout.
- **Imagens:** `expo-image` com `cachePolicy: "disk"`, `recyclingKey`, `contentFit: "contain"`. Pedir `GET /chapters/{id}/pages?w=<largura da tela ou preferência do usuário>` e usar a `url` devolvida como está (opaca).
- **Preload:** `Image.prefetch` de N páginas à frente (padrão 3, mais baixo em aparelhos de pouca RAM). Não prefetch para trás.
- **Zoom/gestos:** `react-native-gesture-handler` + `reanimated` (UI thread), nunca no JS thread.
- **Modos:** vertical contínuo (padrão) e paginado horizontal LTR/RTL.
- **Progresso:** debounce; grava local no SQLite imediatamente e envia `PUT /me/reading-progress` em lote leve (ao trocar de capítulo, ao pausar o app, a cada ~10s de leitura). Falhou/offline → fila com `client_ts`.
- **Capítulo bloqueado (`403`):** exibir "Conteúdo exclusivo VIP. Disponível para assinantes." **sem link, botão ou menção a pagamento** (política Google Play). Verificar o texto exato antes da publicação.
- **Aparelhos fracos:** limitar prefetch, reduzir resolução de decodificação e desativar animações extras quando `RAM` baixa.

---

## 7. Offline / downloads

1. Usuário toca em "Baixar" → `GET /chapters/{id}/pages` → lista de URLs.
2. Baixa cada imagem com `expo-file-system` (`createDownloadResumable`) para `documentDirectory/chapters/{chapterId}/{n}.webp`, com **concorrência limitada (3)**.
3. Metadados (série, capítulo, páginas, tamanho, status) no `expo-sqlite`.
4. Leitor checa SQLite: se baixado, usa `file://` local; senão rede.
5. Sem criptografia: armazenamento privado do app, sem permissões de storage.
6. Gerenciador de espaço: tela com tamanho usado, apagar por capítulo/série e limite configurável.
7. Ao voltar a conexão, a fila de progresso é enviada.

**Política de VIP offline (decidida):**
- Capítulos `vip_only`/`early_access` só podem ser **baixados** com `GET /vip/me` ativo.
- Se o VIP expirar, o arquivo **não é apagado** automaticamente, mas **não pode ser aberto** enquanto o VIP estiver inativo (cadeado com a mesma mensagem neutra da seção 6).
- Ao abrir um capítulo VIP baixado, o app revalida `GET /vip/me`. Sem rede, usa o último status em cache com `expires_at`: abre se ainda estiver dentro da validade conhecida, mais uma tolerância curta (sugestão: 72 h); passada a tolerância, exige revalidação online.
- Como os downloads não são criptografados (decisão sua), esse bloqueio é **controle de UX, não DRM**: impede o uso normal, não um usuário determinado com acesso root ao aparelho. Está coerente com o escopo, mas vale deixar claro.

---

## 8. Servidor, autenticação e sessão

**Servidor definido no build (um build por site/CMS):**
- O usuário **não** informa servidor no app. Não há tela "Endereço do servidor" nem URL salva/editável.
- O desenvolvedor define `EXPO_PUBLIC_API_URL` (e, opcionalmente, `EXPO_PUBLIC_IMGPROXY_URL`) no `.env` local (dev/Expo Go) ou no ambiente do build EAS de cada site. O cliente (`src/lib/api/client.ts`) usa somente essa URL; `useApiMode()` também deriva dela.
- Produção exige `https://`; `http://` fica restrito a dev/LAN pelo build.
- Enviar `X-App-Version` e `X-Client: mobile` em todas as requisições (telemetria e compatibilidade, **não** segurança).

**Sessão:**
- Token Bearer (seção 3.1) em `expo-secure-store`; interceptor anexa `Authorization` e trata `401`.
- Pós-login: `GET /auth/me` + `GET /vip/me` em paralelo.
- Tela "Dispositivos conectados" usando `/auth/sessions`.
- Senha mínima de **12 caracteres** no cadastro (regra do backend; validar também no cliente).

## 9. Status VIP no app (somente leitura)

- `GET /vip/me` após login e ao voltar ao foreground (cache de poucos minutos).
- `access` do capítulo/série define cadeado.
- Sem checkout, sem planos, sem voucher/cupom, sem link para pagamento.
- Quem assina pelo site passa a ter acesso ao reabrir/atualizar o app.

---

## 10. Notificações

- **MVP:** central in-app (`/me/notifications`) com polling ao abrir o app e ao voltar ao foreground; badge de não lidas.
- **v2:** push FCM. Requer backend novo: `POST /me/push-tokens`, `DELETE`, e worker que dispara ao publicar capítulo de série seguida. `POST_NOTIFICATIONS` só então.

---

## 11. Performance e tamanho do app (checklist)

**Build**
- `expo prebuild` + Hermes + Nova Arquitetura habilitada.
- **R8/ProGuard** (minify + shrinkResources) ligado.
- **AAB** com splits por ABI (ou APK por ABI só arm64-v8a para distribuição direta).
- **Baseline Profiles** para startup.
- Remover: `@react-native-async-storage` (SQLite/SecureStore cobrem), `react-native-svg` (se não usar), qualquer lib de UI pesada.

**Runtime**
- `FlashList` em todas as listas; `memo` em cards; `keyExtractor` estável.
- Zustand com seletores; evitar Context para dados que mudam muito.
- Imagens sempre via `expo-image`, nunca `Image` do RN.
- Splash curta; hidratar sessão e prefs do SecureStore/SQLite antes de montar o resto.
- Evitar `console.log` em produção; `inlineRequires` no Metro.

**Medição**
- Testar em dispositivo de entrada (Android Go, 2-3 GB RAM).
- Medir: tempo até home, FPS no leitor, pico de memória em capítulo longo, tamanho do APK.
- Sentry ou Firebase Crashlytics para crashes e ANRs.

---

## 12. Dependências sugeridas (mínimas)

```
expo, expo-router, expo-secure-store, expo-file-system, expo-sqlite,
expo-image, expo-linking, expo-notifications (somente v2),
@shopify/flash-list, zustand,
react-native-gesture-handler, react-native-reanimated,
openapi-fetch  (dev: openapi-typescript)
```

---

## 13. Build Android

- `eas.json`: `preview` (APK) e `production` (AAB).
- Pacote `com.mangashelf.app`.
- Permissões: **apenas `INTERNET`** (e `POST_NOTIFICATIONS` na v2). Sem `READ/WRITE_EXTERNAL_STORAGE`, sem `CAMERA`.
- Manifest: `allowBackup="false"`; `usesCleartextTraffic="false"` (exceção apenas via configuração de desenvolvimento).
- Distribuição: **APK direto** inicialmente (chave de assinatura guardada com segurança; ela precisa ser a mesma em todas as atualizações). Se for à Play Store depois, revisar a política de conteúdo pago e declarar que o app não vende nem direciona para pagamento.

---

## 14. Cronograma revisado

| Semana | Entrega |
|--------|---------|
| 0 (backend) ✅ | Concluída: auth mobile (`/auth/mobile/*`, `client_type`, middleware, testes de segurança), `w`/`format=webp` em `/chapters/{id}/pages` com URLs assinadas do imgproxy (presets, ONLY_PRESETS, ETag/cache), paginação por cursor em `/chapters`, `/favorites`, `/me/notifications`, schema atualizado no `api-spec.yaml` e tipos regenerados |
| 1 ✅ | Projeto Expo em `apps/mobile` (SDK ~58, blank-typescript), tipos gerados do OpenAPI, auth mobile (login/cadastro/logout/sessões), abas, home composta (ranking, busca, atualizações, histórico, seguindo), leitor vertical/paginado com `?page=` |
| 2 ✅ | Detalhe da série, lista de capítulos paginada, favoritos/seguir otimistas, progresso de leitura local+API, downloads offline (expo-file-system + SQLite, concorrência 3), seção Baixados na biblioteca |
| 3 | Notificações in-app, status VIP e bloqueio de conteúdo, tela de dispositivos/sessões |
| 4 | Otimização, testes em aparelho fraco (adb/Android SDK ainda não configurados), Sentry, build AAB/APK (EAS), ajustes de UX |
| 5 | Publicação APK direta, revisão de política Google Play |

Cortes que já reduziram escopo: admin, VIP/pagamentos, criptografia, push remoto.

---

## 15. Riscos e mitigações

| Risco | Mitigação |
|-------|-----------|
| Cookie de sessão instável em RN | Bearer exclusivo do mobile no backend (seção 3.1) |
| Token mobile usado fora do app / vazado | Opaco, hash no banco, revogável, sem query string, logs redigidos; não é DRM nem prova de "app oficial" |
| imgproxy aberto ou sem cache sobrecarrega o servidor | URLs assinadas pelo backend, `ONLY_PRESETS`, limites de resolução, cache na frente |
| URL de imgproxy de capítulo VIP funciona como link público | URLs com expiração para `vip_only`/`early_access` (seção 3.4) |
| Tiras muito altas excedem textura da GPU | Fatiar na ingestão ou tiles; testar no pior caso |
| Imagens grandes travam o leitor | imgproxy (WebP, presets) + cache imutável + tamanho pré-calculado + prefetch limitado |
| `/chapters` sem paginação em séries longas | Cursor no backend; FlashList no app |
| `429` no progresso de leitura | Debounce + fila local com `client_ts` |
| App instalado vs backend evoluindo | `/v1` e `X-App-Version` |
| Política da Google Play sobre conteúdo pago | App não vende nem direciona para pagamento; revisar antes de publicar |
| Chaves de settings divergentes | Confirmar `reading_direction`/`preload_pages` no grupo `reading` |

---

## 16. Pendências

Respondidas: Bearer só mobile, cache/`w`/WebP, home sem `/home`, chaves de settings, formato do histórico, política de VIP offline, distribuição por APK.

Em aberto:
1. Confirmar o nome do timestamp em `ReadingHistoryItem` (`read_at` vs `updated_at`) ao adicionar ao spec.
2. Revisar o middleware atual de auth/CSRF/logs antes de implementar a seção 3.1.
3. Definir tempos de expiração do token mobile (sugestão: 30 dias de inatividade, 90 absolutos).
4. Definir os presets do imgproxy (sugestão `w720`/`w1080`/`w1440`), onde fica o cache (por instância) e se capítulos VIP terão URL com expiração.
5. Tolerância offline para VIP expirado (sugestão: 72 h).
6. Multi-servidor no app? **Resolvido:** não. Um build por site; URL definida no build pelo desenvolvedor.

## 17. Próximos passos imediatos

1. Aplicar os ajustes de backend da Semana 0. ✅ (já aplicado e testado ao vivo)
2. Criar `mobile/` e inicializar o Expo com prebuild. ✅ (feito em `apps/mobile`)
3. Gerar tipos com `openapi-typescript` a partir do `api-spec.yaml`. ✅ (feito)
4. Implementar auth, abas e home. ✅ (feito)
5. Construir o leitor vertical com FlashList primeiro: é a peça que define a performance do app. ✅ (feito)

---

## 18. Estado atual da implementação (atualizado)

### O que está feito e commitado

**Backend (commitado):**
- `3d45819` — mobile Bearer auth: tokens opacos `msm_`, hash SHA-256, `client_type` (web/mobile), CSRF dispensado só para mobile Bearer, middleware rejeita cookie como Bearer e vice-versa, rotas `/auth/mobile/login|register|logout`, `client_type`/`device_name` nas sessões.
- `411ea56` — `w`/`format=webp` em `/chapters/{id}/pages`: `SnapWidth` com presets, `BuildSized` rejeita format não-webp, imgproxy assinado com HMAC, fallback estático `/api/pages`, 400s para `w` inválido e `format` não-webp.
- `8e046e1` — `sql.NullString` para `username` (fixa NULL quebrando register/login).
- `c21c3bf` — paginação por cursor opt-in em `/chapters`, `/favorites`, `/me/notifications`; envelope `{items, next_cursor}`; sem `limit`/`cursor` preserva array legacy.
- Spec `api-spec.yaml` regenerada com `/auth/mobile/*`, `bearerAuth`, `Session.client_type`, `w`/`format`; tipos mobile regenerados via `gen:api`.
- Testes de segurança mobile (`mobile_test.go`, `auth_mobile_test.go`) passando; `go build`, `go test`, `go vet` limpos.

**Mobile (`apps/mobile/`, commitado, `51eb932` HEAD):**
- Expo SDK ~58.1.2, React Native 0.88.2, TypeScript ~6.0.3, Hermes, Nova Arquitetura.
- `npx expo lint`, `npx tsc --noEmit`, `npx expo-doctor` (20/20), `npx expo export --platform android` — todos OK.
- Telas: home (ranking, busca, atualizações, histórico, seguindo), ranking, search, library (favoritos/seguindo/baixados), profile, series/[slug], read/[slug]/[number] (vertical/paginado, `?page=`, offline via SQLite), notifications, history, downloads/[slug], (auth)/login, (auth)/register. (Sem tela de servidor: URL vem do build.)
- Auth mobile: login/cadastro com SecureStore, interceptor 401, `X-Client: mobile`, `X-App-Version`, Bearer.
- `coverUrl`/`resolveCoverUrl` reconstrói capas app-side da `cover_storage_key` (sem `cover_url` do backend).
- Downloads offline: `expo-file-system` (API nova `File`/`Directory`/`Paths`), concorrência 3, `expo-sqlite` metadados, seção Baixados.
- Estado: Zustand + `expo-sqlite` persistência (`mangashelf.db`, tabela `kv`).
- Variáveis de env: `.env.example` com `EXPO_PUBLIC_API_URL` e `EXPO_PUBLIC_IMGPROXY_URL`.

### O que ainda falta (v1)

- **Testes em aparelho:** validação em curso via **Expo Go** no celular do desenvolvedor (Metro na LAN). Development build/EAS ainda pendente; comportamento paginado/offline/SQLite após reiniciar o app precisa ser conferido em aparelho.
- **Build Android:** `eas build --profile development` ou `npx expo run:android` ainda não executado; APK/AAB não gerado.
- **Notificações in-app:** telas existem, mas polling de `/me/notifications` ao voltar ao foreground precisa ser aprimorado.
- **Status VIP/bloqueio:** `GET /vip/me` preparado no cliente; cadeado de capítulo VIP não implementado na UI.
- **Sessões/dispositivos:** tela de listagem/revogação de sessões (`/auth/sessions`) preparada no cliente, sem UI dedicada.
- **Servidor:** sem tela de servidor para o usuário. URL da API (e do imgproxy) definida no build (`EXPO_PUBLIC_API_URL`); um build por site/CMS. Sem URL no build, modo demonstração (mock) só para dev.
- **`/v1` e `X-App-Version`:** cliente envia `X-App-Version`, mas sem prefixo `/v1` na URL.

### Decisões já tomadas (relevantes para retomada)

- App é reader-only: sem admin, sem VIP/pagamentos, sem push remoto, sem criptografia de downloads.
- Capas: NÃO seguir `cover_url` do backend; manter `cover_storage_key` e reconstruir URL app-side via `coverUrl(key)`/`resolveCoverUrl`.
- Paginação cursor: opt-in, backward-compatível com legacy.
- Auth mobile: Bearer separado da sessão cookie web; `msm_` prefixo; 401 se Origin + Bearer (navegador).
- Imgproxy: URLs assinadas pelo backend; app trata `url` como opaca; `w` snap para presets; `format=webp` apenas.
- Servidor: **um build por site/CMS**. A URL da API é definida pelo desenvolvedor no build (`EXPO_PUBLIC_API_URL`); o usuário nunca digita IP/URL no app.

---

## 19. Próximos passos para retomada (ordem sugerida)

1. **Configurar ambiente Android:** instalar Android SDK, configurar `adb`, criar emulador ou usar dispositivo físico para testar o app em runtime (leitor paginado, offline, SQLite persistência após reinício).
2. **Validar live com o binário mais recente:** o binário rodante precisa ser restartado com os commits `8e046e1` (NULL username) e `c21c3bf` (paginação) para provar register/login ao vivo e envelopes paginados.
3. **Completar v1:** notificações polling, status VIP/bloqueio, tela de sessões.
4. **Build:** `eas build --profile development` (development build) e depois `eas build --profile production` (AAB/APK).
5. **Política Google Play:** revisar antes de publicar (app não vende nem direciona para pagamento).

**Nota:** `deploy/docker-compose.infra.yml` está modificado localmente pelo usuário e deliberadamente excluído de todos os commits — não commitar.

