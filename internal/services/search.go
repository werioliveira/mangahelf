package services

import (
	"context"
	"database/sql"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/mangashelf/mangashelf/internal/ports"
)

type SearchService struct {
	db          *sql.DB
	searchEngine ports.SearchEngine
}

type SearchResult struct {
	IDs        []string `json:"ids"`
	Total      int      `json:"total"`
	Scores     map[string]float64 `json:"scores"`
	NextCursor string   `json:"next_cursor"`
}

type SearchInput struct {
	Query        string `json:"query"`
	Limit        int    `json:"limit"`
	Offset       int    `json:"offset"`
	PublicOnly   bool   `json:"public_only"`
	Genre        string `json:"genre"`        // demography (shounen, seinen, etc.)
	ContentGenre string `json:"content_genre"` // legacy single column s.genre
	GenreSlugs   string `json:"genre_slugs"`   // comma-separated list of genre slugs from new genres table
	Type         string `json:"type"`
	Status       string `json:"status"`
	Access       string `json:"access"`
	Sort         string `json:"sort"`
	Cursor       string `json:"cursor"`
	Tag          string `json:"tag"`
	IncludeAdult bool   `json:"include_adult"` // se false, oculta séries com tag +18
}

func NewSearchService(db *sql.DB, searchEngine ports.SearchEngine) *SearchService {
	return &SearchService{
		db:          db,
		searchEngine: searchEngine,
	}
}

// Search executa busca usando o motor configurado (Postgres FTS ou Meilisearch).
func (s *SearchService) Search(ctx context.Context, in SearchInput) (SearchResult, error) {
	if in.Limit <= 0 {
		in.Limit = 20
	}
	if in.Limit > 100 {
		in.Limit = 100
	}
	if in.Offset < 0 {
		in.Offset = 0
	}

	// Usar busca direta no Postgres com search_vector + filtros SQL
	return s.searchPostgres(ctx, in)
}

