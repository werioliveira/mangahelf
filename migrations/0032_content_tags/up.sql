-- Migration: 0032_content_tags
-- Tabelas de tags de conteúdo para classificação de séries (gênero, aviso de conteúdo, tema)

CREATE TABLE content_tags (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug        text NOT NULL UNIQUE,
    label       text NOT NULL,
    description text,
    category    text NOT NULL CHECK (category IN ('genre','content_warning','theme')),
    color       text NOT NULL DEFAULT '#6366f1',
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS series_tags (
    series_id uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    tag_id    uuid NOT NULL REFERENCES content_tags(id) ON DELETE CASCADE,
    PRIMARY KEY (series_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_content_tags_category ON content_tags(category);
CREATE INDEX IF NOT EXISTS idx_content_tags_slug ON content_tags(slug);
CREATE INDEX IF NOT EXISTS idx_series_tags_series ON series_tags(series_id);
CREATE INDEX IF NOT EXISTS idx_series_tags_tag ON series_tags(tag_id);