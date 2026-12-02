package services

import (
	"context"
	"database/sql"
	"errors"
)

type FavoriteService struct {
	db *sql.DB
}

func NewFavoriteService(db *sql.DB) *FavoriteService {
	return &FavoriteService{db: db}
}

// Add insere um favorito (usuario, serie). E idempotente: se ja existir, nao falha.
func (s *FavoriteService) Add(ctx context.Context, userID, seriesID string) error {
	if userID == "" || seriesID == "" {
		return errors.New("user_id e series_id sao obrigatorios")
	}
	var exists bool
	err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND status='active')`,
		userID,
	).Scan(&exists)
	if err != nil {
		return err
	}
	if !exists {
		return errors.New("usuario nao encontrado")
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
		return errors.New("serie nao encontrada")
	}
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO user_favorites (user_id, series_id) VALUES ($1, $2)
		 ON CONFLICT (user_id, series_id) DO NOTHING`,
		userID, seriesID,
	)
	return err
}

// Remove desfaz o favorito de uma serie para o usuario.
func (s *FavoriteService) Remove(ctx context.Context, userID, seriesID string) error {
	if userID == "" || seriesID == "" {
		return errors.New("user_id e series_id sao obrigatorios")
	}
	_, err := s.db.ExecContext(ctx,
		`DELETE FROM user_favorites WHERE user_id=$1 AND series_id=$2`,
		userID, seriesID,
	)
	return err
}

// IsFavorite reporta se a serie esta favoritada pelo usuario.
func (s *FavoriteService) IsFavorite(ctx context.Context, userID, seriesID string) (bool, error) {
	var favorite bool
	err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM user_favorites WHERE user_id=$1 AND series_id=$2)`,
		userID, seriesID,
	).Scan(&favorite)
	return favorite, err
}

// ListSeriesIDs devolge os ids das series favoritas do usuario, ordenados por criacao.
func (s *FavoriteService) ListSeriesIDs(ctx context.Context, userID string) ([]string, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT series_id FROM user_favorites WHERE user_id=$1 ORDER BY created_at DESC`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}
