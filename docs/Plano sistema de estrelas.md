# Plano: Sistema de Estrelas (Ratings) para Mangás

## Objetivo
Permitir que usuários autenticados avaliem séries com 1–5 estrelas, exibir média e contagem na página da série, home e ranking, e usar a média como critério de ordenação.

## Modelo de dados
- Tabela `series_ratings`: `series_id (FK)`, `user_id (FK)`, `rating smallint CHECK (1..5)`, `created_at`, `updated_at`, `UNIQUE (series_id, user_id)`.
- Coluna derivada/cached em `series`: `rating_avg numeric(3,2)`, `rating_count int` (atualizada por trigger ou no service). Alternativa: view agregada.

## Backend
- `RatingService`: `Rate(ctx, userID, seriesID, rating)`, `GetRating(ctx, userID, seriesID)`, `GetAggregate(ctx, seriesID)`.
- Endpoints: `POST /series/{id}/rating` (auth), `GET /series/{id}/rating` (public, retorna user rating se auth + aggregate), `GET /series/{id}` inclui `rating_avg`/`rating_count`.
- Permissão: usuário autenticado; um voto por usuário (upsert).

## Frontend
- Componente `StarRating` (1–5, hover, readonly variant) em `apps/web/components/`.
- Página da série: exibir média + contagem e permitir voto (auth) ou prompt de login.
- Home/UpdateCard/RankRow: exibir média de estrelas.
- Ranking: ordenação por rating (opcional).

## Validação
- `go test ./...`, `tsc --noEmit`, testes de integração do rating.
- Anti-escalation: apenas o próprio usuário altera seu voto; admin não pode votar em nome de outro.

## Arquivos-chave
- Go: `internal/services/rating.go`, `internal/adapters/httpapi/rating.go`, migration `0025_series_ratings`.
- Next: `apps/web/components/StarRating.tsx`, `apps/web/lib/api.ts`, páginas de série/home.
