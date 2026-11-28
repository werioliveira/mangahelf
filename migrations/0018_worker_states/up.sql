-- Migration: 0018_worker_states
-- Adiciona o estado 'ready' (processado, aguardando revisao/publicacao) a
-- capitulos e liga cada item de upload ao capitulo gerado (idempotencia do worker).

ALTER TABLE chapters DROP CONSTRAINT IF EXISTS chapters_state_check;
ALTER TABLE chapters ADD CONSTRAINT chapters_state_check
    CHECK (state IN ('draft','processing','ready','published','removed'));

ALTER TABLE upload_items ADD COLUMN IF NOT EXISTS chapter_id uuid REFERENCES chapters(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_upload_items_chapter ON upload_items(chapter_id);
