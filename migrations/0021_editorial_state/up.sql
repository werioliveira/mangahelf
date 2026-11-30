-- Migration: 0021_editorial_state
-- Separa estado editorial do capítulo (needs_review, draft, scheduled, published)
-- Adiciona flags de conflito: has_conflict, number_ambiguous

-- 1. Adiciona colunas de conflito
ALTER TABLE chapters
    ADD COLUMN IF NOT EXISTS has_conflict boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS number_ambiguous boolean NOT NULL DEFAULT false;

-- 2. Atualiza CHECK constraint do estado editorial
-- Valores válidos: needs_review, draft, scheduled, published, removed
-- (processing e conflict são estados legados do pipeline de upload; mantemos compatibilidade
--  mas o novo fluxo editorial não os usa como estado "editorial" primário)
ALTER TABLE chapters DROP CONSTRAINT IF EXISTS chapters_state_check;
ALTER TABLE chapters ADD CONSTRAINT chapters_state_check
    CHECK (state IN ('needs_review','draft','scheduled','published','removed','processing','conflict'));

-- 3. Migra estado editorial existente
-- published permanece published
-- removed permanece removed (estado terminal de exclusão lógica)
-- Todo o resto (draft, conflict, processing, ready, etc.) -> needs_review
UPDATE chapters
SET state = 'needs_review'
WHERE state NOT IN ('published', 'removed');

-- 4. Índices úteis para consultas de conflito
CREATE INDEX IF NOT EXISTS idx_chapters_has_conflict ON chapters(has_conflict) WHERE has_conflict = true;
CREATE INDEX IF NOT EXISTS idx_chapters_number_ambiguous ON chapters(number_ambiguous) WHERE number_ambiguous = true;
CREATE INDEX IF NOT EXISTS idx_chapters_state ON chapters(state);