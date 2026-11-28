-- Migration: 0020_upload_state
-- Modelo de dados e máquina de estados para upload de capítulos.
--
-- Decisões:
--  * Tabela de páginas canônica é `chapter_pages` (existe em 0001_core).
--    `pages` (legado) permanece; `chapter_pages` é a usada pelo upload pipeline.
--    A coluna de ordenação é `page_number` (renomeada conceitualmente para
--    `position` via UNIQUE DEFERRABLE em chapter_pages(chapter_id, page_number)).
--  * chapters.number: int -> numeric(8,2) preservando dados (USING number::numeric).
--  * UNIQUE (series_id, number) já existe em chapters; recriada após conversão.
--  * chapters ganha upload_item_id (FK -> upload_items.id) para idempotência;
--    também mantém upload_items.chapter_id (bidirecional documentado).
--  * Estados do item: uploading, uploaded, queued, processing, ready, failed, cancelled.
--  * Estados do capítulo: draft, ready, published, removed (compat: processing, conflict).
--  * Chaves opacas de página: series/{series_id}/chapters/{chapter_id}/{page_id}.{ext}

-- chapters.number: int -> numeric(8,2)
ALTER TABLE chapters ALTER COLUMN number TYPE numeric(8,2) USING number::numeric(8,2);

-- Ajusta CHECK de chapters.state (mantém compatibilidade com processing/conflict)
ALTER TABLE chapters DROP CONSTRAINT IF EXISTS chapters_state_check;
ALTER TABLE chapters ADD CONSTRAINT chapters_state_check
    CHECK (state IN ('draft','processing','ready','published','removed','conflict'));

-- Idempotência: upload_item_id em chapters
ALTER TABLE chapters ADD COLUMN IF NOT EXISTS upload_item_id uuid REFERENCES upload_items(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_chapters_upload_item ON chapters(upload_item_id) WHERE upload_item_id IS NOT NULL;

-- Restaura UNIQUE (series_id, number) após conversão (idempotente)
ALTER TABLE chapters DROP CONSTRAINT IF EXISTS chapters_series_id_number_key;
ALTER TABLE chapters ADD CONSTRAINT chapters_series_id_number_key UNIQUE (series_id, number);

-- upload_items: estados alvo
UPDATE upload_items SET status='uploading' WHERE status='pending';
ALTER TABLE upload_items DROP CONSTRAINT IF EXISTS upload_items_status_check;
ALTER TABLE upload_items ADD CONSTRAINT upload_items_status_check
    CHECK (status IN ('uploading','uploaded','queued','processing','ready','failed','cancelled'));

-- upload_batches: estados alvo
ALTER TABLE upload_batches DROP CONSTRAINT IF EXISTS upload_batches_status_check;
ALTER TABLE upload_batches ADD CONSTRAINT upload_batches_status_check
    CHECK (status IN ('uploading','uploaded','queued','processing','ready','failed','cancelled','review','published'));

-- chapter_pages: UNIQUE (chapter_id, page_number) DEFERRABLE para reordenar em lote
ALTER TABLE chapter_pages DROP CONSTRAINT IF EXISTS chapter_pages_chapter_id_page_number_key;
ALTER TABLE chapter_pages ADD CONSTRAINT chapter_pages_chapter_id_page_number_key
    UNIQUE (chapter_id, page_number) DEFERRABLE INITIALLY DEFERRED;
