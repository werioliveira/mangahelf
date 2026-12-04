-- Seed de configurações do CMS (grupos site, search, ui, internal).
-- Usa ON CONFLICT DO NOTHING para ser idempotente em reexecuções.
INSERT INTO settings (key, value, type, setting_group) VALUES
    -- site
    ('app_name', '"MangaShelf"', 'string', 'site'),
    ('site_title', '"MangaShelf"', 'string', 'site'),
    ('site_description', '"A melhor plataforma de mangás em português"', 'string', 'site'),
    ('site_keywords', '"manga, manhwa, manhua, leitura online, português"', 'string', 'site'),
    ('social_image_url', '""', 'string', 'site'),
    ('maintenance_mode', 'false', 'boolean', 'site'),
    ('registration_enabled', 'true', 'boolean', 'site'),
    -- search
    ('search_engine', '"postgres"', 'string', 'search'),
    ('search_provider', '"postgres"', 'string', 'search'),
    ('search_min_query_len', '2', 'number', 'search'),
    ('search_highlight_enabled', 'true', 'boolean', 'search'),
    ('meilisearch_index_name', '"mangashelf"', 'string', 'search'),
    -- ui
    ('ui_primary_color', '"#3b82f6"', 'color', 'ui'),
    ('ui_secondary_color', '"#1e293b"', 'color', 'ui'),
    ('ui_accent_color', '"#f59e0b"', 'color', 'ui'),
    ('ui_theme', '"light"', 'string', 'ui'),
    ('ui_font_heading', '"Space Grotesk"', 'string', 'ui'),
    ('ui_font_body', '"Inter"', 'string', 'ui'),
    ('ui_border_radius', '"0.75rem"', 'string', 'ui'),
    ('cover_aspect_ratio', '"3/4"', 'string', 'ui'),
    ('homepage_sections', '[{"key":"hero","enabled":true},{"key":"latest","enabled":true},{"key":"popular","enabled":true},{"key":"recommended","enabled":true}]', 'json', 'ui'),
    -- internal
    ('session_ttl_min', '"120"', 'string', 'internal'),
    ('max_upload_size_mb', '"50"', 'string', 'internal'),
    ('image_pipeline', '"imgproxy"', 'string', 'internal'),
    ('settings_cache_ttl_sec', '60', 'number', 'internal')
ON CONFLICT (key) DO NOTHING;
