package services

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
)

type ReadingProgress struct {
	UserID             string    `json:"-"`
	SeriesID           string    `json:"series_id"`
	LastChapterID      string    `json:"last_chapter_id"`
	LastChapterNumber  float64   `json:"last_chapter_number"`
	LastPage           int       `json:"page"`
	PageCount          int       `json:"page_count"`
	Finished           bool      `json:"finished"`
	UpdatedAt          time.Time `json:"updated_at"`
	ReadChapterIDs     []string  `json:"read_chapter_ids"`
}

type ReadingHistoryChapter struct {
	ID     string  `json:"id"`
	Number float64 `json:"number"`
	Title  string  `json:"title"`
}

type ReadingHistoryItem struct {
	SeriesID        string                 `json:"series_id"`
	SeriesTitle     string                 `json:"series_title"`
	SeriesSlug      string                 `json:"series_slug"`
	CoverStorageKey string                 `json:"cover_storage_key"`
	LastChapter     ReadingHistoryChapter  `json:"last_chapter"`
	Page            int                    `json:"page"`
	PageCount       int                    `json:"page_count"`
	Progress        float64                `json:"progress"`
	Finished        bool                   `json:"finished"`
	UpdatedAt       time.Time              `json:"updated_at"`
	NextChapter     *ReadingHistoryChapter `json:"next_chapter"`
}

type ReadingHistoryService struct {
	db *sql.DB
}

func NewReadingHistoryService(db *sql.DB) *ReadingHistoryService {
	return &ReadingHistoryService{db: db}
}

var ErrReadingChapterNotFound = errors.New("capitulo nao encontrado")
var ErrReadingSeriesNotFound = errors.New("serie nao encontrada")

func (s *ReadingHistoryService) historyEnabled(ctx context.Context, userID string) bool {
	var enabled bool
	err := s.db.QueryRowContext(ctx,
		`SELECT COALESCE(history_enabled, true) FROM users WHERE id=$1`,
		userID,
	).Scan(&enabled)
	if err != nil {
		return true
	}
	return enabled
}

