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

type RecommendedSeries struct {
	Series
	Reason string `json:"reason"`
	Score  int    `json:"score"`
}

type RecommendationService struct {
	db *sql.DB
}

func NewRecommendationService(db *sql.DB) *RecommendationService {
	return &RecommendationService{db: db}
}

var (
	ErrRecommendationUserNotFound = errors.New("usuario nao encontrado")
	ErrRecommendationSeriesNotFound = errors.New("serie nao encontrada")
)

func (s *RecommendationService) GetRecommendationsForUser(ctx context.Context, userID string, cursor string, limit int, includeAdult bool) ([]RecommendedSeries, string, error) {
	if userID == "" {
		return nil, "", ErrRecommendationUserNotFound
	}
	if limit <= 0 || limit > 50 {
		limit = 20
	}

	var exists bool
	err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND status='active')`,
		userID,
	).Scan(&exists)
	if err != nil {
		return nil, "", err
	}
	if !exists {
		return nil, "", ErrRecommendationUserNotFound
	}

	cursorTime, cursorSeriesID, hasCursor, err := ParseCursor(cursor)
	if err != nil {
		return nil, "", err
	}

	userGenres := s.getUserPreferredGenres(ctx, userID)
	userHighRatedSeries := s.getUserHighRatedSeries(ctx, userID)
	followedSeriesIDs := s.getFollowedSeriesIDs(ctx, userID)

	excludeIDs := make(map[string]bool)
	for _, id := range followedSeriesIDs {
		excludeIDs[id] = true
	}
	for _, id := range userHighRatedSeries {
		excludeIDs[id] = true
	}

	var recommendations []RecommendedSeries

	if len(userGenres) > 0 {
		genreRecs := s.getRecommendationsByGenres(ctx, userID, userGenres, excludeIDs, limit)
		recommendations = append(recommendations, genreRecs...)
	}

	if len(recommendations) < limit {
		highRatedRecs := s.getHighRatedPublicSeries(ctx, excludeIDs, limit-len(recommendations))
		recommendations = append(recommendations, highRatedRecs...)
	}

	if len(recommendations) < limit {
		similarRecs := s.getSimilarToHighRated(ctx, userID, userHighRatedSeries, excludeIDs, limit-len(recommendations))
		recommendations = append(recommendations, similarRecs...)
	}

	if len(recommendations) == 0 {
		popularRecs := s.getPopularSeries(ctx, excludeIDs, limit)
		recommendations = append(recommendations, popularRecs...)
	}

	sortRecommendations(recommendations)

	if hasCursor {
		filtered := make([]RecommendedSeries, 0, len(recommendations))
		for _, r := range recommendations {
			createdAt, _ := time.Parse(time.RFC3339Nano, r.CreatedAt)
			if createdAt.Before(cursorTime) || (createdAt.Equal(cursorTime) && r.ID < cursorSeriesID) {
				filtered = append(filtered, r)
			}
		}
		recommendations = filtered
	}

	if len(recommendations) > limit {
		recommendations = recommendations[:limit]
	}

	// Ocultar conteúdo +18 quando include_adult = false
	if !includeAdult {
		recommendations = s.filterAdultSeries(ctx, recommendations)
	}

	nextCursor := ""
	if len(recommendations) == limit {
		last := recommendations[len(recommendations)-1]
		t, _ := time.Parse(time.RFC3339Nano, last.CreatedAt)
		nextCursor = EncodeCursor(t, last.ID)
	}

	return recommendations, nextCursor, nil
}

func (s *RecommendationService) GetSimilarSeries(ctx context.Context, seriesID string, cursor string, limit int, includeAdult bool) ([]RecommendedSeries, string, error) {
	if seriesID == "" {
		return nil, "", ErrRecommendationSeriesNotFound
	}
	if limit <= 0 || limit > 50 {
		limit = 20
	}

	var exists bool
	err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM series WHERE id=$1)`,
		seriesID,
	).Scan(&exists)
	if err != nil {
		return nil, "", err
	}
	if !exists {
		return nil, "", ErrRecommendationSeriesNotFound
	}

	cursorTime, cursorSeriesID, hasCursor, err := ParseCursor(cursor)
	if err != nil {
		return nil, "", err
	}

	excludeIDs := map[string]bool{seriesID: true}

	sourceSeries, err := s.GetSeriesForRecommendation(ctx, seriesID)
	if err != nil {
		return nil, "", err
	}

	var recommendations []RecommendedSeries

	if len(sourceSeries.Tags) > 0 {
		tagRecs := s.getRecommendationsByTags(ctx, sourceSeries.Tags, excludeIDs, limit)
		recommendations = append(recommendations, tagRecs...)
		for _, r := range tagRecs {
			excludeIDs[r.ID] = true
		}
	}

	if sourceSeries.Demography != "" && sourceSeries.Demography != "unspecified" {
		genreRecs := s.getRecommendationsByDemography(ctx, sourceSeries.Demography, excludeIDs, limit-len(recommendations))
		recommendations = append(recommendations, genreRecs...)
		for _, r := range genreRecs {
			excludeIDs[r.ID] = true
		}
	}

	if len(recommendations) < limit {
		typeRecs := s.getRecommendationsByType(ctx, sourceSeries.Type, excludeIDs, limit-len(recommendations))
		recommendations = append(recommendations, typeRecs...)
		for _, r := range typeRecs {
			excludeIDs[r.ID] = true
		}
	}

	if len(recommendations) < limit {
		highRatedRecs := s.getHighRatedPublicSeries(ctx, excludeIDs, limit-len(recommendations))
		recommendations = append(recommendations, highRatedRecs...)
	}

	if len(recommendations) == 0 {
		popularRecs := s.getPopularSeries(ctx, excludeIDs, limit)
		recommendations = append(recommendations, popularRecs...)
	}

	sortRecommendations(recommendations)

	if hasCursor {
		filtered := make([]RecommendedSeries, 0, len(recommendations))
		for _, r := range recommendations {
			createdAt, _ := time.Parse(time.RFC3339Nano, r.CreatedAt)
			if createdAt.Before(cursorTime) || (createdAt.Equal(cursorTime) && r.ID < cursorSeriesID) {
				filtered = append(filtered, r)
			}
		}
		recommendations = filtered
	}

	if len(recommendations) > limit {
		recommendations = recommendations[:limit]
	}

	// Ocultar conteúdo +18 quando include_adult = false
	if !includeAdult {
		recommendations = s.filterAdultSeries(ctx, recommendations)
	}

	nextCursor := ""
	if len(recommendations) == limit {
		last := recommendations[len(recommendations)-1]
		t, _ := time.Parse(time.RFC3339Nano, last.CreatedAt)
		nextCursor = EncodeCursor(t, last.ID)
	}

	return recommendations, nextCursor, nil
}

