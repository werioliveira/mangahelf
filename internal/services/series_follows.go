package services

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"
)

var (
	ErrFollowUserNotFound   = errors.New("user not found")
	ErrFollowSeriesNotFound = errors.New("series not found")
)

type SeriesFollow struct {
	UserID                    string    `json:"user_id"`
	SeriesID                  string    `json:"series_id"`
	FollowedAt                time.Time `json:"followed_at"`
	NotifiedUntil             time.Time `json:"notified_until"`
	LastNotifiedChapterNumber float64   `json:"last_notified_chapter_number"`
	SeriesTitle               string    `json:"series_title,omitempty"`
	SeriesSlug                string    `json:"series_slug,omitempty"`
	CoverStorageKey           string    `json:"cover_storage_key,omitempty"`
}

type SeriesFollowsToNotify struct {
	UserID           string  `json:"user_id"`
	SeriesID         string  `json:"series_id"`
	SeriesTitle      string  `json:"series_title"`
	SeriesSlug       string  `json:"series_slug"`
	CoverStorageKey  string  `json:"cover_storage_key"`
	ChapterNumber    float64 `json:"chapter_number"`
	ChapterTitle     string  `json:"chapter_title"`
	ChapterID        string  `json:"chapter_id"`
	ChapterCreatedAt string  `json:"chapter_created_at"`
}

type FollowService struct {
	db *sql.DB
}

func NewFollowService(db *sql.DB) *FollowService {
	return &FollowService{db: db}
}

func (s *FollowService) Follow(ctx context.Context, userID, seriesID string) error {
	if userID == "" || seriesID == "" {
		return errors.New("user_id and series_id are required")
	}
	var userExists bool
	err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND status='active')`,
		userID,
	).Scan(&userExists)
	if err != nil {
		return err
	}
	if !userExists {
		return ErrFollowUserNotFound
	}
	var seriesExists bool
	err = s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM series WHERE id=$1)`,
		seriesID,
	).Scan(&seriesExists)
	if err != nil {
		return err
	}
	if !seriesExists {
		return ErrFollowSeriesNotFound
	}
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO series_follows (user_id, series_id, followed_at, notified_until, last_notified_chapter_number)
		 VALUES ($1, $2, now(), now(), 0)
		 ON CONFLICT (user_id, series_id) DO UPDATE SET followed_at = now()`,
		userID, seriesID,
	)
	return err
}

func (s *FollowService) Unfollow(ctx context.Context, userID, seriesID string) error {
	if userID == "" || seriesID == "" {
		return errors.New("user_id and series_id are required")
	}
	_, err := s.db.ExecContext(ctx,
		`DELETE FROM series_follows WHERE user_id=$1 AND series_id=$2`,
		userID, seriesID,
	)
	return err
}

func (s *FollowService) IsFollowing(ctx context.Context, userID, seriesID string) (bool, error) {
	var following bool
	err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM series_follows WHERE user_id=$1 AND series_id=$2)`,
		userID, seriesID,
	).Scan(&following)
	return following, err
}

func (s *FollowService) ListFollows(ctx context.Context, userID string, cursor string, limit int) ([]SeriesFollow, string, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	cursorTime, cursorSeriesID, hasCursor, err := ParseCursor(cursor)
	if err != nil {
		return nil, "", err
	}
	query := `
		SELECT sf.user_id, sf.series_id, sf.followed_at, sf.notified_until, sf.last_notified_chapter_number,
		       s.title, s.slug, s.cover_storage_key
		FROM series_follows sf
		JOIN series s ON s.id = sf.series_id
		WHERE sf.user_id = $1`
	args := []any{userID}
	argIdx := 2
	if hasCursor {
		query += fmt.Sprintf(" AND (sf.followed_at, sf.series_id) < ($%d, $%d)", argIdx, argIdx+1)
		args = append(args, cursorTime, cursorSeriesID)
		argIdx += 2
	}
	query += fmt.Sprintf(" ORDER BY sf.followed_at DESC, sf.series_id DESC LIMIT $%d", argIdx)
	args = append(args, limit+1)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, "", err
	}
	defer rows.Close()

	var out []SeriesFollow
	for rows.Next() {
		var f SeriesFollow
		var title, slug, coverKey sql.NullString
		if err := rows.Scan(&f.UserID, &f.SeriesID, &f.FollowedAt, &f.NotifiedUntil, &f.LastNotifiedChapterNumber, &title, &slug, &coverKey); err != nil {
			return nil, "", err
		}
		if title.Valid {
			f.SeriesTitle = title.String
		}
		if slug.Valid {
			f.SeriesSlug = slug.String
		}
		if coverKey.Valid {
			f.CoverStorageKey = coverKey.String
		}
		out = append(out, f)
	}
	if err := rows.Err(); err != nil {
		return nil, "", err
	}

	nextCursor := ""
	if len(out) > limit {
		out = out[:limit]
		last := out[len(out)-1]
		nextCursor = EncodeCursor(last.FollowedAt, last.SeriesID)
	}
	return out, nextCursor, nil
}

