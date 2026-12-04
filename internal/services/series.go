package services

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/mangashelf/mangashelf/internal/ports"
)

type Series struct {
	ID                string       `json:"id"`
	Title             string       `json:"title"`
	Slug              string       `json:"slug"`
	Synopsis          string       `json:"synopsis"`
	Type              string       `json:"type"`
	Status            string       `json:"status"`
	Demography        string       `json:"demography"`
	OriginalLanguage  string       `json:"original_language"`
	ReleaseYear       *int         `json:"release_year"`
	Access            string       `json:"access"`
	Genre             string       `json:"genre"`
	PublicationStatus string       `json:"publication_status"`
	PublishedAt       string       `json:"published_at,omitempty"`
	PublicAt          string       `json:"public_at,omitempty"`
	CoverStorageKey   string       `json:"cover_storage_key,omitempty"`
	GroupID           string       `json:"group_id,omitempty"`
	ChapterCount      int          `json:"chapter_count"`
	RatingAvg         float64      `json:"rating_avg"`
	RatingCount       int          `json:"rating_count"`
	CreatedAt         string       `json:"created_at"`
	UpdatedAt         string       `json:"updated_at"`
	Tags              []ContentTag `json:"tags,omitempty"`
	Genres            []Genre      `json:"genres,omitempty"`
	IsNew             bool         `json:"is_new"`
}

type CreateSeriesInput struct {
	Title            string  `json:"title"`
	Slug             string  `json:"slug"`
	Synopsis         string  `json:"synopsis"`
	Type             string  `json:"type"`
	Status           string  `json:"status"`
	Demography       string  `json:"demography"`
	OriginalLanguage string  `json:"original_language"`
	ReleaseYear      *int    `json:"release_year"`
	Access           string  `json:"access"`
	Genre            string  `json:"genre"`
	CoverStorageKey  string  `json:"cover_storage_key"`
	GroupID          string  `json:"group_id"`
	PublicAt         *string `json:"public_at"`
}

type UpdateSeriesInput struct {
	Title             *string `json:"title,omitempty"`
	Slug              *string `json:"slug,omitempty"`
	Synopsis          *string `json:"synopsis,omitempty"`
	Type              *string `json:"type,omitempty"`
	Status            *string `json:"status,omitempty"`
	Demography        *string `json:"demography,omitempty"`
	OriginalLanguage  *string `json:"original_language,omitempty"`
	ReleaseYear       *int    `json:"release_year,omitempty"`
	Access            *string `json:"access,omitempty"`
	Genre             *string `json:"genre,omitempty"`
	PublicationStatus *string `json:"publication_status,omitempty"`
	CoverStorageKey   *string `json:"cover_storage_key,omitempty"`
	GroupID           *string `json:"group_id,omitempty"`
	PublicAt          *string `json:"public_at,omitempty"`
}

type SeriesService struct {
	db            *sql.DB
	cache         ports.Cache
	st            ports.MultipartStorage
	defaultAccess string
}

func NewSeriesService(db *sql.DB, cache ports.Cache, st ports.MultipartStorage, defaultAccess string) *SeriesService {
	return &SeriesService{db: db, cache: cache, st: st, defaultAccess: defaultAccess}
}

const seriesSelectCols = `s.id, s.title, s.slug, s.synopsis, s.type, s.status, s.demography, s.original_language, s.release_year, s.access, s.genre, s.publication_status, s.published_at, s.public_at, s.cover_storage_key, s.group_id, COALESCE(s.rating_avg, 0), COALESCE(s.rating_count, 0), (SELECT COUNT(*) FROM chapters c WHERE c.series_id = s.id AND c.state = 'published'), s.created_at, s.updated_at`