func (s *RecommendationService) getUserPreferredGenres(ctx context.Context, userID string) []string {
	query := `
		SELECT DISTINCT s.demography
		FROM series s
		JOIN (
			SELECT series_id FROM series_follows WHERE user_id=$1
			UNION
			SELECT series_id FROM series_ratings WHERE user_id=$1 AND rating >= 4
		) u ON u.series_id = s.id
		WHERE s.demography != 'unspecified' AND s.demography != ''
	`
	rows, err := s.db.QueryContext(ctx, query, userID)
	if err != nil {
		return nil
	}
	defer rows.Close()

	var genres []string
	for rows.Next() {
		var g string
		if err := rows.Scan(&g); err == nil && g != "" {
			genres = append(genres, g)
		}
	}
	return genres
}

func (s *RecommendationService) getUserHighRatedSeries(ctx context.Context, userID string) []string {
	query := `SELECT series_id FROM series_ratings WHERE user_id=$1 AND rating >= 4 ORDER BY rating DESC, created_at DESC LIMIT 20`
	rows, err := s.db.QueryContext(ctx, query, userID)
	if err != nil {
		return nil
	}
	defer rows.Close()

	var seriesIDs []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err == nil {
			seriesIDs = append(seriesIDs, id)
		}
	}
	return seriesIDs
}

