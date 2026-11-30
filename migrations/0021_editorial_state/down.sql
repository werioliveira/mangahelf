-- Migration: 0021_editorial_state (down)
-- Reverte estado editorial e remove flags de conflito

-- 1. Colapsa needs_review de volta para draft
-- published permanece published
-- removed permanece removed
-- needs_review -> draft
UPDATE chapters
SET state = 'draft'
WHERE state = 'needs_review';

-- 2. Restaura CHECK constraint original (compatível com 0020)
ALTER TABLE chapters DROP CONSTRAINT IF EXISTS chapters_state_check;
ALTER TABLE chapters ADD CONSTRAINT chapters_state_check
    CHECK (state IN ('draft','processing','ready','published','removed','conflict'));

-- 3. Remove índices de conflito
DROP INDEX IF EXISTS idx_chapters_has_conflict;
DROP INDEX IF EXISTS idx_chapters_number_ambiguous;
DROP INDEX IF EXISTS idx_chapters_state;

-- 4. Remove colunas de conflito
ALTER TABLE chapters DROP COLUMN IF EXISTS has_conflict;
ALTER TABLE chapters DROP COLUMN IF EXISTS number_ambiguous;