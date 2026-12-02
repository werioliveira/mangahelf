-- Migration: 0029_chapter_comments
CREATE TABLE IF NOT EXISTS chapter_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chapter_id UUID NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES chapter_comments(id) ON DELETE CASCADE,
  root_id UUID REFERENCES chapter_comments(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'visible',
  like_count INT NOT NULL DEFAULT 0,
  reply_count INT NOT NULL DEFAULT 0,
  pinned BOOLEAN NOT NULL DEFAULT false,
  edited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_chapter_comments_chapter ON chapter_comments(chapter_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_chapter_comments_parent ON chapter_comments(parent_id);
CREATE INDEX IF NOT EXISTS idx_chapter_comments_user ON chapter_comments(user_id);