func (s *RecommendationService) getFollowedSeriesIDs(ctx context.Context, userID string) []string {
	query := `SELECT series_id FROM series_follows WHERE user_id=$1`
	rows, err := s.db.QueryContext(ctx, query, userID)
	if err != nil {
		return nil
	}
	defer rows.Close()

	var seriesIDs []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err == nil {
			seriesIDs = append(seriesIDs, id)
		}
	}
	return seriesIDs
}

func (s *RecommendationService) getRecommendationsByGenres(ctx context.Context, userID string, genres []string, excludeIDs map[string]bool, limit int) []RecommendedSeries {
	if len(genres) == 0 {
		return nil
	}

	placeholders := make([]string, len(genres))
	args := []any{userID}
	for i, g := range genres {
		placeholders[i] = fmt.Sprintf("$%d", i+2)
		args = append(args, g)
	}

	excludeClause := ""
	if len(excludeIDs) > 0 {
		excludeList := make([]string, 0, len(excludeIDs))
		for id := range excludeIDs {
			excludeList = append(excludeList, id)
		}
		excludePlaceholders := make([]string, len(excludeList))
		for i, id := range excludeList {
			excludePlaceholders[i] = fmt.Sprintf("$%d", len(args)+i+1)
			args = append(args, id)
		}
		excludeClause = " AND s.id NOT IN (" + strings.Join(excludePlaceholders, ",") + ")"
	}

	query := fmt.Sprintf(`
		SELECT s.id, s.title, s.slug, s.synopsis, s.type, s.status, s.demography, s.original_language, s.release_year,
		       s.access, s.publication_status, s.published_at, s.public_at, s.cover_storage_key, s.group_id,
		       COALESCE(s.rating_avg, 0), COALESCE(s.rating_count, 0),
		       (SELECT COUNT(*) FROM chapters c WHERE c.series_id = s.id AND c.state = 'published'),
		       s.created_at, s.updated_at
		FROM series s
		WHERE s.demography IN (%s)
		  AND s.publication_status = 'published'
		  AND s.access = 'public'
		  %s
		ORDER BY COALESCE(s.rating_avg, 0) DESC, s.rating_count DESC, s.created_at DESC
		LIMIT $%d
	`, strings.Join(placeholders, ","), excludeClause, len(args)+1)

	args = append(args, limit)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil
	}
	defer rows.Close()

	var out []RecommendedSeries
	for rows.Next() {
		rs, err := scanSeriesFromRows(rows)
		if err != nil {
			continue
		}
		reason := fmt.Sprintf("Baseado nos seus gêneros favoritos: %s", strings.Join(genres, ", "))
		out = append(out, RecommendedSeries{Series: rs, Reason: reason, Score: 80})
	}
	return out
}