// scanSeries lê uma Series de uma linha do resultado da query (rows).
func scanSeries(rows *sql.Rows) (Series, error) {
	var st Series
	var gid, coverKey, genre sql.NullString
	var pubAt, publishedAt sql.NullTime
	var releaseYear sql.NullInt32
	if err := rows.Scan(&st.ID, &st.Title, &st.Slug, &st.Synopsis, &st.Type, &st.Status, &st.Demography, &st.OriginalLanguage, &releaseYear, &st.Access, &genre, &st.PublicationStatus, &publishedAt, &pubAt, &coverKey, &gid, &st.RatingAvg, &st.RatingCount, &st.ChapterCount, &st.CreatedAt, &st.UpdatedAt); err != nil {
		return Series{}, err
	}
	if genre.Valid {
		st.Genre = genre.String
	}
	if releaseYear.Valid {
		v := int(releaseYear.Int32)
		st.ReleaseYear = &v
	}
	if pubAt.Valid {
		st.PublicAt = pubAt.Time.Format("2006-01-02T15:04:05Z07:00")
	}
	if publishedAt.Valid {
		st.PublishedAt = publishedAt.Time.Format("2006-01-02T15:04:05Z07:00")
	}
	if coverKey.Valid {
		st.CoverStorageKey = coverKey.String
	}
	if gid.Valid {
		st.GroupID = gid.String
	}
	// Compute IsNew: series created in last 14 days
	if t, err := time.Parse(time.RFC3339, st.CreatedAt); err == nil {
		st.IsNew = time.Since(t) <= 14*24*time.Hour
	}
	return st, nil
}

// scanSeriesRow lê uma Series de um QueryRow (usa Scan diretamente).
func scanSeriesRow(row *sql.Row) (Series, error) {
	var st Series
	var gid, coverKey, genre sql.NullString
	var pubAt, publishedAt sql.NullTime
	var releaseYear sql.NullInt32
	err := row.Scan(&st.ID, &st.Title, &st.Slug, &st.Synopsis, &st.Type, &st.Status, &st.Demography, &st.OriginalLanguage, &releaseYear, &st.Access, &genre, &st.PublicationStatus, &publishedAt, &pubAt, &coverKey, &gid, &st.RatingAvg, &st.RatingCount, &st.ChapterCount, &st.CreatedAt, &st.UpdatedAt)
	if err != nil {
		return Series{}, err
	}
	if genre.Valid {
		st.Genre = genre.String
	}
	if releaseYear.Valid {
		v := int(releaseYear.Int32)
		st.ReleaseYear = &v
	}
	if pubAt.Valid {
		st.PublicAt = pubAt.Time.Format("2006-01-02T15:04:05Z07:00")
	}
	if publishedAt.Valid {
		st.PublishedAt = publishedAt.Time.Format("2006-01-02T15:04:05Z07:00")
	}
	if coverKey.Valid {
		st.CoverStorageKey = coverKey.String
	}
	if gid.Valid {
		st.GroupID = gid.String
	}
	// Compute IsNew: series created in last 14 days
	if t, err := time.Parse(time.RFC3339, st.CreatedAt); err == nil {
		st.IsNew = time.Since(t) <= 14*24*time.Hour
	}
	return st, nil
}

