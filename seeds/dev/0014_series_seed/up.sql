-- Seed de séries e capítulos de desenvolvimento (idempotente).
-- Útil para preencher o home/catálogo em ambiente local.

INSERT INTO series (title, slug, synopsis, type, status, access, publication_status, cover_storage_key, group_id, created_by)
SELECT 'Solo Leveling', 'solo-leveling', 'O caçador mais fraco se torna o mais forte.', 'manhwa', 'ongoing', 'public', 'published', 'covers/solo-leveling.jpg', (SELECT id FROM groups LIMIT 1),
       (SELECT id FROM users WHERE email='admin@mangashelf.local')
WHERE NOT EXISTS (SELECT 1 FROM series WHERE slug='solo-leveling');

INSERT INTO series (title, slug, synopsis, type, status, access, publication_status, cover_storage_key, group_id, created_by)
SELECT 'Tower of God', 'tower-of-god', 'Suba a torre e conquiste tudo.', 'manhwa', 'ongoing', 'public', 'published', 'covers/tower-of-god.jpg', (SELECT id FROM groups LIMIT 1),
       (SELECT id FROM users WHERE email='admin@mangashelf.local')
WHERE NOT EXISTS (SELECT 1 FROM series WHERE slug='tower-of-god');

INSERT INTO series (title, slug, synopsis, type, status, access, publication_status, cover_storage_key, group_id, created_by)
SELECT 'The Beginning After The End', 'the-beginning-after-the-end', 'Uma segunda vida em um mundo de magia.', 'manhwa', 'ongoing', 'public', 'published', 'covers/beginning-after-the-end.jpg', (SELECT id FROM groups LIMIT 1),
       (SELECT id FROM users WHERE email='admin@mangashelf.local')
WHERE NOT EXISTS (SELECT 1 FROM series WHERE slug='the-beginning-after-the-end');

INSERT INTO series (title, slug, synopsis, type, status, access, publication_status, cover_storage_key, group_id, created_by)
SELECT 'Omniscient Reader', 'omniscient-reader', 'O único leitor vive o último capítulo.', 'manhwa', 'ongoing', 'public', 'published', 'covers/omniscient-reader.jpg', (SELECT id FROM groups LIMIT 1),
       (SELECT id FROM users WHERE email='admin@mangashelf.local')
WHERE NOT EXISTS (SELECT 1 FROM series WHERE slug='omniscient-reader');

INSERT INTO series (title, slug, synopsis, type, status, access, publication_status, cover_storage_key, group_id, created_by)
SELECT 'VIP Only Series', 'vip-only-series', 'Conteúdo exclusivo para assinantes VIP.', 'manga', 'ongoing', 'vip_only', 'published', 'covers/vip-only.jpg', (SELECT id FROM groups LIMIT 1),
       (SELECT id FROM users WHERE email='admin@mangashelf.local')
WHERE NOT EXISTS (SELECT 1 FROM series WHERE slug='vip-only-series');

-- Capítulos de Solo Leveling
INSERT INTO chapters (series_id, number, title, state, access, storage_key)
SELECT s.id, 1, 'Capítulo 1', 'published', 'public', 'chapters/solo-leveling/c01.jpg'
FROM series s WHERE s.slug='solo-leveling'
AND NOT EXISTS (SELECT 1 FROM chapters c WHERE c.series_id=s.id AND c.number=1);

INSERT INTO chapters (series_id, number, title, state, access, storage_key)
SELECT s.id, 2, 'Capítulo 2', 'published', 'public', 'chapters/solo-leveling/c02.jpg'
FROM series s WHERE s.slug='solo-leveling'
AND NOT EXISTS (SELECT 1 FROM chapters c WHERE c.series_id=s.id AND c.number=2);

INSERT INTO chapters (series_id, number, title, state, access, storage_key)
SELECT s.id, 3, 'Capítulo 3', 'draft', 'public', 'chapters/solo-leveling/c03.jpg'
FROM series s WHERE s.slug='solo-leveling'
AND NOT EXISTS (SELECT 1 FROM chapters c WHERE c.series_id=s.id AND c.number=3);

-- Capítulos de Tower of God
INSERT INTO chapters (series_id, number, title, state, access, storage_key)
SELECT s.id, 1, 'Capítulo 1', 'published', 'public', 'chapters/tower-of-god/c01.jpg'
FROM series s WHERE s.slug='tower-of-god'
AND NOT EXISTS (SELECT 1 FROM chapters c WHERE c.series_id=s.id AND c.number=1);

-- Capítulos VIP (apenas para assinantes)
INSERT INTO chapters (series_id, number, title, state, access, storage_key)
SELECT s.id, 1, 'Capítulo 1 VIP', 'published', 'vip_only', 'chapters/vip-only/c01.jpg'
FROM series s WHERE s.slug='vip-only-series'
AND NOT EXISTS (SELECT 1 FROM chapters c WHERE c.series_id=s.id AND c.number=1);
