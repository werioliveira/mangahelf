-- Migration: 0019_upload_item_warning
-- Adiciona coluna de avisos a upload_items e estado 'conflict' a chapters.

ALTER TABLE chapters DROP CONSTRAINT IF EXISTS chapters_state_check;
ALTER TABLE chapters ADD CONSTRAINT chapters_state_check
    CHECK (state IN ('draft','processing','ready','published','removed','conflict'));

ALTER TABLE upload_items ADD COLUMN IF NOT EXISTS warning text;