func (s *SeriesService) Create(ctx context.Context, in CreateSeriesInput) (Series, error) {
	if in.Title == "" {
		return Series{}, errors.New("titulo e obrigatorio")
	}
	if in.Slug == "" {
		return Series{}, errors.New("slug e obrigatorio")
	}
	if in.Type == "" {
		in.Type = "manga"
	}
	if in.Status == "" {
		in.Status = "ongoing"
	}
	if in.Demography == "" {
		in.Demography = "unspecified"
	}
	if in.OriginalLanguage == "" {
		in.OriginalLanguage = "ja"
	}
	if in.Access == "" {
		in.Access = s.defaultAccess
		if in.Access == "" {
			in.Access = "public"
		}
	}
	var gid any
	if in.GroupID != "" {
		gid = in.GroupID
	} else {
		// Busca grupo existente (padrão ou qualquer um) para usar como group_id
		var existingGroupID string
		err := s.db.QueryRowContext(ctx, `SELECT id FROM groups WHERE slug = 'padrao' LIMIT 1`).Scan(&existingGroupID)
		if err != nil {
			// Se não existe grupo 'padrao', cria um grupo padrão automaticamente
			_, err = s.db.ExecContext(ctx, `INSERT INTO groups (name, slug) VALUES ($1, $2) ON CONFLICT (slug) DO NOTHING`, "Grupo Padrão", "padrao")
			if err != nil {
				return Series{}, fmt.Errorf("falha ao criar grupo padrão: %w", err)
			}
			err = s.db.QueryRowContext(ctx, `SELECT id FROM groups WHERE slug = 'padrao' LIMIT 1`).Scan(&existingGroupID)
			if err != nil {
				return Series{}, fmt.Errorf("falha ao obter grupo padrão: %w", err)
			}
		}
		gid = existingGroupID
	}
	var pubAt any
	if in.PublicAt != nil && *in.PublicAt != "" {
		pubAt = *in.PublicAt
	}
	var coverKey any
	if in.CoverStorageKey != "" {
		coverKey = in.CoverStorageKey
	}
	var id string
	err := s.db.QueryRowContext(ctx,
		`INSERT INTO series (title, slug, synopsis, type, status, demography, original_language, release_year, access, genre, cover_storage_key, group_id, public_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
		 RETURNING id, title, slug, synopsis, type, status, demography, original_language, release_year, access, genre, publication_status, published_at, public_at, cover_storage_key, group_id, created_at, updated_at`,
		in.Title, in.Slug, in.Synopsis, in.Type, in.Status, in.Demography, in.OriginalLanguage, in.ReleaseYear, in.Access, in.Genre, coverKey, gid, pubAt,
	).Scan(&id, &in.Title, &in.Slug, &in.Synopsis, &in.Type, &in.Status, &in.Demography, &in.OriginalLanguage, &in.ReleaseYear, &in.Access, &in.Genre, new(string), new(sql.NullTime), new(sql.NullTime), &coverKey, &gid, new(string), new(string))
	if err != nil {
		return Series{}, err
	}
	st := Series{ID: id, Title: in.Title, Slug: in.Slug, Synopsis: in.Synopsis, Type: in.Type, Status: in.Status, Demography: in.Demography, OriginalLanguage: in.OriginalLanguage, ReleaseYear: in.ReleaseYear, Access: in.Access}
	if coverKey != nil {
		switch v := coverKey.(type) {
		case string:
			st.CoverStorageKey = v
		case []uint8:
			st.CoverStorageKey = string(v)
		}
	}
	if gid != nil {
		switch v := gid.(type) {
		case string:
			st.GroupID = v
		case []uint8:
			st.GroupID = string(v)
		}
	}
	return st, nil
}

func (s *SeriesService) List(ctx context.Context, publicOnly bool) ([]Series, error) {
	query := `SELECT ` + seriesSelectCols + ` FROM series s`
	args := []any{}
	if publicOnly {
		query += " WHERE publication_status=$1"
		args = append(args, "published")
	}
	query += " ORDER BY created_at DESC"
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Series
	for rows.Next() {
		st, err := scanSeries(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, st)
	}
	// Carregar tags para cada série
	for i := range out {
		tags, err := s.loadSeriesTags(ctx, out[i].ID)
		if err == nil {
			out[i].Tags = tags
		}
	}
	// Carregar generos para cada série
	for i := range out {
		genres, err := s.loadSeriesGenres(ctx, out[i].ID)
		if err == nil {
			out[i].Genres = genres
		}
	}
	return out, rows.Err()
}

func (s *SeriesService) GetByIDs(ctx context.Context, ids []string) ([]Series, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	placeholders := make([]string, len(ids))
	args := make([]any, len(ids))
	for i, id := range ids {
		placeholders[i] = fmt.Sprintf("$%d", i+1)
		args[i] = id
	}
	query := `SELECT ` + seriesSelectCols + ` FROM series s WHERE id IN (` + strings.Join(placeholders, ",") + `) ORDER BY created_at DESC`
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Series
	for rows.Next() {
		st, err := scanSeries(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, st)
	}
	// Carregar tags para cada série
	for i := range out {
		tags, err := s.loadSeriesTags(ctx, out[i].ID)
		if err == nil {
			out[i].Tags = tags
		}
	}
	// Carregar generos para cada série
	for i := range out {
		genres, err := s.loadSeriesGenres(ctx, out[i].ID)
		if err == nil {
			out[i].Genres = genres
		}
	}
	return out, rows.Err()
}

