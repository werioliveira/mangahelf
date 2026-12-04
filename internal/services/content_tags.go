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

// ContentTag representa uma tag de conteúdo.
type ContentTag struct {
	ID          string `json:"id"`
	Slug        string `json:"slug"`
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
	Category    string `json:"category"`
	Color       string `json:"color"`
	CreatedAt   string `json:"created_at"`
	UpdatedAt   string `json:"updated_at"`
}

// ContentTagPage resultado paginado de ListContentTags.
type ContentTagPage struct {
	Items      []ContentTag `json:"items"`
	NextCursor string       `json:"next_cursor,omitempty"`
	Total      int          `json:"total"`
}

// CreateContentTagInput input para criar tag.
type CreateContentTagInput struct {
	Slug        string `json:"slug"`
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
	Category    string `json:"category"`
	Color       string `json:"color,omitempty"`
}

// UpdateContentTagInput input para atualizar tag.
type UpdateContentTagInput struct {
	Label       *string `json:"label,omitempty"`
	Description *string `json:"description,omitempty"`
	Category    *string `json:"category,omitempty"`
	Color       *string `json:"color,omitempty"`
}

// SeriesTag associação série-tag.
type SeriesTag struct {
	SeriesID string `json:"series_id"`
	TagID    string `json:"tag_id"`
	Tag      ContentTag `json:"tag,omitempty"`
}

var (
	ErrContentTagNotFound   = errors.New("tag nao encontrada")
	ErrContentTagSlugExists = errors.New("slug de tag ja existe")
	ErrContentTagInUse      = errors.New("tag em uso por series, nao pode excluir")
	ErrInvalidCategory      = errors.New("categoria invalida (genre|content_warning|theme)")
	ErrSeriesNotFound       = errors.New("serie nao encontrada")
	ErrTagNotFound          = errors.New("tag nao encontrada")
	ErrTagAlreadyAssociated = errors.New("tag ja associada a esta serie")
)

func validCategory(cat string) bool {
	return cat == "genre" || cat == "content_warning" || cat == "theme"
}

// ContentTagService gerencia tags de conteúdo.
type ContentTagService struct {
	db *sql.DB
}

func NewContentTagService(db *sql.DB) *ContentTagService {
	return &ContentTagService{db: db}
}

// ListContentTags lista tags com paginação por cursor.
func (s *ContentTagService) ListContentTags(ctx context.Context, cursor string, limit int, category string) ([]ContentTag, string, int, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}

	cursorTime, cursorID, hasCursor, err := ParseCursor(cursor)
	if err != nil {
		return nil, "", 0, err
	}

	var total int
	countQuery := `SELECT COUNT(*) FROM content_tags`
	countArgs := []any{}
	if category != "" {
		countQuery += " WHERE category = $1"
		countArgs = append(countArgs, category)
	}
	if err := s.db.QueryRowContext(ctx, countQuery, countArgs...).Scan(&total); err != nil {
		return nil, "", 0, err
	}

	args := []any{}
	n := 1
	where := ""
	if category != "" {
		where = " WHERE category = $" + strconv.Itoa(n)
		args = append(args, category)
		n++
	}
	if hasCursor {
		if where == "" {
			where = " WHERE (created_at, id) < ($" + strconv.Itoa(n) + ", $" + strconv.Itoa(n+1) + ")"
		} else {
			where += " AND (created_at, id) < ($" + strconv.Itoa(n) + ", $" + strconv.Itoa(n+1) + ")"
		}
		args = append(args, cursorTime, cursorID)
		n += 2
	}

	query := `SELECT id, slug, label, description, category, color, created_at, updated_at
		 FROM content_tags` + where + `
		 ORDER BY created_at DESC, id DESC
		 LIMIT $` + strconv.Itoa(n)
	args = append(args, limit+1)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, "", 0, err
	}
	defer rows.Close()

	var out []ContentTag
	for rows.Next() {
		var t ContentTag
		var desc sql.NullString
		if err := rows.Scan(&t.ID, &t.Slug, &t.Label, &desc, &t.Category, &t.Color, &t.CreatedAt, &t.UpdatedAt); err != nil {
			return nil, "", 0, err
		}
		if desc.Valid {
			t.Description = desc.String
		}
		out = append(out, t)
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
		out = []ContentTag{}
	}
	return out, nextCursor, total, nil
}

