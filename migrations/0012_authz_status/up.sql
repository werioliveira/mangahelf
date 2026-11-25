-- Status de associação e cargo (para revogar acesso sem deletar linhas)
ALTER TABLE group_members
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','revoked','suspended'));

ALTER TABLE roles
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','suspended','deleted'));

CREATE INDEX IF NOT EXISTS idx_group_members_status ON group_members(status);
CREATE INDEX IF NOT EXISTS idx_roles_status ON roles(status);