func (s *SeriesService) Get(ctx context.Context, id string) (Series, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT `+seriesSelectCols+` FROM series s WHERE s.id=$1`,
		id,
	)
	st, err := scanSeriesRow(row)
	if err != nil {
		return st, err
	}
	tags, err := s.loadSeriesTags(ctx, st.ID)
	if err == nil {
		st.Tags = tags
	}
	genres, err := s.loadSeriesGenres(ctx, st.ID)
	if err == nil {
		st.Genres = genres
	}
	return st, nil
}

func (s *SeriesService) GetBySlug(ctx context.Context, slug string) (Series, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT `+seriesSelectCols+` FROM series s WHERE s.slug=$1`,
		slug,
	)
	st, err := scanSeriesRow(row)
	if err != nil {
		return st, err
	}
	// Carregar tags
	tags, err := s.loadSeriesTags(ctx, st.ID)
	if err == nil {
		st.Tags = tags
	}
	// Carregar generos
	genres, err := s.loadSeriesGenres(ctx, st.ID)
	if err == nil {
		st.Genres = genres
	}
	return st, nil
}

// loadSeriesTags carrega as tags associadas a uma série.
func (s *SeriesService) loadSeriesTags(ctx context.Context, seriesID string) ([]ContentTag, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT ct.id, ct.slug, ct.label, ct.description, ct.category, ct.color, ct.created_at, ct.updated_at
		FROM series_tags st
		JOIN content_tags ct ON ct.id = st.tag_id
		WHERE st.series_id = $1
		ORDER BY ct.label
	`, seriesID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var tags []ContentTag
	for rows.Next() {
		var t ContentTag
		var desc sql.NullString
		if err := rows.Scan(&t.ID, &t.Slug, &t.Label, &desc, &t.Category, &t.Color, &t.CreatedAt, &t.UpdatedAt); err != nil {
			return nil, err
		}
		if desc.Valid {
			t.Description = desc.String
		}
		tags = append(tags, t)
	}
	return tags, nil
}

// loadSeriesGenres carrega os generos associados a uma serie.
func (s *SeriesService) loadSeriesGenres(ctx context.Context, seriesID string) ([]Genre, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT g.id, g.slug, g.label, g.color, g.created_at, g.updated_at
		FROM series_genres sg
		JOIN genres g ON g.id = sg.genre_id
		WHERE sg.series_id = $1
		ORDER BY g.label
	`, seriesID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var genres []Genre
	for rows.Next() {
		var g Genre
		if err := rows.Scan(&g.ID, &g.Slug, &g.Label, &g.Color, &g.CreatedAt, &g.UpdatedAt); err != nil {
			return nil, err
		}
		genres = append(genres, g)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return genres, nil
}

func (s *SeriesService) Update(ctx context.Context, id string, in UpdateSeriesInput) (Series, error) {
	st, err := s.Get(ctx, id)
	if err != nil {
		return Series{}, err
	}
	if in.Title != nil {
		st.Title = *in.Title
	}
	if in.Slug != nil {
		st.Slug = *in.Slug
	}
	if in.Synopsis != nil {
		st.Synopsis = *in.Synopsis
	}
	if in.Type != nil {
		st.Type = *in.Type
	}
	if in.Status != nil {
		st.Status = *in.Status
	}
	if in.Demography != nil {
		st.Demography = *in.Demography
	}
	if in.OriginalLanguage != nil {
		st.OriginalLanguage = *in.OriginalLanguage
	}
	if in.ReleaseYear != nil {
		st.ReleaseYear = in.ReleaseYear
	}
	if in.Access != nil {
		st.Access = *in.Access
	}
	if in.Genre != nil {
		st.Genre = *in.Genre
	}
	if in.PublicationStatus != nil {
		st.PublicationStatus = *in.PublicationStatus
	}
	if in.CoverStorageKey != nil {
		st.CoverStorageKey = *in.CoverStorageKey
	}
	if in.GroupID != nil {
		st.GroupID = *in.GroupID
	}
	if in.PublicAt != nil {
		if *in.PublicAt == "" {
			st.PublicAt = ""
		} else {
			st.PublicAt = *in.PublicAt
		}
	}
	var gid any
	if st.GroupID != "" {
		gid = st.GroupID
	}
	var coverKey any
	if st.CoverStorageKey != "" {
		coverKey = st.CoverStorageKey
	}
	var pubAt any
	if st.PublicAt != "" {
		pubAt = st.PublicAt
	}
	_, err = s.db.ExecContext(ctx,
		`UPDATE series SET title=$1, slug=$2, synopsis=$3, type=$4, status=$5, demography=$6, original_language=$7, release_year=$8, access=$9, genre=$10, publication_status=$11, cover_storage_key=$12, group_id=$13, public_at=$14, updated_at=now() WHERE id=$15`,
		st.Title, st.Slug, st.Synopsis, st.Type, st.Status, st.Demography, st.OriginalLanguage, st.ReleaseYear, st.Access, st.Genre, st.PublicationStatus, coverKey, gid, pubAt, id)
	return st, err
}

func (s *SeriesService) Delete(ctx context.Context, id string) error {
	var exists bool
	err := s.db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM series WHERE id=$1)", id).Scan(&exists)
	if err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("serie nao encontrada: %s", id)
	}
	if _, err := s.db.ExecContext(ctx, "DELETE FROM series WHERE id=$1", id); err != nil {
		return err
	}
	if s.st != nil {
		prefix := "series/" + id + "/"
		if err := s.st.DeletePrefix(ctx, prefix); err != nil {
			return err
		}
	}
	s.invalidateCache(ctx, id)
	return nil
}