func (s *ReadingHistoryService) SetHistoryEnabled(ctx context.Context, userID string, enabled bool) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE users SET history_enabled=$2 WHERE id=$1`,
		userID, enabled,
	)
	return err
}

func (s *ReadingHistoryService) GetHistoryEnabled(ctx context.Context, userID string) (bool, error) {
	var enabled bool
	err := s.db.QueryRowContext(ctx,
		`SELECT COALESCE(history_enabled, true) FROM users WHERE id=$1`,
		userID,
	).Scan(&enabled)
	if err != nil {
		return true, err
	}
	return enabled, nil
}

func (s *ReadingHistoryService) RecordProgress(ctx context.Context, userID, seriesID, chapterID string, page, pageCount int, clientTs int64) error {
	if userID == "" || seriesID == "" || chapterID == "" {
		return errors.New("user_id, series_id e chapter_id sao obrigatorios")
	}
	if page < 1 {
		page = 1
	}
	if pageCount < 0 {
		pageCount = 0
	}
	if pageCount > 0 && page > pageCount {
		page = pageCount
	}

	var exists bool
	if err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND status='active')`,
		userID,
	).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return errors.New("usuario nao encontrado")
	}

	// validate chapter belongs to series and published
	var chSeriesID, state string
	err := s.db.QueryRowContext(ctx,
		`SELECT series_id, state FROM chapters WHERE id=$1`,
		chapterID,
	).Scan(&chSeriesID, &state)
	if err == sql.ErrNoRows {
		return ErrReadingChapterNotFound
	}
	if err != nil {
		return err
	}
	if chSeriesID != seriesID {
		return errors.New("capitulo nao pertence a serie")
	}
	if state != "published" {
		return errors.New("capitulo nao publicado")
	}

	var seriesExists bool
	if err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM series WHERE id=$1)`,
		seriesID,
	).Scan(&seriesExists); err != nil {
		return err
	}
if !seriesExists {
		return ErrReadingSeriesNotFound
	}

	if !s.historyEnabled(ctx, userID) {
		return errors.New("historico de leitura desativado")
	}

	// ignore older writes
	if clientTs > 0 {
		var updated sql.NullTime
		_ = s.db.QueryRowContext(ctx,
			`SELECT updated_at FROM reading_progress WHERE user_id=$1 AND series_id=$2`,
			userID, seriesID,
		).Scan(&updated)
		if updated.Valid && clientTs < updated.Time.UnixMilli() {
			return nil
		}
	}

	finished := pageCount > 0 && page == pageCount

	_, err = s.db.ExecContext(ctx,
		`INSERT INTO reading_progress (user_id, series_id, last_chapter_id, last_chapter_number, last_page, page_count, finished_chapter, updated_at)
		 VALUES ($1, $2, $3, (SELECT number FROM chapters WHERE id=$3), $4, $5, $6, now())
		 ON CONFLICT (user_id, series_id) DO UPDATE SET
		   last_chapter_id = EXCLUDED.last_chapter_id,
		   last_chapter_number = EXCLUDED.last_chapter_number,
		   last_page = EXCLUDED.last_page,
		   page_count = EXCLUDED.page_count,
		   finished_chapter = EXCLUDED.finished_chapter,
		   updated_at = now()`,
		userID, seriesID, chapterID, page, pageCount, finished,
	)
	if err != nil {
		return err
	}

	if finished {
		_, _ = s.db.ExecContext(ctx,
			`INSERT INTO chapter_reads (user_id, chapter_id, read_at) VALUES ($1, $2, now())
			 ON CONFLICT (user_id, chapter_id) DO NOTHING`,
			userID, chapterID,
		)
	}

	return nil
}

func (s *ReadingHistoryService) GetProgress(ctx context.Context, userID, seriesID string) (*ReadingProgress, []string, error) {
	if userID == "" || seriesID == "" {
		return nil, nil, errors.New("user_id e series_id obrigatorios")
	}
	if !s.historyEnabled(ctx, userID) {
		return nil, nil, nil
	}

	var p ReadingProgress
	var lastChapterID sql.NullString
	var lastChapterNumber sql.NullFloat64
	var updated time.Time
	err := s.db.QueryRowContext(ctx,
		`SELECT last_chapter_id, last_chapter_number, last_page, page_count, finished_chapter, updated_at
		 FROM reading_progress WHERE user_id=$1 AND series_id=$2`,
		userID, seriesID,
	).Scan(&lastChapterID, &lastChapterNumber, &p.LastPage, &p.PageCount, &p.Finished, &updated)
	if err == sql.ErrNoRows {
		return nil, nil, nil
	}
	if err != nil {
		return nil, nil, err
	}
	p.SeriesID = seriesID
	if lastChapterID.Valid {
		p.LastChapterID = lastChapterID.String
	}
	if lastChapterNumber.Valid {
		p.LastChapterNumber = lastChapterNumber.Float64
	}
	p.UpdatedAt = updated

	// read chapter ids for series
	rows, err := s.db.QueryContext(ctx,
		`SELECT cr.chapter_id FROM chapter_reads cr
		 JOIN chapters c ON c.id = cr.chapter_id
		 WHERE cr.user_id=$1 AND c.series_id=$2`,
		userID, seriesID,
	)
	if err != nil {
		return &p, nil, err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err == nil {
			ids = append(ids, id)
		}
	}
	p.ReadChapterIDs = ids
	return &p, ids, nil
}

func (s *ReadingHistoryService) ListHistory(ctx context.Context, userID, cursor string, limit int) ([]ReadingHistoryItem, string, error) {
	if userID == "" {
		return nil, "", errors.New("user_id obrigatorio")
	}
	if limit <= 0 || limit > 50 {
		limit = 20
	}
	if !s.historyEnabled(ctx, userID) {
		return []ReadingHistoryItem{}, "", nil
	}

	cursorTime, cursorSeries, hasCursor, err := ParseCursor(cursor)
	if err != nil {
		return nil, "", err
	}

	query := `
		SELECT rp.series_id, s.title, s.slug, COALESCE(s.cover_storage_key,''),
		       COALESCE(lc.id::text,''), COALESCE(lc.number, rp.last_chapter_number), COALESCE(lc.title,''),
		       rp.last_page, rp.page_count, rp.finished_chapter, rp.updated_at,
		       nc.id, nc.number, nc.title
		FROM reading_progress rp
		JOIN series s ON s.id = rp.series_id