func (s *RecommendationService) getHighRatedPublicSeries(ctx context.Context, excludeIDs map[string]bool, limit int) []RecommendedSeries {
	excludeClause := ""
	args := []any{}
	if len(excludeIDs) > 0 {
		excludeList := make([]string, 0, len(excludeIDs))
		for id := range excludeIDs {
			excludeList = append(excludeList, id)
		}
		excludePlaceholders := make([]string, len(excludeList))
		for i, id := range excludeList {
			excludePlaceholders[i] = fmt.Sprintf("$%d", i+1)
			args = append(args, id)
		}
		excludeClause = " AND s.id NOT IN (" + strings.Join(excludePlaceholders, ",") + ")"
	}

	query := fmt.Sprintf(`
		SELECT s.id, s.title, s.slug, s.synopsis, s.type, s.status, s.demography, s.original_language, s.release_year,
		       s.access, s.publication_status, s.published_at, s.public_at, s.cover_storage_key, s.group_id,
		       COALESCE(s.rating_avg, 0), COALESCE(s.rating_count, 0),
		       (SELECT COUNT(*) FROM chapters c WHERE c.series_id = s.id AND c.state = 'published'),
		       s.created_at, s.updated_at
		FROM series s
		WHERE s.publication_status = 'published'
		  AND s.access = 'public'
		  AND COALESCE(s.rating_avg, 0) >= 4.0
		  AND COALESCE(s.rating_count, 0) >= 5
		  %s
		ORDER BY s.rating_avg DESC, s.rating_count DESC, s.created_at DESC
		LIMIT $%d
	`, excludeClause, len(args)+1)

	args = append(args, limit)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil
	}
	defer rows.Close()

	var out []RecommendedSeries
	for rows.Next() {
		rs, err := scanSeriesFromRows(rows)
		if err != nil {
			continue
		}
		reason := "Bem avaliado pela comunidade"
		out = append(out, RecommendedSeries{Series: rs, Reason: reason, Score: 70})
	}
	return out
}

func (s *RecommendationService) getSimilarToHighRated(ctx context.Context, userID string, highRatedSeriesIDs []string, excludeIDs map[string]bool, limit int) []RecommendedSeries {
	if len(highRatedSeriesIDs) == 0 {
		return nil
	}

	tagQuery := `
		SELECT DISTINCT ct.id, ct.slug, ct.label, ct.description, ct.category, ct.color, ct.created_at, ct.updated_at
		FROM series_tags st
		JOIN content_tags ct ON ct.id = st.tag_id
		WHERE st.series_id = ANY($1)
	`

	args := []any{highRatedSeriesIDs}
	rows, err := s.db.QueryContext(ctx, tagQuery, args...)
	if err != nil {
		return nil
	}
	defer rows.Close()

	tagIDs := make(map[string]bool)
	for rows.Next() {
		var t ContentTag
		var desc sql.NullString
		if err := rows.Scan(&t.ID, &t.Slug, &t.Label, &desc, &t.Category, &t.Color, &t.CreatedAt, &t.UpdatedAt); err == nil {
			tagIDs[t.ID] = true
		}
	}

	if len(tagIDs) == 0 {
		return nil
	}

	tagIDList := make([]string, 0, len(tagIDs))
	for id := range tagIDs {
		tagIDList = append(tagIDList, id)
	}

	placeholders := make([]string, len(tagIDList))
	tagArgs := make([]any, len(tagIDList))
	for i, id := range tagIDList {
		placeholders[i] = fmt.Sprintf("$%d", i+2)
		tagArgs[i] = id
	}
	allArgs := append([]any{highRatedSeriesIDs}, tagArgs...)

	excludeClause := ""
	if len(excludeIDs) > 0 {
		excludeList := make([]string, 0, len(excludeIDs))
		for id := range excludeIDs {
			excludeList = append(excludeList, id)
		}
		excludePlaceholders := make([]string, len(excludeList))
		for i, id := range excludeList {
			excludePlaceholders[i] = fmt.Sprintf("$%d", len(allArgs)+i+1)
			allArgs = append(allArgs, id)
		}
		excludeClause = " AND s.id NOT IN (" + strings.Join(excludePlaceholders, ",") + ")"
	}

	query := fmt.Sprintf(`
		SELECT DISTINCT s.id, s.title, s.slug, s.synopsis, s.type, s.status, s.demography, s.original_language, s.release_year,
		       s.access, s.publication_status, s.published_at, s.public_at, s.cover_storage_key, s.group_id,
		       COALESCE(s.rating_avg, 0), COALESCE(s.rating_count, 0),
		       (SELECT COUNT(*) FROM chapters c WHERE c.series_id = s.id AND c.state = 'published'),
		       s.created_at, s.updated_at
		FROM series s
		JOIN series_tags st ON st.series_id = s.id
		WHERE st.tag_id IN (%s)
		  AND s.id != ALL($1)
		  AND s.publication_status = 'published'
		  AND s.access = 'public'
		  %s
		ORDER BY COALESCE(s.rating_avg, 0) DESC, s.rating_count DESC, s.created_at DESC
		LIMIT $%d
	`, strings.Join(placeholders, ","), excludeClause, len(allArgs)+1)

	allArgs = append(allArgs, limit)

	rows, err = s.db.QueryContext(ctx, query, allArgs...)
	if err != nil {
		return nil
	}
	defer rows.Close()

	var out []RecommendedSeries
	for rows.Next() {
		rs, err := scanSeriesFromRows(rows)
		if err != nil {
			continue
		}
		reason := "Semelhante às séries que você avaliou bem"
		out = append(out, RecommendedSeries{Series: rs, Reason: reason, Score: 85})
	}
	return out
}

