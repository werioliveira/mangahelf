-- Insere chaves de settings que foram adicionadas ao seed 0013 apos sua execucao.
-- Como migrations nao re-executam, garante idempotencia com ON CONFLICT DO NOTHING.
INSERT INTO settings (key, value, type, setting_group) VALUES
    -- site (faltantes)
    ('site_keywords', '"manga, manhwa, manhua, leitura online, português"', 'string', 'site'),
    ('social_image_url', '""', 'string', 'site'),
    -- search (faltantes)
    ('search_min_query_len', '2', 'number', 'search'),
    ('search_highlight_enabled', 'true', 'boolean', 'search'),
    ('meilisearch_index_name', '"mangashelf"', 'string', 'search'),
    -- ui (faltantes)
    ('ui_font_heading', '"Space Grotesk"', 'string', 'ui'),
    ('ui_font_body', '"Inter"', 'string', 'ui'),
    ('ui_border_radius', '"0.75rem"', 'string', 'ui'),
    ('cover_aspect_ratio', '"3/4"', 'string', 'ui'),
    ('homepage_sections', '[{"key":"hero","enabled":true},{"key":"latest","enabled":true},{"key":"popular","enabled":true},{"key":"recommended","enabled":true}]', 'json', 'ui'),
    -- internal (faltantes)
    ('session_ttl_min', '"120"', 'string', 'internal'),
    ('max_upload_size_mb', '"50"', 'string', 'internal'),
    ('image_pipeline', '"imgproxy"', 'string', 'internal'),
    ('settings_cache_ttl_sec', '60', 'number', 'internal')
ON CONFLICT (key) DO NOTHING;