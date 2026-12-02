package services

import (
	"context"
	"database/sql"
	"errors"
)

type RatingService struct {
	db *sql.DB
}

func NewRatingService(db *sql.DB) *RatingService {
	return &RatingService{db: db}
}

// Rate registra (ou atualiza, upsert) a avaliacao do usuario para a serie.
// Revalida usuario e serie antes de gravar e atualiza o cache de agregacao em series.
func (s *RatingService) Rate(ctx context.Context, userID, seriesID string, rating int) error {
	if userID == "" || seriesID == "" {
		return errors.New("user_id e series_id sao obrigatorios")
	}
	if rating < 1 || rating > 5 {
		return errors.New("rating deve estar entre 1 e 5")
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
	if err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM series WHERE id=$1)`,
		seriesID,
	).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return errors.New("serie nao encontrada")
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if _, err := tx.ExecContext(ctx,
		`INSERT INTO series_ratings (series_id, user_id, rating, created_at, updated_at)
		 VALUES ($1, $2, $3, now(), now())
		 ON CONFLICT (series_id, user_id) DO UPDATE SET rating=$3, updated_at=now()`,
		seriesID, userID, rating,
	); err != nil {
		return err
	}

	// Atomically recompute and update aggregates using RETURNING to avoid race conditions.
	if err := tx.QueryRowContext(ctx,
		`UPDATE series s
		 SET rating_count = COALESCE(r.cnt, 0),
		     rating_avg   = COALESCE(round(r.avg::numeric, 2)::numeric(3,2), 0)
		 FROM (SELECT count(*) AS cnt, avg(rating)::numeric AS avg
		       FROM series_ratings WHERE series_id=$1) r
		 WHERE s.id=$1
		 RETURNING s.rating_avg, s.rating_count`,
		seriesID,
	).Scan(); err != nil {
		return err
	}

	return tx.Commit()
}

// GetRating devolve a avaliacao do usuario para a serie, ou nil se nao houver.
func (s *RatingService) GetRating(ctx context.Context, userID, seriesID string) (*int, error) {
	var rating int
	err := s.db.QueryRowContext(ctx,
		`SELECT rating FROM series_ratings WHERE user_id=$1 AND series_id=$2`,
		userID, seriesID,
	).Scan(&rating)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &rating, nil
}

// GetAggregate devolve media e contagem de avaliacoes da serie.
// Lê das colunas denormalizadas em series (atualizadas por Rate via RETURNING).
func (s *RatingService) GetAggregate(ctx context.Context, seriesID string) (float64, int, error) {
	var exists bool
	if err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM series WHERE id=$1)`,
		seriesID,
	).Scan(&exists); err != nil {
		return 0, 0, err
	}
	if !exists {
		return 0, 0, errors.New("serie nao encontrada")
	}
	var avg float64
	var count int
	err := s.db.QueryRowContext(ctx,
		`SELECT COALESCE(rating_avg, 0), COALESCE(rating_count, 0)
		 FROM series WHERE id=$1`,
		seriesID,
	).Scan(&avg, &count)
	return avg, count, err
}