func (s *RecommendationService) getRecommendationsByTags(ctx context.Context, tags []ContentTag, excludeIDs map[string]bool, limit int) []RecommendedSeries {
	if len(tags) == 0 {
		return nil
	}

	tagIDs := make([]string, 0, len(tags))
	for _, t := range tags {
		tagIDs = append(tagIDs, t.ID)
	}

	placeholders := make([]string, len(tagIDs))
	args := make([]any, len(tagIDs))
	for i, id := range tagIDs {
		placeholders[i] = fmt.Sprintf("$%d", i+1)
		args[i] = id
	}

	excludeClause := ""
	if len(excludeIDs) > 0 {
		excludeList := make([]string, 0, len(excludeIDs))
		for id := range excludeIDs {
			excludeList = append(excludeList, id)
		}
		excludePlaceholders := make([]string, len(excludeList))
		for i, id := range excludeList {
			excludePlaceholders[i] = fmt.Sprintf("$%d", len(args)+i+1)
			args = append(args, id)
		}
		excludeClause = " AND s.id NOT IN (" + strings.Join(excludePlaceholders, ",") + ")"
	}

	query := fmt.Sprintf(`
		SELECT DISTINCT s.id, s.title, s.slug, s.synopsis, s.type, s.status, s.demography, s.original_language, s.release_year,
		       s.access, s.publication_status, s.published_at, s.public_at, s.cover_storage_key, s.group_id,
		       COALESCE(s.rating_avg, 0), COALESCE(s.rating_count, 0),
		       (SELECT COUNT(*) FROM chapters c WHERE c.series_id = s.id AND c.state = 'published'),
		       s.created_at, s.updated_at
		FROM series s
		JOIN series_tags st ON st.series_id = s.id
		WHERE st.tag_id IN (%s)
		  AND s.publication_status = 'published'
		  AND s.access = 'public'
		  %s
		ORDER BY COALESCE(s.rating_avg, 0) DESC, s.rating_count DESC, s.created_at DESC
		LIMIT $%d
	`, strings.Join(placeholders, ","), excludeClause, len(args)+1)

	args = append(args, limit)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil
	}
	defer rows.Close()

	var out []RecommendedSeries
	for rows.Next() {
		rs, err := scanSeriesFromRows(rows)
		if err != nil {
			continue
		}
		reason := "Compartilha tags semelhantes"
		out = append(out, RecommendedSeries{Series: rs, Reason: reason, Score: 90})
	}
	return out
}