LEFT JOIN LATERAL (
	  SELECT c.id, c.number, c.title
	  FROM chapters c
	  WHERE c.series_id = rp.series_id AND c.state='published'
	  ORDER BY CASE WHEN c.id = rp.last_chapter_id THEN 0 ELSE 1 END,
	           c.number DESC
	  LIMIT 1
	) lc ON true
		LEFT JOIN LATERAL (
		  SELECT c.id, c.number, c.title
		  FROM chapters c
		  WHERE c.series_id = rp.series_id AND c.state='published'
		    AND c.number > COALESCE(lc.number, rp.last_chapter_number)
		  ORDER BY c.number ASC
		  LIMIT 1
		) nc ON true
		WHERE rp.user_id = $1`

	args := []any{userID}
	n := 2
	if hasCursor {
		query += ` AND (rp.updated_at, rp.series_id) < ($` + itoa(n) + `, $` + itoa(n+1) + `)`
		args = append(args, cursorTime, cursorSeries)
		n += 2
	}
	query += ` ORDER BY rp.updated_at DESC, rp.series_id DESC LIMIT $` + itoa(n)
	args = append(args, limit+1)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, "", err
	}
	defer rows.Close()

	var out []ReadingHistoryItem
	for rows.Next() {
		var it ReadingHistoryItem
		var lastChID, lastChTitle string
		var lastChNum sql.NullFloat64
		var ncID sql.NullString
		var ncNum sql.NullFloat64
		var ncTitle sql.NullString
		var updated time.Time
		if err := rows.Scan(
			&it.SeriesID, &it.SeriesTitle, &it.SeriesSlug, &it.CoverStorageKey,
			&lastChID, &lastChNum, &lastChTitle,
			&it.Page, &it.PageCount, &it.Finished, &updated,
			&ncID, &ncNum, &ncTitle,
		); err != nil {
			return nil, "", err
		}
		it.UpdatedAt = updated
		it.LastChapter.ID = lastChID
		if lastChNum.Valid {
			it.LastChapter.Number = lastChNum.Float64
		}
		it.LastChapter.Title = lastChTitle
if it.PageCount > 0 {
			it.Progress = float64(it.Page) / float64(it.PageCount) * 100
			if it.Progress > 100 {
				it.Progress = 100
			}
		}
		if ncID.Valid && ncID.String != "" {
			ch := &ReadingHistoryChapter{ID: ncID.String, Title: ""}
			if ncNum.Valid {
				ch.Number = ncNum.Float64
			}
			if ncTitle.Valid {
				ch.Title = ncTitle.String
			}
			it.NextChapter = ch
		}
		out = append(out, it)
	}
	if err := rows.Err(); err != nil {
		return nil, "", err
	}

nextCursor := ""
	if len(out) > limit {
		out = out[:limit]
		last := out[len(out)-1]
		nextCursor = EncodeCursor(last.UpdatedAt, last.SeriesID)
	}
	if out == nil {
		out = []ReadingHistoryItem{}
	}
	return out, nextCursor, nil
}

func (s *ReadingHistoryService) DeleteSeries(ctx context.Context, userID, seriesID string) error {
	if userID == "" || seriesID == "" {
		return errors.New("user_id e series_id obrigatorios")
	}
	_, err := s.db.ExecContext(ctx,
		`DELETE FROM reading_progress WHERE user_id=$1 AND series_id=$2`,
		userID, seriesID,
	)
	if err != nil {
		return err
	}
	// remove chapter_reads for chapters of this series
	_, _ = s.db.ExecContext(ctx,
		`DELETE FROM chapter_reads cr USING chapters c
		 WHERE cr.chapter_id = c.id AND cr.user_id=$1 AND c.series_id=$2`,
		userID, seriesID,
	)
	return nil
}

func (s *ReadingHistoryService) DeleteAll(ctx context.Context, userID string) error {
	if userID == "" {
		return errors.New("user_id obrigatorio")
	}
	_, err := s.db.ExecContext(ctx,
		`DELETE FROM reading_progress WHERE user_id=$1`,
		userID,
	)
	if err != nil {
		return err
	}
	_, _ = s.db.ExecContext(ctx,
		`DELETE FROM chapter_reads WHERE user_id=$1`,
		userID,
	)
	return nil
}

func itoa(n int) string {
	return strconv.Itoa(n)
}

var _ = fmt.Sprintf
var _ = strings.TrimSpace

