package services

import (
	"context"
	"database/sql"
	"errors"
	"time"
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

// ListSeriesIDsPaged devolve os ids favoritos com paginação por cursor
// (created_at DESC, series_id DESC).
func (s *FavoriteService) ListSeriesIDsPaged(ctx context.Context, userID, cursor string, limit int) ([]string, string, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	cursorTime, cursorID, hasCursor, err := ParseCursor(cursor)
	if err != nil {
		return nil, "", err
	}
	query := `SELECT series_id, created_at FROM user_favorites WHERE user_id=$1`
	args := []any{userID}
	if hasCursor {
		query += ` AND (created_at, series_id) < ($2, $3)`
		args = append(args, cursorTime, cursorID)
	}
	query += ` ORDER BY created_at DESC, series_id DESC LIMIT $` + itoa(len(args)+1)
	args = append(args, limit+1)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, "", err
	}
	defer rows.Close()

	type favRow struct {
		id        string
		createdAt time.Time
	}
	var page []favRow
	for rows.Next() {
		var r favRow
		if err := rows.Scan(&r.id, &r.createdAt); err != nil {
			return nil, "", err
		}
		page = append(page, r)
	}
	if err := rows.Err(); err != nil {
		return nil, "", err
	}
	nextCursor := ""
	if len(page) > limit {
		page = page[:limit]
		nextCursor = EncodeCursor(page[len(page)-1].createdAt, page[len(page)-1].id)
	}
	out := make([]string, 0, len(page))
	for _, r := range page {
		out = append(out, r.id)
	}
	return out, nextCursor, nil
}
