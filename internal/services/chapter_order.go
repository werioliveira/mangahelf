package services

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"time"
)

// ErrVersionConflict indica que a versão enviada no PUT de ordem não corresponde
// ao estado atual do capítulo (outro editor salvou entre o carregamento e o save).
var ErrVersionConflict = errors.New("conflito de versão: a ordem das páginas foi alterada por outra sessão")

// ErrChapterNotFound indica que o capítulo não existe.
var ErrChapterNotFound = errors.New("capitulo nao encontrado")

// ReviewPage é uma página de capítulo no formato consumido pela tela de revisão.
type ReviewPage struct {
	PageID     string `json:"page_id"`
	Position   int    `json:"position"`
	Width      int    `json:"width"`
	Height     int    `json:"height"`
	StorageKey string `json:"storage_key"`
	ThumbURL   string `json:"thumb_url"`
	URL        string `json:"url"`
}

// ChapterReview é um capítulo com páginas e avisos para a tela de revisão.
type ChapterReview struct {
	ID              string       `json:"id"`
	SeriesID        string       `json:"series_id"`
	Number          float64      `json:"number"`
	Title           string       `json:"title"`
	State           string       `json:"state"`
	Access          string       `json:"access"`
	Version         string       `json:"version"`
	PageCount       int          `json:"page_count"`
	Warnings        []string     `json:"warnings"`
	NeedsAttention  bool         `json:"needs_attention"`
	HasConflict     bool         `json:"has_conflict"`
	NumberAmbiguous bool         `json:"number_ambiguous"`
	Pages           []ReviewPage `json:"pages"`
}

// PageOrder é um item do corpo do PUT de reordenação.
type PageOrder struct {
	PageID   string `json:"page_id"`
	Position int    `json:"position"`
}

// ChapterOrderService implementa a camada de ordenação/revisão de capítulos.
// A ordem vive exclusivamente no banco (chapter_pages.page_number); reordenar
// nunca move arquivos no storage.
type ChapterOrderService struct {
	db       *sql.DB
	imgBase  string
	s3Bucket string
}

// NewChapterOrderService cria o serviço de ordenação.
func NewChapterOrderService(db *sql.DB) *ChapterOrderService {
	base := firstEnv("IMGPROXY_BASE_URL", "NEXT_PUBLIC_IMGPROXY_URL", "http://localhost:8081")
	bucket := firstEnv("S3_BUCKET", "S3_BUCKET_NAME", "mangashelf")
	return &ChapterOrderService{db: db, imgBase: base, s3Bucket: bucket}
}

func firstEnv(keys ...string) string {
	for _, k := range keys {
		if v := os.Getenv(k); v != "" {
			return v
		}
	}
	return ""
}

// imageURL monta uma URL imgproxy no mesmo formato usado pelo front (coverUrl).
func (s *ChapterOrderService) imageURL(storageKey string) string {
	if storageKey == "" {
		return ""
	}
	return fmt.Sprintf("%s/insecure/plain/s3://%s/%s", s.imgBase, s.s3Bucket, storageKey)
}

