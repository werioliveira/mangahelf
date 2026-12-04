package services

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

type ReadingStats struct {
	ChaptersRead    int                `json:"-"`
	SeriesCompleted int                `json:"-"`
	SeriesStarted   int                `json:"-"`
	MinutesRead     int                `json:"-"`
	FavoriteSeries  *FavoriteSeries    `json:"-"`
}

type FavoriteSeries struct {
	ID             string    `json:"-"`
	Title          string    `json:"-"`
	Slug           string    `json:"-"`
	CoverStorageKey string    `json:"-"`
	CoverURL       string    `json:"-"`
	Rating         int       `json:"-"`        // nota dada pelo usuario (1-5)
	RatingAvg      float64   `json:"-"`        // media da comunidade
	UpdatedAt      time.Time `json:"-"`
}

type ReadingStatsService struct {
	db *sql.DB
}

func NewReadingStatsService(db *sql.DB) *ReadingStatsService {
	return &ReadingStatsService{db: db}
}

var (
	ErrReadingStatsUserNotFound = errors.New("usuario nao encontrado")
)

// GetStats calcula estatisticas de leitura do usuario agregando chapter_reads
// e reading_progress. Recalculado sob demanda (nao em tempo real a cada leitura).
func (s *ReadingStatsService) GetStats(ctx context.Context, userID string) (*ReadingStats, error) {
	if userID == "" {
		return nil, errors.New("user_id obrigatorio")
	}

	var userExists bool
	if err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND status='active')`,
		userID,
	).Scan(&userExists); err != nil {
		return nil, err
	}
	if !userExists {
		return nil, ErrReadingStatsUserNotFound
	}

	stats := &ReadingStats{}

	// Capitulos lidos: contagem de chapter_reads (marcado quando termina o capitulo).
	if err := s.db.QueryRowContext(ctx,
		`SELECT COUNT(*) FROM chapter_reads WHERE user_id=$1`,
		userID,
	).Scan(&stats.ChaptersRead); err != nil {
		return nil, err
	}

	// Series iniciadas: entradas em reading_progress para o usuario.
	if err := s.db.QueryRowContext(ctx,
		`SELECT COUNT(DISTINCT series_id) FROM reading_progress WHERE user_id=$1`,
		userID,
	).Scan(&stats.SeriesStarted); err != nil {
		return nil, err
	}

	// Series concluidas: todas os capitulos publicados da serie foram lidos.
	if err := s.db.QueryRowContext(ctx,
		`SELECT COUNT(*) FROM (
			SELECT s.id
			FROM series s
			LEFT JOIN chapters c ON c.series_id = s.id AND c.state='published'
			LEFT JOIN chapter_reads cr ON cr.chapter_id = c.id AND cr.user_id=$1
			GROUP BY s.id
			HAVING COUNT(c.id) > 0 AND COUNT(c.id) = COUNT(cr.chapter_id)
		) t`,
		userID,
	).Scan(&stats.SeriesCompleted); err != nil {
		return nil, err
	}

	// Tempo lido estimado: media de 15 minutos por capitulo lido.
	stats.MinutesRead = stats.ChaptersRead * 15

	// Serie favorita por rating: maior nota dada pelo usuario.
	var fs FavoriteSeries
	err := s.db.QueryRowContext(ctx,
		`SELECT s.id, s.title, s.slug, COALESCE(s.cover_storage_key,''), sr.rating, s.rating_avg, sr.updated_at
		 FROM series_ratings sr
		 JOIN series s ON s.id = sr.series_id
		 WHERE sr.user_id=$1
		 ORDER BY sr.rating DESC, sr.updated_at DESC
		 LIMIT 1`,
		userID,
	).Scan(&fs.ID, &fs.Title, &fs.Slug, &fs.CoverStorageKey, &fs.Rating, &fs.RatingAvg, &fs.UpdatedAt)
	if err == sql.ErrNoRows {
		fs = FavoriteSeries{}
	} else if err != nil {
		return nil, err
	}
	if fs.ID != "" {
		stats.FavoriteSeries = &fs
	}

	return stats, nil
}
