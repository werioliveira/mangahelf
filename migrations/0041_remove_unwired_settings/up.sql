-- Remove configuracoes que nao estao plugadas no codigo (nao serao mais exibidas no painel).
DELETE FROM settings WHERE key IN (
    'smtp_enabled', 'smtp_host', 'smtp_port', 'smtp_user', 'smtp_from_email',
    'rate_limit_login', 'rate_limit_search',
    'chapter_number_decimals', 'max_alt_titles', 'allowed_image_formats'
);