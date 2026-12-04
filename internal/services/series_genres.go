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

// Genre representa um genero.
type Genre struct {
	ID        string `json:"id"`
	Slug      string `json:"slug"`
	Label     string `json:"label"`
	Color     string `json:"color"`
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

// GenrePage resultado paginado de ListGenres.
type GenrePage struct {
	Items      []Genre `json:"items"`
	NextCursor string  `json:"next_cursor,omitempty"`
	Total      int     `json:"total"`
}

// CreateGenreInput input para criar genero.
type CreateGenreInput struct {
	Slug  string `json:"slug"`
	Label string `json:"label"`
	Color string `json:"color,omitempty"`
}

// UpdateGenreInput input para atualizar genero.
type UpdateGenreInput struct {
	Label *string `json:"label,omitempty"`
	Color *string `json:"color,omitempty"`
}

// SeriesGenre associacao serie-genero.
type SeriesGenre struct {
	SeriesID string `json:"series_id"`
	GenreID  string `json:"genre_id"`
	Genre    Genre  `json:"genre,omitempty"`
}

var (
	ErrGenreNotFound   = errors.New("genero nao encontrado")
	ErrGenreSlugExists = errors.New("slug de genero ja existe")
	ErrGenreInUse      = errors.New("genero em uso por series, nao pode excluir")
)

// GenreService gerencia generos.
type GenreService struct {
	db *sql.DB
}

func NewGenreService(db *sql.DB) *GenreService {
	return &GenreService{db: db}
}

// ListGenres lista generos com paginacao por cursor.
func (s *GenreService) ListGenres(ctx context.Context, cursor string, limit int) ([]Genre, string, int, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}

	cursorTime, cursorID, hasCursor, err := ParseCursor(cursor)
	if err != nil {
		return nil, "", 0, err
	}

	var total int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM genres`).Scan(&total); err != nil {
		return nil, "", 0, err
	}

	args := []any{}
	n := 1
	where := ""
	if hasCursor {
		where = " WHERE (created_at, id) < ($" + strconv.Itoa(n) + ", $" + strconv.Itoa(n+1) + ")"
		args = append(args, cursorTime, cursorID)
		n += 2
	}

	query := `SELECT id, slug, label, color, created_at, updated_at
		 FROM genres` + where + `
		 ORDER BY created_at DESC, id DESC
		 LIMIT $` + strconv.Itoa(n)
	args = append(args, limit+1)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, "", 0, err
	}
	defer rows.Close()

	var out []Genre
	for rows.Next() {
		var g Genre
		if err := rows.Scan(&g.ID, &g.Slug, &g.Label, &g.Color, &g.CreatedAt, &g.UpdatedAt); err != nil {
			return nil, "", 0, err
		}
		out = append(out, g)
	}
	if err := rows.Err(); err != nil {
		return nil, "", 0, err
	}

	nextCursor := ""
	if len(out) > limit {
		out = out[:limit]
		last := out[len(out)-1]
		t, _ := time.Parse(time.RFC3339, last.CreatedAt)
		nextCursor = EncodeCursor(t, last.ID)
	}
	if out == nil {
		out = []Genre{}
	}
	return out, nextCursor, total, nil
}

// GetGenre obtem um genero por ID.
func (s *GenreService) GetGenre(ctx context.Context, id string) (Genre, error) {
	var g Genre
	err := s.db.QueryRowContext(ctx,
		`SELECT id, slug, label, color, created_at, updated_at FROM genres WHERE id=$1`,
		id,
	).Scan(&g.ID, &g.Slug, &g.Label, &g.Color, &g.CreatedAt, &g.UpdatedAt)
	if err == sql.ErrNoRows {
		return Genre{}, ErrGenreNotFound
	}
	if err != nil {
		return Genre{}, err
	}
	return g, nil
}

// GetGenreBySlug obtem um genero por slug.
func (s *GenreService) GetGenreBySlug(ctx context.Context, slug string) (Genre, error) {
	var g Genre
	err := s.db.QueryRowContext(ctx,
		`SELECT id, slug, label, color, created_at, updated_at FROM genres WHERE slug=$1`,
		slug,
	).Scan(&g.ID, &g.Slug, &g.Label, &g.Color, &g.CreatedAt, &g.UpdatedAt)
	if err == sql.ErrNoRows {
		return Genre{}, ErrGenreNotFound
	}
	if err != nil {
		return Genre{}, err
	}
	return g, nil
}

// CreateGenre cria um novo genero.
func (s *GenreService) CreateGenre(ctx context.Context, in CreateGenreInput) (Genre, error) {
	if in.Slug == "" {
		return Genre{}, errors.New("slug obrigatorio")
	}
	if in.Label == "" {
		return Genre{}, errors.New("label obrigatorio")
	}
	if in.Color == "" {
		in.Color = "#6366f1"
	}

	var g Genre
	err := s.db.QueryRowContext(ctx,
		`INSERT INTO genres (slug, label, color)
		 VALUES ($1, $2, $3)
		 RETURNING id, slug, label, color, created_at, updated_at`,
		in.Slug, in.Label, in.Color,
	).Scan(&g.ID, &g.Slug, &g.Label, &g.Color, &g.CreatedAt, &g.UpdatedAt)
	if err != nil {
		if strings.Contains(err.Error(), "duplicate key value violates unique constraint") {
			return Genre{}, ErrGenreSlugExists
		}
		return Genre{}, err
	}
	return g, nil
}

// UpdateGenre atualiza um genero.
func (s *GenreService) UpdateGenre(ctx context.Context, id string, in UpdateGenreInput) (Genre, error) {
	// verificar se existe
	_, err := s.GetGenre(ctx, id)
	if err != nil {
		return Genre{}, err
	}

	sets := []string{}
	args := []any{}
	argIdx := 1
	if in.Label != nil {
		sets = append(sets, "label=$"+strconv.Itoa(argIdx))
		args = append(args, *in.Label)
		argIdx++
	}
	if in.Color != nil {
		sets = append(sets, "color=$"+strconv.Itoa(argIdx))
		args = append(args, *in.Color)
		argIdx++
	}
	if len(sets) == 0 {
		return Genre{}, errors.New("nenhum campo para atualizar")
	}
	sets = append(sets, "updated_at=now()")
	args = append(args, id)

	query := "UPDATE genres SET " + strings.Join(sets, ", ") + " WHERE id=$" + strconv.Itoa(argIdx) +
		" RETURNING id, slug, label, color, created_at, updated_at"

	var g Genre
	err = s.db.QueryRowContext(ctx, query, args...).Scan(&g.ID, &g.Slug, &g.Label, &g.Color, &g.CreatedAt, &g.UpdatedAt)
	if err != nil {
		if strings.Contains(err.Error(), "duplicate key value violates unique constraint") {
			return Genre{}, ErrGenreSlugExists
		}
		return Genre{}, err
	}
	return g, nil
}

// DeleteGenre exclui um genero.
func (s *GenreService) DeleteGenre(ctx context.Context, id string) error {
	// verificar se genero existe
	_, err := s.GetGenre(ctx, id)
	if err != nil {
		return err
	}

	// verificar se genero esta em uso
	var inUse bool
	err = s.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM series_genres WHERE genre_id=$1)`, id).Scan(&inUse)
	if err != nil {
		return err
	}
	if inUse {
		return ErrGenreInUse
	}

	_, err = s.db.ExecContext(ctx, `DELETE FROM genres WHERE id=$1`, id)
	return err
}

