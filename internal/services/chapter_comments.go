package services

import (
	"context"
	"database/sql"
	"encoding/base64"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
)

type ChapterComment struct {
	ID         string     `json:"id"`
	ChapterID  string     `json:"chapter_id"`
	UserID     string     `json:"user_id"`
	Username   string     `json:"username"`
	ParentID   *string    `json:"parent_id"`
	RootID     *string    `json:"root_id"`
	Body       string     `json:"body"`
	Status     string     `json:"status"`
	LikeCount  int        `json:"like_count"`
	ReplyCount int        `json:"reply_count"`
	Pinned     bool       `json:"pinned"`
	EditedAt   *time.Time `json:"edited_at"`
	CreatedAt  time.Time  `json:"created_at"`
}

var ErrCommentNotFound = errors.New("comentario nao encontrado")
var ErrCommentForbidden = errors.New("sem permissao")

type ChapterCommentService struct {
	db *sql.DB
}

func NewChapterCommentService(db *sql.DB) *ChapterCommentService {
	return &ChapterCommentService{db: db}
}

func (s *ChapterCommentService) Create(ctx context.Context, chapterID, userID, body string, parentID *string) (*ChapterComment, error) {
	id := uuid.New().String()
	var rootID *string
	if parentID != nil {
		rootID = parentID
		_ = s.db.QueryRowContext(ctx, `SELECT COALESCE(root_id,id) FROM chapter_comments WHERE id=$1`, *parentID).Scan(&rootID)
	}
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO chapter_comments (id, chapter_id, user_id, parent_id, root_id, body) VALUES ($1,$2,$3,$4,$5,$6)`,
		id, chapterID, userID, parentID, rootID, body)
	if err != nil {
		return nil, err
	}
	return s.Get(ctx, id)
}

func (s *ChapterCommentService) Get(ctx context.Context, id string) (*ChapterComment, error) {
	var c ChapterComment
	var username sql.NullString
	err := s.db.QueryRowContext(ctx, `
		SELECT cc.id, cc.chapter_id, cc.user_id, COALESCE(u.username,''), cc.parent_id, cc.root_id, cc.body, cc.status, cc.like_count, cc.reply_count, cc.pinned, cc.edited_at, cc.created_at
		FROM chapter_comments cc LEFT JOIN users u ON u.id=cc.user_id
		WHERE cc.id=$1 AND cc.deleted_at IS NULL`, id).Scan(&c.ID, &c.ChapterID, &c.UserID, &username, &c.ParentID, &c.RootID, &c.Body, &c.Status, &c.LikeCount, &c.ReplyCount, &c.Pinned, &c.EditedAt, &c.CreatedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrCommentNotFound
		}
		return nil, err
	}
	c.Username = username.String
	return &c, nil
}

func (s *ChapterCommentService) List(ctx context.Context, chapterID, cursor string, limit int, sort string) ([]ChapterComment, string, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	order := "cc.created_at DESC, cc.id DESC"
	if sort == "top" {
		order = "cc.like_count DESC, cc.created_at DESC, cc.id DESC"
	}

	var cursorTime time.Time
	var cursorID string
	hasCursor := false
	if cursor != "" {
		raw, err := base64.StdEncoding.DecodeString(cursor)
		if err != nil {
			return nil, "", errors.New("cursor invalido")
		}
		parts := strings.SplitN(string(raw), "|", 2)
		if len(parts) != 2 {
			return nil, "", errors.New("cursor invalido")
		}
		t, err := time.Parse(time.RFC3339Nano, parts[0])
		if err != nil {
			return nil, "", errors.New("cursor invalido")
		}
		cursorTime = t
		cursorID = parts[1]
		hasCursor = true
	}

	var rows *sql.Rows
	var err error
	if hasCursor {
		rows, err = s.db.QueryContext(ctx, `
			SELECT cc.id, cc.chapter_id, cc.user_id, COALESCE(u.username,''), cc.parent_id, cc.root_id, cc.body, cc.status, cc.like_count, cc.reply_count, cc.pinned, cc.edited_at, cc.created_at
			FROM chapter_comments cc LEFT JOIN users u ON u.id=cc.user_id
			WHERE cc.chapter_id=$1 AND cc.deleted_at IS NULL AND cc.parent_id IS NULL
			AND (cc.created_at, cc.id) < ($2, $3)
			ORDER BY `+order+`
			LIMIT $4`, chapterID, cursorTime, cursorID, limit+1)
	} else {
		rows, err = s.db.QueryContext(ctx, `
			SELECT cc.id, cc.chapter_id, cc.user_id, COALESCE(u.username,''), cc.parent_id, cc.root_id, cc.body, cc.status, cc.like_count, cc.reply_count, cc.pinned, cc.edited_at, cc.created_at
			FROM chapter_comments cc LEFT JOIN users u ON u.id=cc.user_id
			WHERE cc.chapter_id=$1 AND cc.deleted_at IS NULL AND cc.parent_id IS NULL
			ORDER BY `+order+`
			LIMIT $2`, chapterID, limit+1)
	}
	if err != nil {
		return nil, "", err
	}
	defer rows.Close()
	var out []ChapterComment
	for rows.Next() {
		var c ChapterComment
		var username sql.NullString
		if err := rows.Scan(&c.ID, &c.ChapterID, &c.UserID, &username, &c.ParentID, &c.RootID, &c.Body, &c.Status, &c.LikeCount, &c.ReplyCount, &c.Pinned, &c.EditedAt, &c.CreatedAt); err != nil {
			return nil, "", err
		}
		c.Username = username.String
		out = append(out, c)
	}
	next := ""
	if len(out) > limit {
		out = out[:limit]
		last := out[len(out)-1]
		raw := last.CreatedAt.Format(time.RFC3339Nano) + "|" + last.ID
		next = base64.StdEncoding.EncodeToString([]byte(raw))
	}
	if out == nil {
		out = []ChapterComment{}
	}
	return out, next, nil
}

func (s *ChapterCommentService) Edit(ctx context.Context, id, userID, body string, isAdmin bool) error {
	var owner string
	err := s.db.QueryRowContext(ctx, `SELECT user_id FROM chapter_comments WHERE id=$1 AND deleted_at IS NULL`, id).Scan(&owner)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return ErrCommentNotFound
		}
		return err
	}
	if !isAdmin && owner != userID {
		return ErrCommentForbidden
	}
	_, err = s.db.ExecContext(ctx, `UPDATE chapter_comments SET body=$2, edited_at=now(), updated_at=now() WHERE id=$1`, id, body)
	return err
}

func (s *ChapterCommentService) Delete(ctx context.Context, id, userID string, isAdmin bool) error {
	var owner string
	err := s.db.QueryRowContext(ctx, `SELECT user_id FROM chapter_comments WHERE id=$1 AND deleted_at IS NULL`, id).Scan(&owner)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return ErrCommentNotFound
		}
		return err
	}
	if !isAdmin && owner != userID {
		return ErrCommentForbidden
	}
	_, err = s.db.ExecContext(ctx, `UPDATE chapter_comments SET deleted_at=now(), body='[removido]', updated_at=now() WHERE id=$1`, id)
	return err
}

func (s *ChapterCommentService) ToggleLike(ctx context.Context, commentID, userID string) (int, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	// Atomic toggle: delete if exists, else insert, then count.
	// Uses CTE to atomically toggle and return new count.
	var count int
	err = tx.QueryRowContext(ctx, `
		WITH deleted AS (
			DELETE FROM comment_reactions WHERE comment_id = $1 AND user_id = $2 RETURNING 1
		), inserted AS (
			INSERT INTO comment_reactions (comment_id, user_id)
			SELECT $1, $2 WHERE NOT EXISTS (SELECT 1 FROM deleted)
			RETURNING 1
		)
		SELECT COUNT(*) FROM comment_reactions WHERE comment_id = $1
	`, commentID, userID).Scan(&count)
	if err != nil {
		return 0, err
	}
	_, err = tx.ExecContext(ctx, `UPDATE chapter_comments SET like_count=$2 WHERE id=$1`, commentID, count)
	if err != nil {
		return 0, err
	}
	return count, tx.Commit()
}