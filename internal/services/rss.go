package services

import (
	"context"
	"database/sql"
	"encoding/xml"
	"fmt"
	"strings"
	"time"
)

type RSSItem struct {
	Title       string `xml:"title"`
	Link        string `xml:"link"`
	Description string `xml:"description"`
	PubDate     string `xml:"pubDate"`
	GUID        string `xml:"guid"`
}

type RSSChannel struct {
	Title       string    `xml:"title"`
	Link        string    `xml:"link"`
	Description string    `xml:"description"`
	Language    string    `xml:"language"`
	LastBuild   string    `xml:"lastBuildDate"`
	Items       []RSSItem `xml:"item"`
}

type RSS struct {
	XMLName xml.Name   `xml:"rss"`
	Version string     `xml:"version,attr"`
	Channel RSSChannel `xml:"channel"`
}

type RSSService struct {
	db       *sql.DB
	publicURL string
}

func NewRSSService(db *sql.DB, publicURL string) *RSSService {
	return &RSSService{db: db, publicURL: strings.TrimSuffix(publicURL, "/")}
}

func (s *RSSService) GenerateSeriesFeed(ctx context.Context, seriesID string, limit int) ([]byte, error) {
	series, err := s.getSeries(ctx, seriesID)
	if err != nil {
		return nil, err
	}
	if series == nil {
		return nil, fmt.Errorf("serie nao encontrada")
	}

	chapters, err := s.getPublishedChaptersForSeries(ctx, seriesID, limit)
	if err != nil {
		return nil, err
	}

	items := make([]RSSItem, 0, len(chapters))
	for _, ch := range chapters {
		cleanTitle := cleanChapterTitle(ch.Title)
		items = append(items, RSSItem{
			Title:       fmt.Sprintf("Capítulo %.0f%s", ch.Number, titleSuffix(cleanTitle)),
			Link:        s.publicURL + "/manga/" + series.Slug + "/capitulos/" + fmt.Sprintf("%.0f", ch.Number),
			Description: buildChapterDescription(series.Title, ch.Number, ch.Title),
			PubDate:     ch.PublicAt.Format(time.RFC1123Z),
			GUID:        s.publicURL + "/chapter/" + ch.ID,
		})
	}

	channel := RSSChannel{
		Title:       series.Title + " - MangaShelf",
		Link:        s.publicURL + "/manga/" + series.Slug,
		Description: series.Synopsis,
		Language:    "pt-BR",
		LastBuild:   time.Now().Format(time.RFC1123Z),
		Items:       items,
	}

	rss := RSS{
		Version: "2.0",
		Channel: channel,
	}

	return xml.MarshalIndent(rss, "", "  ")
}

func (s *RSSService) GenerateAllFeed(ctx context.Context, limit int) ([]byte, error) {
	chapters, err := s.getLatestPublishedChapters(ctx, limit)
	if err != nil {
		return nil, err
	}

	items := make([]RSSItem, 0, len(chapters))
	for _, ch := range chapters {
		series, _ := s.getSeries(ctx, ch.SeriesID)
		seriesTitle := "MangaShelf"
		seriesSlug := ""
		if series != nil {
			seriesTitle = series.Title
			seriesSlug = series.Slug
		}
		cleanTitle := cleanChapterTitle(ch.Title)

		items = append(items, RSSItem{
			Title:       fmt.Sprintf("%s - Capítulo %.0f%s", seriesTitle, ch.Number, titleSuffix(cleanTitle)),
			Link:        s.publicURL + "/manga/" + seriesSlug + "/capitulos/" + fmt.Sprintf("%.0f", ch.Number),
			Description: buildChapterDescription(seriesTitle, ch.Number, ch.Title),
			PubDate:     ch.PublicAt.Format(time.RFC1123Z),
			GUID:        s.publicURL + "/chapter/" + ch.ID,
		})
	}

	channel := RSSChannel{
		Title:       "MangaShelf - Últimos Capítulos",
		Link:        s.publicURL,
		Description: "Feed com os últimos capítulos publicados no MangaShelf",
		Language:    "pt-BR",
		LastBuild:   time.Now().Format(time.RFC1123Z),
		Items:       items,
	}

	rss := RSS{
		Version: "2.0",
		Channel: channel,
	}

	return xml.MarshalIndent(rss, "", "  ")
}