func (s *RecommendationService) getRecommendationsByDemography(ctx context.Context, demography string, excludeIDs map[string]bool, limit int) []RecommendedSeries {
	args := []any{demography}
	excludeClause := ""
	if len(excludeIDs) > 0 {
		excludeList := make([]string, 0, len(excludeIDs))
		for id := range excludeIDs {
			excludeList = append(excludeList, id)
		}
		excludePlaceholders := make([]string, len(excludeList))
		for i, id := range excludeList {
			excludePlaceholders[i] = fmt.Sprintf("$%d", i+2)
			args = append(args, id)
		}
		excludeClause = " AND s.id NOT IN (" + strings.Join(excludePlaceholders, ",") + ")"
	}

	query := fmt.Sprintf(`
		SELECT s.id, s.title, s.slug, s.synopsis, s.type, s.status, s.demography, s.original_language, s.release_year,
		       s.access, s.publication_status, s.published_at, s.public_at, s.cover_storage_key, s.group_id,
		       COALESCE(s.rating_avg, 0), COALESCE(s.rating_count, 0),
		       (SELECT COUNT(*) FROM chapters c WHERE c.series_id = s.id AND c.state = 'published'),
		       s.created_at, s.updated_at
		FROM series s
		WHERE s.demography = $1
		  AND s.publication_status = 'published'
		  AND s.access = 'public'
		  %s
		ORDER BY COALESCE(s.rating_avg, 0) DESC, s.rating_count DESC, s.created_at DESC
		LIMIT $%d
	`, excludeClause, len(args)+1)

	args = append(args, limit)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil
	}
	defer rows.Close()

	var out []RecommendedSeries
	for rows.Next() {
		rs, err := scanSeriesFromRows(rows)
		if err != nil {
			continue
		}
		reason := fmt.Sprintf("Mesmo gênero (%s)", demography)
		out = append(out, RecommendedSeries{Series: rs, Reason: reason, Score: 75})
	}
	return out
}

func (s *RecommendationService) getRecommendationsByType(ctx context.Context, typ string, excludeIDs map[string]bool, limit int) []RecommendedSeries {
	args := []any{typ}
	excludeClause := ""
	if len(excludeIDs) > 0 {
		excludeList := make([]string, 0, len(excludeIDs))
		for id := range excludeIDs {
			excludeList = append(excludeList, id)
		}
		excludePlaceholders := make([]string, len(excludeList))
		for i, id := range excludeList {
			excludePlaceholders[i] = fmt.Sprintf("$%d", i+2)
			args = append(args, id)
		}
		excludeClause = " AND s.id NOT IN (" + strings.Join(excludePlaceholders, ",") + ")"
	}

	query := fmt.Sprintf(`
		SELECT s.id, s.title, s.slug, s.synopsis, s.type, s.status, s.demography, s.original_language, s.release_year,
		       s.access, s.publication_status, s.published_at, s.public_at, s.cover_storage_key, s.group_id,
		       COALESCE(s.rating_avg, 0), COALESCE(s.rating_count, 0),
		       (SELECT COUNT(*) FROM chapters c WHERE c.series_id = s.id AND c.state = 'published'),
		       s.created_at, s.updated_at
		FROM series s
		WHERE s.type = $1
		  AND s.publication_status = 'published'
		  AND s.access = 'public'
		  %s
		ORDER BY COALESCE(s.rating_avg, 0) DESC, s.rating_count DESC, s.created_at DESC
		LIMIT $%d
	`, excludeClause, len(args)+1)

	args = append(args, limit)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil
	}
	defer rows.Close()

	var out []RecommendedSeries
	for rows.Next() {
		rs, err := scanSeriesFromRows(rows)
		if err != nil {
			continue
		}
		reason := fmt.Sprintf("Mesmo tipo (%s)", typ)
		out = append(out, RecommendedSeries{Series: rs, Reason: reason, Score: 65})
	}
	return out
}

