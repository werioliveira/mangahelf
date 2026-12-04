package services

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/mangashelf/mangashelf/internal/ports"
)

type RankedSeries struct {
	Series
	Views int `json:"views"`
	Rank  int `json:"rank"`
}

type RankingService struct {
	db    *sql.DB
	cache ports.Cache
}

func NewRankingService(db *sql.DB, cache ports.Cache) *RankingService {
	return &RankingService{db: db, cache: cache}
}

var validPeriods = map[string]time.Duration{
	"daily":   24 * time.Hour,
	"weekly":  7 * 24 * time.Hour,
	"monthly": 30 * 24 * time.Hour,
}

func periodDuration(period string) (time.Duration, error) {
	d, ok := validPeriods[period]
	if !ok {
		return 0, errors.New("periodo invalido: use daily, weekly ou monthly")
	}
	return d, nil
}

// RecordView registra uma view (leitura) de uma serie.
// Deduplica views do mesmo usuario/IP dentro de uma janela de 30 minutos.
func (s *RankingService) RecordView(ctx context.Context, seriesID string, userID string, ip string, userAgent string) error {
	if seriesID == "" {
		return errors.New("series_id e obrigatorio")
	}
	var userIDArg any = nil
	if userID != "" {
		userIDArg = userID
	}
	// Only insert if no recent view from same user/IP in last 30 minutes.
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO series_views (series_id, user_id, ip, user_agent)
		 SELECT $1, $2, $3, $4
		 WHERE NOT EXISTS (
		   SELECT 1 FROM series_views
		   WHERE series_id = $1
		     AND (user_id = $2 OR (ip = $3 AND user_agent = $4))
		     AND viewed_at > now() - interval '30 minutes'
		 )`,
		seriesID, userIDArg, ip, userAgent,
	)
	return err
}

// Ranking retorna as series mais lidas no período, ordenadas por views.
func (s *RankingService) Ranking(ctx context.Context, period string, limit int, includeAdult bool) ([]RankedSeries, error) {
	d, err := periodDuration(period)
	if err != nil {
		return nil, err
	}
	if limit <= 0 {
		limit = 50
	}
	if limit > 100 {
		limit = 100
	}

	since := time.Now().UTC().Add(-d)

	adultFilter := ""
	if !includeAdult {
		adultFilter = " AND NOT EXISTS (SELECT 1 FROM series_tags st JOIN content_tags ct ON ct.id = st.tag_id WHERE st.series_id = s.id AND ct.category = 'content_warning' AND ct.slug IN ('18', '+18'))"
	}

	query := `SELECT s.id, s.title, s.slug, s.synopsis, s.type, s.status, s.demography, s.original_language, s.release_year, s.access, s.publication_status, s.published_at, s.public_at, s.cover_storage_key, s.group_id, s.created_at, s.updated_at, COALESCE(s.rating_avg, 0), COALESCE(s.rating_count, 0), COALESCE((SELECT COUNT(*) FROM chapters c WHERE c.series_id = s.id AND c.state = 'published'), 0), COUNT(v.id) AS views FROM series s LEFT JOIN series_views v ON v.series_id = s.id AND v.viewed_at >= $1 WHERE s.publication_status = 'published'` + adultFilter + ` GROUP BY s.id, s.title, s.slug, s.synopsis, s.type, s.status, s.demography, s.original_language, s.release_year, s.access, s.publication_status, s.published_at, s.public_at, s.cover_storage_key, s.group_id, s.created_at, s.updated_at, s.rating_avg, s.rating_count ORDER BY views DESC, s.title ASC LIMIT $2`

	rows, err := s.db.QueryContext(ctx, query, since, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []RankedSeries
	rank := 0
	for rows.Next() {
		var rs RankedSeries
		var gid, coverKey sql.NullString
		var pubAt, publishedAt sql.NullTime
		var releaseYear sql.NullInt32
		var chapterCount int
		if err := rows.Scan(&rs.ID, &rs.Title, &rs.Slug, &rs.Synopsis, &rs.Type, &rs.Status, &rs.Demography, &rs.OriginalLanguage, &releaseYear, &rs.Access, &rs.PublicationStatus, &publishedAt, &pubAt, &coverKey, &gid, &rs.CreatedAt, &rs.UpdatedAt, &rs.RatingAvg, &rs.RatingCount, &chapterCount, &rs.Views); err != nil {
			return nil, err
		}
		rs.ChapterCount = chapterCount
		if releaseYear.Valid {
			v := int(releaseYear.Int32)
			rs.ReleaseYear = &v
		}
		if pubAt.Valid {
			rs.PublicAt = pubAt.Time.Format("2006-01-02T15:04:05Z07:00")
		}
		if publishedAt.Valid {
			rs.PublishedAt = publishedAt.Time.Format("2006-01-02T15:04:05Z07:00")
		}
		if coverKey.Valid {
			rs.CoverStorageKey = coverKey.String
		}
		if gid.Valid {
			rs.GroupID = gid.String
		}
		rank++
		rs.Rank = rank
		out = append(out, rs)
	}
	return out, rows.Err()
}

var _ = ports.User{}