// GetContentTag obtém uma tag por ID.
func (s *ContentTagService) GetContentTag(ctx context.Context, id string) (ContentTag, error) {
	var t ContentTag
	var desc sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT id, slug, label, description, category, color, created_at, updated_at FROM content_tags WHERE id=$1`,
		id,
	).Scan(&t.ID, &t.Slug, &t.Label, &desc, &t.Category, &t.Color, &t.CreatedAt, &t.UpdatedAt)
	if err == sql.ErrNoRows {
		return ContentTag{}, ErrContentTagNotFound
	}
	if err != nil {
		return ContentTag{}, err
	}
	if desc.Valid {
		t.Description = desc.String
	}
	return t, nil
}

// GetContentTagBySlug obtém uma tag por slug.
func (s *ContentTagService) GetContentTagBySlug(ctx context.Context, slug string) (ContentTag, error) {
	var t ContentTag
	var desc sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT id, slug, label, description, category, color, created_at, updated_at FROM content_tags WHERE slug=$1`,
		slug,
	).Scan(&t.ID, &t.Slug, &t.Label, &desc, &t.Category, &t.Color, &t.CreatedAt, &t.UpdatedAt)
	if err == sql.ErrNoRows {
		return ContentTag{}, ErrContentTagNotFound
	}
	if err != nil {
		return ContentTag{}, err
	}
	if desc.Valid {
		t.Description = desc.String
	}
	return t, nil
}

// CreateContentTag cria uma nova tag.
func (s *ContentTagService) CreateContentTag(ctx context.Context, in CreateContentTagInput) (ContentTag, error) {
	if in.Slug == "" {
		return ContentTag{}, errors.New("slug obrigatorio")
	}
	if in.Label == "" {
		return ContentTag{}, errors.New("label obrigatorio")
	}
	if !validCategory(in.Category) {
		return ContentTag{}, ErrInvalidCategory
	}
	if in.Color == "" {
		in.Color = "#6366f1"
	}

	var t ContentTag
	var desc sql.NullString
	err := s.db.QueryRowContext(ctx,
		`INSERT INTO content_tags (slug, label, description, category, color)
		 VALUES ($1, $2, $3, $4, $5)
		 RETURNING id, slug, label, description, category, color, created_at, updated_at`,
		in.Slug, in.Label, in.Description, in.Category, in.Color,
	).Scan(&t.ID, &t.Slug, &t.Label, &desc, &t.Category, &t.Color, &t.CreatedAt, &t.UpdatedAt)
	if err != nil {
		if strings.Contains(err.Error(), "duplicate key value violates unique constraint") {
			return ContentTag{}, ErrContentTagSlugExists
		}
		return ContentTag{}, err
	}
	if desc.Valid {
		t.Description = desc.String
	}
	return t, nil
}

// UpdateContentTag atualiza uma tag.
func (s *ContentTagService) UpdateContentTag(ctx context.Context, id string, in UpdateContentTagInput) (ContentTag, error) {
	// verificar se existe
	_, err := s.GetContentTag(ctx, id)
	if err != nil {
		return ContentTag{}, err
	}

	sets := []string{}
	args := []any{}
	argIdx := 1
	if in.Label != nil {
		sets = append(sets, "label=$"+strconv.Itoa(argIdx))
		args = append(args, *in.Label)
		argIdx++
	}
	if in.Description != nil {
		sets = append(sets, "description=$"+strconv.Itoa(argIdx))
		args = append(args, *in.Description)
		argIdx++
	}
	if in.Category != nil {
		if !validCategory(*in.Category) {
			return ContentTag{}, ErrInvalidCategory
		}
		sets = append(sets, "category=$"+strconv.Itoa(argIdx))
		args = append(args, *in.Category)
		argIdx++
	}
	if in.Color != nil {
		sets = append(sets, "color=$"+strconv.Itoa(argIdx))
		args = append(args, *in.Color)
		argIdx++
	}
	if len(sets) == 0 {
		return ContentTag{}, errors.New("nenhum campo para atualizar")
	}
	sets = append(sets, "updated_at=now()")
	args = append(args, id)

	query := "UPDATE content_tags SET " + strings.Join(sets, ", ") + " WHERE id=$" + strconv.Itoa(argIdx) +
		" RETURNING id, slug, label, description, category, color, created_at, updated_at"

	var t ContentTag
	var desc sql.NullString
	err = s.db.QueryRowContext(ctx, query, args...).Scan(&t.ID, &t.Slug, &t.Label, &desc, &t.Category, &t.Color, &t.CreatedAt, &t.UpdatedAt)
	if err != nil {
		if strings.Contains(err.Error(), "duplicate key value violates unique constraint") {
			return ContentTag{}, ErrContentTagSlugExists
		}
		return ContentTag{}, err
	}
	if desc.Valid {
		t.Description = desc.String
	}
	return t, nil
}