func (s *RecommendationService) getPopularSeries(ctx context.Context, excludeIDs map[string]bool, limit int) []RecommendedSeries {
	args := []any{}
	excludeClause := ""
	if len(excludeIDs) > 0 {
		excludeList := make([]string, 0, len(excludeIDs))
		for id := range excludeIDs {
			excludeList = append(excludeList, id)
		}
		excludePlaceholders := make([]string, len(excludeList))
		for i, id := range excludeList {
			excludePlaceholders[i] = fmt.Sprintf("$%d", i+1)
			args = append(args, id)
		}
		excludeClause = " AND s.id NOT IN (" + strings.Join(excludePlaceholders, ",") + ")"
	}

	query := fmt.Sprintf(`
		SELECT s.id, s.title, s.slug, s.synopsis, s.type, s.status, s.demography, s.original_language, s.release_year,
		       s.access, s.publication_status, s.published_at, s.public_at, s.cover_storage_key, s.group_id,
		       COALESCE(s.rating_avg, 0), COALESCE(s.rating_count, 0),
		       (SELECT COUNT(*) FROM chapters c WHERE c.series_id = s.id AND c.state = 'published'),
		       s.created_at, s.updated_at
		FROM series s
		WHERE s.publication_status = 'published'
		  AND s.access = 'public'
		  %s
		ORDER BY s.created_at DESC
		LIMIT $%d
	`, excludeClause, len(args)+1)

	args = append(args, limit)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil
	}
	defer rows.Close()

	var out []RecommendedSeries
	for rows.Next() {
		rs, err := scanSeriesFromRows(rows)
		if err != nil {
			continue
		}
		reason := "Popular no momento"
		out = append(out, RecommendedSeries{Series: rs, Reason: reason, Score: 50})
	}
	return out
}

func (s *RecommendationService) GetSeriesForRecommendation(ctx context.Context, seriesID string) (Series, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT s.id, s.title, s.slug, s.synopsis, s.type, s.status, s.demography, s.original_language, s.release_year, s.access, s.publication_status, s.published_at, s.public_at, s.cover_storage_key, s.group_id, COALESCE(s.rating_avg, 0), COALESCE(s.rating_count, 0), (SELECT COUNT(*) FROM chapters c WHERE c.series_id = s.id AND c.state = 'published'), s.created_at, s.updated_at FROM series s WHERE s.id=$1`,
		seriesID,
	)
	st, err := scanSeriesRow(row)
	if err != nil {
		return Series{}, err
	}
	tags, err := s.loadSeriesTags(ctx, st.ID)
	if err == nil {
		st.Tags = tags
	}
	return st, nil
}

func sortRecommendations(recs []RecommendedSeries) {
	for i := 0; i < len(recs)-1; i++ {
		for j := i + 1; j < len(recs); j++ {
			if recs[j].Score > recs[i].Score {
				recs[i], recs[j] = recs[j], recs[i]
			}
		}
	}
}

func scanSeriesFromRows(rows *sql.Rows) (Series, error) {
	var st Series
	var gid, coverKey sql.NullString
	var pubAt, publishedAt sql.NullTime
	var releaseYear sql.NullInt32
	var chapterCount int
	if err := rows.Scan(&st.ID, &st.Title, &st.Slug, &st.Synopsis, &st.Type, &st.Status, &st.Demography, &st.OriginalLanguage, &releaseYear, &st.Access, &st.PublicationStatus, &publishedAt, &pubAt, &coverKey, &gid, &st.RatingAvg, &st.RatingCount, &chapterCount, &st.CreatedAt, &st.UpdatedAt); err != nil {
		return Series{}, err
	}
	st.ChapterCount = chapterCount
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
	return st, nil
}

func (s *RecommendationService) loadSeriesTags(ctx context.Context, seriesID string) ([]ContentTag, error) {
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

var _ = fmt.Println
var _ = strconv.Atoi

// filterAdultSeries remove séries que possuem tag de conteúdo +18 (content_warning com slug '18' ou '+18').
func (s *RecommendationService) filterAdultSeries(ctx context.Context, items []RecommendedSeries) []RecommendedSeries {
	if len(items) == 0 {
		return items
	}
	out := make([]RecommendedSeries, 0, len(items))
	for _, r := range items {
		isAdult := false
		for _, t := range r.Tags {
			if t.Category == "content_warning" && (t.Slug == "18" || t.Slug == "+18") {
				isAdult = true
				break
			}
		}
		if !isAdult {
			out = append(out, r)
		}
	}
	return out
}