func (s *FollowService) GetFollowsToNotify(ctx context.Context) ([]SeriesFollowsToNotify, error) {
	out, _, err := s.getFollowsToNotify(ctx, "", "", 0, false)
	return out, err
}

func (s *FollowService) GetFollowsToNotifyForUser(ctx context.Context, userID string) ([]SeriesFollowsToNotify, error) {
	out, _, err := s.getFollowsToNotify(ctx, userID, "", 0, false)
	return out, err
}

// GetFollowsToNotifyForUserPaged devolve as notificações do usuário com
// paginação por cursor (chapter created_at DESC, chapter id DESC).
func (s *FollowService) GetFollowsToNotifyForUserPaged(ctx context.Context, userID, cursor string, limit int) ([]SeriesFollowsToNotify, string, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	return s.getFollowsToNotify(ctx, userID, cursor, limit, true)
}

func (s *FollowService) getFollowsToNotify(ctx context.Context, userID, cursor string, limit int, paged bool) ([]SeriesFollowsToNotify, string, error) {
	query := `
		SELECT sf.user_id, sf.series_id, s.title, s.slug, s.cover_storage_key,
		       c.number, c.title, c.id, c.created_at
		FROM series_follows sf
		JOIN series s ON s.id = sf.series_id
		JOIN chapters c ON c.series_id = s.id
		WHERE c.state = 'published'
		  AND c.public_at > sf.notified_until
		  AND c.public_at IS NOT NULL
		  AND (c.number > sf.last_notified_chapter_number OR sf.last_notified_chapter_number = 0)`
	args := []any{}
	argIdx := 1
	if userID != "" {
		query += fmt.Sprintf(" AND sf.user_id = $%d", argIdx)
		args = append(args, userID)
		argIdx++
	}
	if paged {
		cursorTime, cursorID, hasCursor, err := ParseCursor(cursor)
		if err != nil {
			return nil, "", err
		}
		if hasCursor {
			query += fmt.Sprintf(" AND (c.created_at, c.id) < ($%d, $%d)", argIdx, argIdx+1)
			args = append(args, cursorTime, cursorID)
			argIdx += 2
		}
		query += " ORDER BY c.created_at DESC, c.id DESC"
		query += fmt.Sprintf(" LIMIT $%d", argIdx)
		args = append(args, limit+1)
	} else {
		query += " ORDER BY c.public_at ASC"
	}
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, "", err
	}
	defer rows.Close()

	var out []SeriesFollowsToNotify
	for rows.Next() {
		var n SeriesFollowsToNotify
		var coverKey sql.NullString
		if err := rows.Scan(&n.UserID, &n.SeriesID, &n.SeriesTitle, &n.SeriesSlug, &coverKey, &n.ChapterNumber, &n.ChapterTitle, &n.ChapterID, &n.ChapterCreatedAt); err != nil {
			return nil, "", err
		}
		if coverKey.Valid {
			n.CoverStorageKey = coverKey.String
		}
		out = append(out, n)
	}
	if err := rows.Err(); err != nil {
		return nil, "", err
	}
	nextCursor := ""
	if paged && len(out) > limit {
		out = out[:limit]
		last := out[len(out)-1]
		if t, err := time.Parse(time.RFC3339Nano, last.ChapterCreatedAt); err == nil {
			nextCursor = EncodeCursor(t, last.ChapterID)
		} else if t, err := time.Parse(time.RFC3339, last.ChapterCreatedAt); err == nil {
			nextCursor = EncodeCursor(t, last.ChapterID)
		}
	}
	return out, nextCursor, nil
}

func (s *FollowService) UpdateNotifiedUntil(ctx context.Context, userID, seriesID string, notifiedUntil time.Time, chapterNumber float64) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE series_follows SET notified_until = $1, last_notified_chapter_number = $2 WHERE user_id = $3 AND series_id = $4`,
		notifiedUntil, chapterNumber, userID, seriesID,
	)
	return err
}

// NotifyFollowersOfSeries updates notified_until for all followers of a series
// to the given time, effectively marking all chapters up to that time as "notified".
// This should be called after successfully publishing new chapters.
func (s *FollowService) NotifyFollowersOfSeries(ctx context.Context, seriesID string, notifiedUntil time.Time) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE series_follows SET notified_until = $1 WHERE series_id = $2`,
		notifiedUntil, seriesID,
	)
	return err
}

// GetSeriesIDFromChapter returns the series ID for a given chapter ID.
func (s *FollowService) GetSeriesIDFromChapter(ctx context.Context, chapterID string) (string, error) {
	var seriesID string
	err := s.db.QueryRowContext(ctx, `SELECT series_id FROM chapters WHERE id=$1`, chapterID).Scan(&seriesID)
	if err == sql.ErrNoRows {
		return "", errors.New("chapter not found")
	}
	return seriesID, err
}

// MarkAllNotificationsRead marks all notifications as read for a user
// by updating notified_until to now for all followed series.
func (s *FollowService) MarkAllNotificationsRead(ctx context.Context, userID string) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE series_follows SET notified_until = now() WHERE user_id = $1`, userID,
	)
	return err
}