// ListForSeries lista os capítulos de uma série com páginas, versão e avisos.
func (s *ChapterOrderService) ListForSeries(ctx context.Context, seriesID string) ([]ChapterReview, error) {
	if seriesID == "" {
		return nil, errors.New("series_id obrigatorio")
	}

	rows, err := s.db.QueryContext(ctx, `
		SELECT c.id, c.series_id, c.number, c.title, c.state, c.access, c.updated_at, c.has_conflict, c.number_ambiguous
		FROM chapters c
		WHERE c.series_id=$1
		ORDER BY c.number ASC, c.created_at ASC`, seriesID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var chapters []ChapterReview
	for rows.Next() {
		var ch ChapterReview
		var updated time.Time
		if err := rows.Scan(&ch.ID, &ch.SeriesID, &ch.Number, &ch.Title, &ch.State, &ch.Access, &updated, &ch.HasConflict, &ch.NumberAmbiguous); err != nil {
			return nil, err
		}
		ch.Version = updated.UTC().Format(time.RFC3339Nano)
		ch.Warnings = []string{}
		ch.Pages = []ReviewPage{}
		chapters = append(chapters, ch)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	// Carrega todas as páginas da série num único round-trip.
	pagesByChapter := make(map[string][]ReviewPage)
	if len(chapters) > 0 {
		prs, err := s.db.QueryContext(ctx, `
			SELECT cp.chapter_id, cp.id, cp.page_number, cp.storage_key, cp.width, cp.height
			FROM chapter_pages cp
			JOIN chapters c ON c.id = cp.chapter_id
			WHERE c.series_id=$1
			ORDER BY cp.chapter_id, cp.page_number ASC`, seriesID)
		if err != nil {
			return nil, err
		}
		defer prs.Close()
		for prs.Next() {
			var chapterID string
			var rp ReviewPage
			var width, height sql.NullInt64
			if err := prs.Scan(&chapterID, &rp.PageID, &rp.Position, &rp.StorageKey, &width, &height); err != nil {
				return nil, err
			}
			rp.Width = int(width.Int64)
			rp.Height = int(height.Int64)
			rp.ThumbURL = s.imageURL(rp.StorageKey)
			rp.URL = s.imageURL(rp.StorageKey)
			pagesByChapter[chapterID] = append(pagesByChapter[chapterID], rp)
		}
		if err := prs.Err(); err != nil {
			return nil, err
		}
	}

	// Avisos: número repetido, capítulo sem páginas, lacuna de numeração, conflito.
	numberCount := make(map[float64]int)
	for _, ch := range chapters {
		numberCount[ch.Number]++
	}
	for i := range chapters {
		ch := &chapters[i]
		ch.Pages = pagesByChapter[ch.ID]
		if ch.Pages == nil {
			ch.Pages = []ReviewPage{}
		}
		ch.PageCount = len(ch.Pages)

		if numberCount[ch.Number] > 1 {
			ch.Warnings = append(ch.Warnings, fmt.Sprintf("O número %s está repetido", formatNumber(ch.Number)))
		}
		if ch.PageCount == 0 {
			ch.Warnings = append(ch.Warnings, "Capítulo sem páginas")
		}
		if ch.State == "conflict" {
			ch.Warnings = append(ch.Warnings, "Conflito de numeração com a série")
		}
		if i > 0 {
			prev := chapters[i-1]
			if isWhole(prev.Number) && isWhole(ch.Number) && ch.Number-prev.Number > 1 {
				ch.Warnings = append(ch.Warnings,
					fmt.Sprintf("Faltam capítulos entre %s e %s", formatNumber(prev.Number), formatNumber(ch.Number)))
			}
		}
		ch.NeedsAttention = len(ch.Warnings) > 0 || ch.HasConflict || ch.NumberAmbiguous
	}

	return chapters, nil
}

// ReorderPages reordena as páginas de um capítulo atomicamente numa transação.
// Páginas cujo page_id não consta em order são removidas (remoção definitiva).
// version é o updated_at anterior (string RFC3339Nano); vazio desativa o lock.
// Retorna a nova versão (updated_at) em caso de sucesso.
func (s *ChapterOrderService) ReorderPages(ctx context.Context, chapterID string, order []PageOrder, version string) (string, error) {
	if chapterID == "" {
		return "", errors.New("chapter_id obrigatorio")
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()

	var current time.Time
	err = tx.QueryRowContext(ctx, `SELECT updated_at FROM chapters WHERE id=$1 FOR UPDATE`, chapterID).Scan(&current)
	if err == sql.ErrNoRows {
		return "", ErrChapterNotFound
	}
	if err != nil {
		return "", err
	}
	if !versionMatches(version, current) {
		return "", ErrVersionConflict
	}

	// IDs válidos (páginas atuais do capítulo).
	valid := make(map[string]struct{})
	rows, err := tx.QueryContext(ctx, `SELECT id FROM chapter_pages WHERE chapter_id=$1`, chapterID)
	if err != nil {
		return "", err
	}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return "", err
		}
		valid[id] = struct{}{}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return "", err
	}

	if err := validatePageOrder(order, valid); err != nil {
		return "", err
	}

	// Remove páginas que não estão na lista final.
	kept := make(map[string]struct{}, len(order))
	for _, o := range order {
		kept[o.PageID] = struct{}{}
	}
	for id := range valid {
		if _, ok := kept[id]; ok {
			continue
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM chapter_pages WHERE id=$1 AND chapter_id=$2`, id, chapterID); err != nil {
			return "", err
		}
	}

	// Aplica as novas posições. O UNIQUE(chapter_id, page_number) é DEFERRABLE
	// INITIALLY DEFERRED (migration 0020), então a troca em lote é validada no commit.
	for _, o := range order {
		if _, err := tx.ExecContext(ctx,
			`UPDATE chapter_pages SET page_number=$1 WHERE id=$2 AND chapter_id=$3`,
			o.Position, o.PageID, chapterID); err != nil {
			return "", err
		}
	}

	var newVersion time.Time
	if err := tx.QueryRowContext(ctx,
		`UPDATE chapters SET updated_at=now() WHERE id=$1 RETURNING updated_at`, chapterID).Scan(&newVersion); err != nil {
		return "", err
	}

	if err := tx.Commit(); err != nil {
		return "", err
	}
	return newVersion.UTC().Format(time.RFC3339Nano), nil
}

// Renumber renumera em lote os capítulos de uma série cujo número está em [from, to],
// reatribuindo números sequenciais a partir de from, na ordem atual.
func (s *ChapterOrderService) Renumber(ctx context.Context, seriesID string, from, to float64) error {
	if seriesID == "" {
		return errors.New("series_id obrigatorio")
	}
	if from <= 0 || to <= 0 {
		return errors.New("faixa de numeração deve ser maior que zero")
	}
	if from > to {
		return errors.New("from nao pode ser maior que to")
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	rows, err := tx.QueryContext(ctx, `
		SELECT id FROM chapters
		WHERE series_id=$1 AND number >= $2 AND number <= $3
		ORDER BY number ASC, created_at ASC`, seriesID, from, to)
	if err != nil {
		return err
	}
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		ids = append(ids, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	if len(ids) == 0 {
		return nil
	}

	// Duas passadas: desloca para fora da faixa (evita colidir com UNIQUE(series_id,number),
	// que não é deferrable) e depois grava os números finais.
	const offset = 1000000
	if _, err := tx.ExecContext(ctx,
		`UPDATE chapters SET number = number + $1 WHERE series_id=$2 AND number >= $3 AND number <= $4`,
		offset, seriesID, from, to); err != nil {
		return err
	}
	for i, id := range ids {
		n := from + float64(i)
		if _, err := tx.ExecContext(ctx,
			`UPDATE chapters SET number=$1, updated_at=now() WHERE id=$2`, n, id); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// validatePageOrder valida a lista de ordenação: page_ids pertencem ao capítulo,
// não há duplicatas, e as posições são únicas e positivas.
func validatePageOrder(order []PageOrder, valid map[string]struct{}) error {
	seenID := make(map[string]struct{}, len(order))
	seenPos := make(map[int]struct{}, len(order))
	for _, o := range order {
		if o.PageID == "" {
			return errors.New("page_id vazio na ordem")
		}
		if _, ok := valid[o.PageID]; !ok {
			return fmt.Errorf("page_id %s nao pertence ao capitulo", o.PageID)
		}
		if _, dup := seenID[o.PageID]; dup {
			return fmt.Errorf("page_id duplicado na ordem: %s", o.PageID)
		}
		seenID[o.PageID] = struct{}{}

		if o.Position <= 0 {
			return fmt.Errorf("position invalida (deve ser > 0): %d", o.Position)
		}
		if _, dup := seenPos[o.Position]; dup {
			return fmt.Errorf("position duplicada na ordem: %d", o.Position)
		}
		seenPos[o.Position] = struct{}{}
	}
	return nil
}

// versionMatches compara a versão enviada (RFC3339Nano) com o updated_at atual.
// Versão vazia desativa o bloqueio otimista (retorna true).
func versionMatches(version string, current time.Time) bool {
	if version == "" {
		return true
	}
	vt, err := time.Parse(time.RFC3339Nano, version)
	if err != nil {
		return false
	}
	return vt.Equal(current.UTC())
}

func isWhole(f float64) bool {
	return f == float64(int64(f))
}

func formatNumber(f float64) string {
	if isWhole(f) {
		return fmt.Sprintf("%d", int64(f))
	}
	return fmt.Sprintf("%g", f)
}