func (s *RSSService) getSeries(ctx context.Context, id string) (*Series, error) {
	row := s.db.QueryRowContext(ctx, `
		SELECT id, title, slug, synopsis FROM series WHERE id=$1 AND publication_status='published' AND access='public'
	`, id)
	var series Series
	var synopsis sql.NullString
	err := row.Scan(&series.ID, &series.Title, &series.Slug, &synopsis)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if synopsis.Valid {
		series.Synopsis = synopsis.String
	}
	return &series, nil
}

type chapterForRSS struct {
	ID        string
	SeriesID  string
	Number    float64
	Title     string
	PublicAt  time.Time
}

func (s *RSSService) getPublishedChaptersForSeries(ctx context.Context, seriesID string, limit int) ([]chapterForRSS, error) {
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, series_id, number, title, public_at
		FROM chapters
		WHERE series_id=$1 AND state='published' AND public_at IS NOT NULL
		ORDER BY public_at DESC
		LIMIT $2
	`, seriesID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []chapterForRSS
	for rows.Next() {
		var ch chapterForRSS
		var title sql.NullString
		var pubAt sql.NullTime
		if err := rows.Scan(&ch.ID, &ch.SeriesID, &ch.Number, &title, &pubAt); err != nil {
			return nil, err
		}
		if title.Valid {
			ch.Title = title.String
		}
		if pubAt.Valid {
			ch.PublicAt = pubAt.Time
		}
		out = append(out, ch)
	}
	return out, rows.Err()
}

func (s *RSSService) getLatestPublishedChapters(ctx context.Context, limit int) ([]chapterForRSS, error) {
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	rows, err := s.db.QueryContext(ctx, `
		SELECT c.id, c.series_id, c.number, c.title, c.public_at
		FROM chapters c
		JOIN series s ON s.id = c.series_id
		WHERE c.state='published' AND c.public_at IS NOT NULL
		  AND s.publication_status='published' AND s.access='public'
		ORDER BY c.public_at DESC
		LIMIT $1
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []chapterForRSS
	for rows.Next() {
		var ch chapterForRSS
		var title sql.NullString
		var pubAt sql.NullTime
		if err := rows.Scan(&ch.ID, &ch.SeriesID, &ch.Number, &title, &pubAt); err != nil {
			return nil, err
		}
		if title.Valid {
			ch.Title = title.String
		}
		if pubAt.Valid {
			ch.PublicAt = pubAt.Time
		}
		out = append(out, ch)
	}
	return out, rows.Err()
}

func titleSuffix(title string) string {
	t := strings.TrimSpace(title)
	if t == "" {
		return ""
	}
	return " - " + t
}

func buildChapterDescription(seriesTitle string, number float64, chapterTitle string) string {
	cleanTitle := cleanChapterTitle(chapterTitle)
	desc := fmt.Sprintf("Novo capítulo de %s: Capítulo %.0f", seriesTitle, number)
	if cleanTitle != "" {
		desc += " - " + cleanTitle
	}
	return desc
}

func cleanChapterTitle(title string) string {
	t := strings.TrimSpace(title)
	if t == "" {
		return ""
	}
	// Remove extensão de arquivo (.cbz, .zip, .rar, etc.) se presente no final
	t = strings.TrimSuffix(t, ".cbz")
	t = strings.TrimSuffix(t, ".zip")
	t = strings.TrimSuffix(t, ".rar")
	t = strings.TrimSuffix(t, ".7z")
	// Remove hash/ID após underscore final (ex: "Capítulo 13_a78687" -> "Capítulo 13")
	if idx := strings.LastIndex(t, "_"); idx != -1 {
		// Verifica se o que vem depois do _ parece um hash (alfanumérico, 6+ chars)
		suffix := t[idx+1:]
		if len(suffix) >= 6 && isAlphanumeric(suffix) {
			t = strings.TrimSpace(t[:idx])
		}
	}
	return t
}

func isAlphanumeric(s string) bool {
	for _, r := range s {
		if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9')) {
			return false
		}
	}
	return true
}