// ListSeriesGeneros lista generos de uma serie.
func (s *GenreService) ListSeriesGenres(ctx context.Context, seriesID string) ([]Genre, error) {
	// verificar se serie existe
	var exists bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM series WHERE id=$1)`, seriesID).Scan(&exists)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, ErrSeriesNotFound
	}

	rows, err := s.db.QueryContext(ctx,
		`SELECT g.id, g.slug, g.label, g.color, g.created_at, g.updated_at
		 FROM genres g
		 JOIN series_genres sg ON sg.genre_id = g.id
		 WHERE sg.series_id = $1
		 ORDER BY g.label`,
		seriesID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []Genre
	for rows.Next() {
		var g Genre
		if err := rows.Scan(&g.ID, &g.Slug, &g.Label, &g.Color, &g.CreatedAt, &g.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, g)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if out == nil {
		out = []Genre{}
	}
	return out, nil
}

// AddGenreToSeries associa um genero a uma serie.
func (s *GenreService) AddGenreToSeries(ctx context.Context, seriesID, genreID string) (SeriesGenre, error) {
	// verificar serie
	var seriesExists bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM series WHERE id=$1)`, seriesID).Scan(&seriesExists)
	if err != nil {
		return SeriesGenre{}, err
	}
	if !seriesExists {
		return SeriesGenre{}, ErrSeriesNotFound
	}

	// verificar genero
	genre, err := s.GetGenre(ctx, genreID)
	if err != nil {
		return SeriesGenre{}, err
	}

	// tentar inserir
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO series_genres (series_id, genre_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
		seriesID, genreID,
	)
	if err != nil {
		return SeriesGenre{}, err
	}

	return SeriesGenre{SeriesID: seriesID, GenreID: genreID, Genre: genre}, nil
}

// RemoveGenreFromSeries remove associacao genero-serie.
func (s *GenreService) RemoveGenreFromSeries(ctx context.Context, seriesID, genreID string) error {
	// verificar serie
	var seriesExists bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM series WHERE id=$1)`, seriesID).Scan(&seriesExists)
	if err != nil {
		return err
	}
	if !seriesExists {
		return ErrSeriesNotFound
	}

	// verificar genero
	_, err = s.GetGenre(ctx, genreID)
	if err != nil {
		return err
	}

	result, err := s.db.ExecContext(ctx,
		`DELETE FROM series_genres WHERE series_id=$1 AND genre_id=$2`,
		seriesID, genreID,
	)
	if err != nil {
		return err
	}
	rowsAffected, _ := result.RowsAffected()
	if rowsAffected == 0 {
		return ErrGenreNotFound
	}
	return nil
}

// GetSeriesWithGenres obtem series com seus generos (para uso em listagens).
func (s *GenreService) GetSeriesWithGenres(ctx context.Context, seriesIDs []string) (map[string][]Genre, error) {
	if len(seriesIDs) == 0 {
		return map[string][]Genre{}, nil
	}
	placeholders := make([]string, len(seriesIDs))
	args := make([]any, len(seriesIDs))
	for i, id := range seriesIDs {
		placeholders[i] = fmt.Sprintf("$%d", i+1)
		args[i] = id
	}
	query := fmt.Sprintf(`
		SELECT sg.series_id, g.id, g.slug, g.label, g.color, g.created_at, g.updated_at
		FROM series_genres sg
		JOIN genres g ON g.id = sg.genre_id
		WHERE sg.series_id IN (%s)
		ORDER BY sg.series_id, g.label
	`, strings.Join(placeholders, ","))

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	result := make(map[string][]Genre)
	for rows.Next() {
		var seriesID string
		var g Genre
		if err := rows.Scan(&seriesID, &g.ID, &g.Slug, &g.Label, &g.Color, &g.CreatedAt, &g.UpdatedAt); err != nil {
			return nil, err
		}
		result[seriesID] = append(result[seriesID], g)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return result, nil
}

var _ = fmt.Println