func (s *SeriesService) invalidateCache(ctx context.Context, id string) {
	if s.cache == nil {
		return
	}
	for _, k := range []string{"series:detail:" + id, "series:list:public", "home:series"} {
		_ = s.cache.Delete(ctx, k)
	}
}

var _ = ports.User{}

func (s *SeriesService) ListFiltered(ctx context.Context, publicOnly bool, q, typ, status, access string, limit, offset int, includeAdult bool) ([]Series, int, error) {
	base := ` FROM series s WHERE 1=1`
	args := []any{}
	n := 1
	if publicOnly {
		base += " AND publication_status=$" + strconv.Itoa(n)
		args = append(args, "published")
		n++
	}
	if q != "" {
		base += " AND s.title ILIKE $" + strconv.Itoa(n)
		args = append(args, "%"+q+"%")
		n++
	}
	if typ != "" {
		base += " AND s.type=$" + strconv.Itoa(n)
		args = append(args, typ)
		n++
	}
	if status != "" {
		base += " AND s.status=$" + strconv.Itoa(n)
		args = append(args, status)
		n++
	}
	if access != "" {
		base += " AND s.access=$" + strconv.Itoa(n)
		args = append(args, access)
		n++
	}

	// Ocultar conteúdo +18 quando include_adult = false
	if !includeAdult {
		base += " AND NOT EXISTS (SELECT 1 FROM series_tags st JOIN content_tags ct ON ct.id = st.tag_id WHERE st.series_id = s.id AND ct.category = 'content_warning' AND ct.slug IN ('18', '+18'))"
	}

	var total int
	if err := s.db.QueryRowContext(ctx, "SELECT COUNT(*)"+base, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	query := `SELECT ` + seriesSelectCols + base + " ORDER BY created_at DESC LIMIT $" + strconv.Itoa(n) + " OFFSET $" + strconv.Itoa(n+1)
	args = append(args, limit, offset)
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var out []Series
	for rows.Next() {
		st, err := scanSeries(rows)
		if err != nil {
			return nil, 0, err
		}
		out = append(out, st)
	}
	// Carregar tags para cada série
	for i := range out {
		tags, err := s.loadSeriesTags(ctx, out[i].ID)
		if err == nil {
			out[i].Tags = tags
		}
	}
	// Carregar generos para cada série
	for i := range out {
		genres, err := s.loadSeriesGenres(ctx, out[i].ID)
		if err == nil {
			out[i].Genres = genres
		}
	}
	return out, total, rows.Err()
}

// ListDistinctTypes retorna os valores distintos de type presentes nas séries.
func (s *SeriesService) ListDistinctTypes(ctx context.Context) ([]string, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT DISTINCT type FROM series WHERE type IS NOT NULL AND type <> '' ORDER BY type`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var v string
		if err := rows.Scan(&v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

// ListDistinctStatuses retorna os valores distintos de status presentes nas séries.
func (s *SeriesService) ListDistinctStatuses(ctx context.Context) ([]string, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT DISTINCT status FROM series WHERE status IS NOT NULL AND status <> '' ORDER BY status`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var v string
		if err := rows.Scan(&v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

// ListDistinctAccesses retorna os valores distintos de access presentes nas séries.
func (s *SeriesService) ListDistinctAccesses(ctx context.Context) ([]string, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT DISTINCT access FROM series WHERE access IS NOT NULL AND access <> '' ORDER BY access`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var v string
		if err := rows.Scan(&v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}