// DeleteContentTag exclui uma tag.
func (s *ContentTagService) DeleteContentTag(ctx context.Context, id string) error {
	// verificar se tag existe
	_, err := s.GetContentTag(ctx, id)
	if err != nil {
		return err
	}

	// verificar se tag está em uso
	var inUse bool
	err = s.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM series_tags WHERE tag_id=$1)`, id).Scan(&inUse)
	if err != nil {
		return err
	}
	if inUse {
		return ErrContentTagInUse
	}

	_, err = s.db.ExecContext(ctx, `DELETE FROM content_tags WHERE id=$1`, id)
	return err
}

// ListSeriesTags lista tags de uma série.
func (s *ContentTagService) ListSeriesTags(ctx context.Context, seriesID string) ([]SeriesTag, error) {
	// verificar se série existe
	var exists bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM series WHERE id=$1)`, seriesID).Scan(&exists)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, ErrSeriesNotFound
	}

	rows, err := s.db.QueryContext(ctx,
		`SELECT ct.id, ct.slug, ct.label, ct.description, ct.category, ct.color, ct.created_at, ct.updated_at
		 FROM content_tags ct
		 JOIN series_tags st ON st.tag_id = ct.id
		 WHERE st.series_id = $1
		 ORDER BY ct.category, ct.label`,
		seriesID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []SeriesTag
	for rows.Next() {
		var t ContentTag
		var desc sql.NullString
		if err := rows.Scan(&t.ID, &t.Slug, &t.Label, &desc, &t.Category, &t.Color, &t.CreatedAt, &t.UpdatedAt); err != nil {
			return nil, err
		}
		if desc.Valid {
			t.Description = desc.String
		}
		out = append(out, SeriesTag{SeriesID: seriesID, TagID: t.ID, Tag: t})
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if out == nil {
		out = []SeriesTag{}
	}
	return out, nil
}

// AddTagToSeries associa uma tag a uma série.
func (s *ContentTagService) AddTagToSeries(ctx context.Context, seriesID, tagID string) (SeriesTag, error) {
	// verificar série
	var seriesExists bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM series WHERE id=$1)`, seriesID).Scan(&seriesExists)
	if err != nil {
		return SeriesTag{}, err
	}
	if !seriesExists {
		return SeriesTag{}, ErrSeriesNotFound
	}

	// verificar tag
	tag, err := s.GetContentTag(ctx, tagID)
	if err != nil {
		return SeriesTag{}, err
	}

	// tentar inserir
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO series_tags (series_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
		seriesID, tagID,
	)
	if err != nil {
		return SeriesTag{}, err
	}

	return SeriesTag{SeriesID: seriesID, TagID: tagID, Tag: tag}, nil
}

// RemoveTagFromSeries remove associação tag-série.
func (s *ContentTagService) RemoveTagFromSeries(ctx context.Context, seriesID, tagID string) error {
	// verificar série
	var seriesExists bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM series WHERE id=$1)`, seriesID).Scan(&seriesExists)
	if err != nil {
		return err
	}
	if !seriesExists {
		return ErrSeriesNotFound
	}

	// verificar tag
	_, err = s.GetContentTag(ctx, tagID)
	if err != nil {
		return err
	}

	result, err := s.db.ExecContext(ctx,
		`DELETE FROM series_tags WHERE series_id=$1 AND tag_id=$2`,
		seriesID, tagID,
	)
	if err != nil {
		return err
	}
	rowsAffected, _ := result.RowsAffected()
	if rowsAffected == 0 {
		return ErrTagNotFound
	}
	return nil
}

// GetSeriesWithTags obtém séries com suas tags (para uso em listagens).
func (s *ContentTagService) GetSeriesWithTags(ctx context.Context, seriesIDs []string) (map[string][]ContentTag, error) {
	if len(seriesIDs) == 0 {
		return map[string][]ContentTag{}, nil
	}
	placeholders := make([]string, len(seriesIDs))
	args := make([]any, len(seriesIDs))
	for i, id := range seriesIDs {
		placeholders[i] = fmt.Sprintf("$%d", i+1)
		args[i] = id
	}
	query := fmt.Sprintf(`
		SELECT st.series_id, ct.id, ct.slug, ct.label, ct.description, ct.category, ct.color, ct.created_at, ct.updated_at
		FROM series_tags st
		JOIN content_tags ct ON ct.id = st.tag_id
		WHERE st.series_id IN (%s)
		ORDER BY st.series_id, ct.category, ct.label
	`, strings.Join(placeholders, ","))

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	result := make(map[string][]ContentTag)
	for rows.Next() {
		var seriesID string
		var t ContentTag
		var desc sql.NullString
		if err := rows.Scan(&seriesID, &t.ID, &t.Slug, &t.Label, &desc, &t.Category, &t.Color, &t.CreatedAt, &t.UpdatedAt); err != nil {
			return nil, err
		}
		if desc.Valid {
			t.Description = desc.String
		}
		result[seriesID] = append(result[seriesID], t)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return result, nil
}

var _ = fmt.Println