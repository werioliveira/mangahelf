
-- Fase A: tornar series.group_id NOT NULL e adicionar FK em group_members
-- 1. First, set group_id to the 'default' group for series that don't have one
UPDATE series 
SET group_id = (SELECT id FROM groups WHERE slug = 'padrao' LIMIT 1)
WHERE group_id IS NULL;

-- 2. Make group_id NOT NULL (Postgres allows this after all rows have a value)
ALTER TABLE series ALTER COLUMN group_id SET NOT NULL;

-- 3. Add FK constraint (the group_id column already references groups(id) from migration 0001, just enforce it)
ALTER TABLE series ADD CONSTRAINT fk_series_group FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE RESTRICT;

