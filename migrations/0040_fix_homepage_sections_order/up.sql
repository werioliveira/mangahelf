-- Corrige a ordem default de homepage_sections (recommended deve ficar por ultimo).
-- So atualiza se o valor ainda for o default antigo (recommended em 2o), preservando
-- qualquer customizacao feita pelo usuario no painel.
UPDATE settings
SET value = '[{"key":"hero","enabled":true},{"key":"latest","enabled":true},{"key":"popular","enabled":true},{"key":"recommended","enabled":true}]'::jsonb,
    updated_at = now()
WHERE key = 'homepage_sections'
  AND value = '[{"key":"hero","enabled":true},{"key":"recommended","enabled":true},{"key":"latest","enabled":true},{"key":"popular","enabled":true}]'::jsonb;