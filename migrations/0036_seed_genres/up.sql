-- Migration: 0036_seed_genres
-- Insere gêneros conhecidos (opcional, pode ser executado pelo admin)

INSERT INTO genres (slug, label, color) VALUES
  ('acao', 'Ação', '#ef4444'),
  ('aventura', 'Aventura', '#f97316'),
  ('comedia', 'Comédia', '#eab308'),
  ('drama', 'Drama', '#a855f7'),
  ('fantasia', 'Fantasia', '#8b5cf6'),
  ('ficcao-cientifica', 'Ficção Científica', '#06b6d4'),
  ('romance', 'Romance', '#ec4899'),
  ('terror', 'Terror', '#1f2937'),
  ('misterio', 'Mistério', '#6366f1'),
  ('slice-of-life', 'Slice of Life', '#22c55e'),
  ('esportes', 'Esportes', '#14b8a6'),
  ('artes-marciais', 'Artes Marciais', '#f59e0b'),
  ('cultivo', 'Cultivo', '#84cc16'),
  ('isekai', 'Isekai', '#d946ef'),
  ('sobrenatural', 'Sobrenatural', '#3b82f6'),
  ('historico', 'Histórico', '#a3e635'),
  ('escolar', 'Escolar', '#f472b6'),
  ('psicologico', 'Psicológico', '#60a5fa'),
  ('seinen', 'Seinen', '#fb923c'),
  ('shounen', 'Shounen', '#f87171'),
  ('shoujo', 'Shoujo', '#fbcfe8'),
  ('josei', 'Josei', '#e879f9'),
  ('ecchi', 'Ecchi', '#fda4af'),
  ('harem', 'Harem', '#f472b6'),
  ('mecha', 'Mecha', '#67e8f9'),
  ('militar', 'Militar', '#78716c'),
  ('musica', 'Música', '#a855f7'),
  ('vida-cotidiana', 'Vida Cotidiana', '#4ade80')
ON CONFLICT (slug) DO NOTHING;
