-- Migration: 0020_upload_state (down)

ALTER TABLE chapter_pages DROP CONSTRAINT IF EXISTS chapter_pages_chapter_id_page_number_key;
ALTER TABLE chapter_pages ADD CONSTRAINT chapter_pages_chapter_id_page_number_key
    UNIQUE (chapter_id, page_number);

ALTER TABLE upload_batches DROP CONSTRAINT IF EXISTS upload_batches_status_check;
ALTER TABLE upload_batches ADD CONSTRAINT upload_batches_status_check
    CHECK (status IN ('uploading','processing','review','published','failed'));

ALTER TABLE upload_items DROP CONSTRAINT IF EXISTS upload_items_status_check;
ALTER TABLE upload_items ADD CONSTRAINT upload_items_status_check
    CHECK (status IN ('pending','uploading','processing','ready','failed'));

DROP INDEX IF EXISTS uq_chapters_upload_item;
ALTER TABLE chapters DROP COLUMN IF EXISTS upload_item_id;

ALTER TABLE chapters DROP CONSTRAINT IF EXISTS chapters_state_check;
ALTER TABLE chapters ADD CONSTRAINT chapters_state_check
    CHECK (state IN ('draft','processing','ready','published','removed','conflict'));

ALTER TABLE chapters DROP CONSTRAINT IF EXISTS chapters_series_id_number_key;
ALTER TABLE chapters ALTER COLUMN number TYPE integer USING number::integer;
ALTER TABLE chapters ADD CONSTRAINT chapters_series_id_number_key UNIQUE (series_id, number);