func (s *SearchService) searchPostgres(ctx context.Context, in SearchInput) (SearchResult, error) {
	// Construir WHERE clause base
	baseWhere := `FROM series s WHERE 1=1`
	args := []any{}
	argIdx := 1

	// Full-text search se query fornecida
	hasQuery := in.Query != ""
	var tsquery string
	if hasQuery {
		terms := strings.Fields(in.Query)
		if len(terms) == 0 {
			hasQuery = false
		} else {
			tsquery = strings.Join(terms, " | ") + ":*"
			baseWhere += " AND s.search_vector @@ to_tsquery('portuguese', $" + strconv.Itoa(argIdx) + ")"
			args = append(args, tsquery)
			argIdx++
		}
	}

	// Filtros adicionais
	// PublicOnly controla apenas publication_status; Access é independente
	baseWhere += " AND s.publication_status = $" + strconv.Itoa(argIdx)
	args = append(args, "published")
	argIdx++

	if in.Access != "" {
		baseWhere += " AND s.access = $" + strconv.Itoa(argIdx)
		args = append(args, in.Access)
		argIdx++
	}

	if in.Genre != "" {
		baseWhere += " AND s.demography = $" + strconv.Itoa(argIdx)
		args = append(args, in.Genre)
		argIdx++
	}
	if in.ContentGenre != "" {
		baseWhere += " AND s.genre = $" + strconv.Itoa(argIdx)
		args = append(args, in.ContentGenre)
		argIdx++
	}
	if in.Type != "" {
		baseWhere += " AND s.type = $" + strconv.Itoa(argIdx)
		args = append(args, in.Type)
		argIdx++
	}
	if in.Status != "" {
		baseWhere += " AND s.status = $" + strconv.Itoa(argIdx)
		args = append(args, in.Status)
		argIdx++
	}
	if in.Tag != "" {
		baseWhere += " AND EXISTS (SELECT 1 FROM series_tags st WHERE st.series_id = s.id AND st.tag_id = (SELECT id FROM content_tags WHERE slug = $" + strconv.Itoa(argIdx) + "))"
		args = append(args, in.Tag)
		argIdx++
	}

	// Ocultar conteúdo +18 quando include_adult = false
	if !in.IncludeAdult {
		baseWhere += " AND NOT EXISTS (SELECT 1 FROM series_tags st JOIN content_tags ct ON ct.id = st.tag_id WHERE st.series_id = s.id AND ct.category = 'content_warning' AND ct.slug IN ('18', '+18'))"
	}

	// Filtro por gêneros (tabela nova: series_genres -> genres)
	if in.GenreSlugs != "" {
		slugs := strings.Split(in.GenreSlugs, ",")
		slugPlaceholders := make([]string, len(slugs))
		slugArgs := make([]any, len(slugs))
		for i, slug := range slugs {
			slugPlaceholders[i] = "$" + strconv.Itoa(argIdx)
			slugArgs[i] = slug
			argIdx++
		}
		slugArgs2 := make([]any, len(slugs))
		slugPlaceholders2 := make([]string, len(slugs))
		argIdx2 := argIdx
		for i := range slugs {
			slugPlaceholders2[i] = "$" + strconv.Itoa(argIdx2)
			slugArgs2[i] = slugs[i]
			argIdx2++
		}
		baseWhere += " AND EXISTS (SELECT 1 FROM series_genres sg JOIN genres g ON g.id = sg.genre_id WHERE sg.series_id = s.id AND g.slug IN (" + strings.Join(slugPlaceholders, ",") + "))"
		args = append(args, slugArgs...)
	}

	// Count total matches (para paginação)
	countQuery := "SELECT COUNT(*) " + baseWhere
	var total int
	countArgs := args[:]
	if err := s.db.QueryRowContext(ctx, countQuery, countArgs...).Scan(&total); err != nil {
		return SearchResult{}, err
	}

	// Ordenação
	orderBy := ""
	switch in.Sort {
	case "views":
		// Visualizações vivem em series_views (mesma fonte do ranking);
		// series não tem coluna de views nem de chapter_count — usar a
		// coluna inexistente fazia a query inteira falhar (400 -> 0 itens).
		orderBy = "ORDER BY (SELECT COUNT(*) FROM series_views v WHERE v.series_id = s.id) DESC, s.created_at DESC"
	case "rating":
		orderBy = "ORDER BY rank DESC, COALESCE(s.rating_avg, 0) DESC"
	case "updated":
		orderBy = "ORDER BY s.updated_at DESC"
	default: // "relevance" ou vazio
		if hasQuery {
			orderBy = "ORDER BY rank DESC, s.created_at DESC"
		} else {
			orderBy = "ORDER BY s.created_at DESC"
		}
	}

	// SELECT clause - include cursor column for pagination
	cursorCol := "s.created_at"
	if in.Sort == "updated" {
		cursorCol = "s.updated_at"
	}
	selectCols := "s.id, " + cursorCol
	if hasQuery {
		selectCols += ", ts_rank(s.search_vector, to_tsquery('portuguese', $1)) as rank"
	} else {
		selectCols += ", 0 as rank"
	}

	// Paginação com cursor (se fornecido) ou offset/limit
	var rows *sql.Rows
	var err error
	if in.Cursor != "" {
		// Cursor-based pagination: usar coluna apropriada como cursor (timestamp RFC3339)
		cursorTime, parseErr := time.Parse(time.RFC3339, in.Cursor)
		if parseErr != nil {
			return SearchResult{}, errors.New("cursor inválido: formato deve ser RFC3339")
		}
		cursorQuery := "SELECT " + selectCols + " " + baseWhere + " AND " + cursorCol + " < $" + strconv.Itoa(argIdx) + " " + orderBy + " LIMIT $" + strconv.Itoa(argIdx+1)
		cursorArgs := append(args, cursorTime, in.Limit)
		rows, err = s.db.QueryContext(ctx, cursorQuery, cursorArgs...)
	} else {
		query := "SELECT " + selectCols + " " + baseWhere + " " + orderBy + " LIMIT $" + strconv.Itoa(argIdx) + " OFFSET $" + strconv.Itoa(argIdx+1)
		queryArgs := append(args, in.Limit, in.Offset)
		rows, err = s.db.QueryContext(ctx, query, queryArgs...)
	}
	if err != nil {
		return SearchResult{}, err
	}
	defer rows.Close()

	var result SearchResult
	var ids []string
	scores := make(map[string]float64)
	var lastCursorTime time.Time
	for rows.Next() {
		var id string
		var cursorTime time.Time
		var rank float64
		if err := rows.Scan(&id, &cursorTime, &rank); err != nil {
			return SearchResult{}, err
		}
		lastCursorTime = cursorTime
		ids = append(ids, id)
		scores[id] = rank
	}
	if err := rows.Err(); err != nil {
		return SearchResult{}, err
	}

	result.IDs = ids
	result.Total = total
	result.Scores = scores
	if !lastCursorTime.IsZero() && len(ids) == in.Limit {
		result.NextCursor = lastCursorTime.Format(time.RFC3339)
	}
	return result, nil
}

// IndexDocument indexa um documento no motor de busca.
func (s *SearchService) IndexDocument(ctx context.Context, id, title, body string) error {
	if s.searchEngine == nil {
		return errors.New("search engine não configurado")
	}
	return s.searchEngine.Index(ctx, ports.Document{
		ID:   id,
		Body: title + " " + body,
	})
}

// DeleteDocument remove um documento do motor de busca.
func (s *SearchService) DeleteDocument(ctx context.Context, id string) error {
	if s.searchEngine == nil {
		return errors.New("search engine não configurado")
	}
	return s.searchEngine.Delete(ctx, id)
}

var _ = errors.New
