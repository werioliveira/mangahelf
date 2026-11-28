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
	"github.com/mangashelf/mangashelf/internal/uploadstate"
)

type Chapter struct {
	ID        string    `json:"id"`
	SeriesID  string    `json:"series_id"`
	Number    int       `json:"number"`
	Title     string    `json:"title,omitempty"`
	State     string    `json:"state"`
	Access    string    `json:"access"`
	PublicAt  *time.Time `json:"public_at,omitempty"`
	GroupID   string    `json:"group_id,omitempty"`
	CreatedAt string    `json:"created_at"`
	UpdatedAt string    `json:"updated_at"`
}

type CreateChapterInput struct {
	SeriesID string  `json:"series_id"`
	Number   int     `json:"number"`
	Title    string  `json:"title,omitempty"`
	State    string  `json:"state"`
	Access   string  `json:"access"`
	PublicAt *string `json:"public_at,omitempty"`
}

type UpdateChapterInput struct {
	Title    *string `json:"title,omitempty"`
	Number   *int    `json:"number,omitempty"`
	State    *string `json:"state,omitempty"`
	Access   *string `json:"access,omitempty"`
	PublicAt *string `json:"public_at,omitempty"`
}

type ChapterService struct {
	db  *sql.DB
	cache ports.Cache
	st  ports.MultipartStorage
}

func NewChapterService(db *sql.DB, cache ports.Cache, st ports.MultipartStorage) *ChapterService {
	return &ChapterService{db: db, cache: cache, st: st}
}

func parseTimePtr(s *string) (*time.Time, error) {
	if s == nil || *s == "" {
		return nil, nil
	}
	t, err := time.Parse(time.RFC3339, *s)
	if err != nil {
		return nil, err
	}
	return &t, nil
}

func (s *ChapterService) Create(ctx context.Context, in CreateChapterInput) (Chapter, error) {
	if in.SeriesID == "" {
		return Chapter{}, errors.New("series_id e obrigatorio")
	}
	if in.Number <= 0 {
		return Chapter{}, errors.New("numero deve ser maior que zero")
	}
	if in.State == "" {
		in.State = "draft"
	}
	if in.Access == "" {
		in.Access = "public"
	}
	var pubAt *time.Time
	if in.PublicAt != nil && *in.PublicAt != "" {
		pt, err := parseTimePtr(in.PublicAt)
		if err != nil {
			return Chapter{}, fmt.Errorf("public_at invalido: %w", err)
		}
		pubAt = pt
	}
	var id string
	var publicAtInterface any = pubAt
	err := s.db.QueryRowContext(ctx,
		"INSERT INTO chapters (series_id, number, title, state, access, public_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, series_id, number::int, title, state, access, public_at, created_at, updated_at",
		in.SeriesID, in.Number, in.Title, in.State, in.Access, publicAtInterface,
	).Scan(&id, &in.SeriesID, &in.Number, &in.Title, &in.State, &in.Access, &publicAtInterface, new(string), new(string))
	if err != nil {
		return Chapter{}, err
	}
	ch := Chapter{ID: id, SeriesID: in.SeriesID, Number: in.Number, Title: in.Title, State: in.State, Access: in.Access}
	if pubAt != nil {
		ch.PublicAt = pubAt
	}
	return ch, nil
}

func (s *ChapterService) List(ctx context.Context, seriesID string, publicOnly bool) ([]Chapter, error) {
	query := `		SELECT c.id, c.series_id, c.number::int, c.title, c.state, c.access, c.public_at, c.created_at, c.updated_at FROM chapters c`
	args := []any{}
	conds := []string{}
	if seriesID != "" {
		conds = append(conds, fmt.Sprintf("c.series_id=$%d", len(args)+1))
		args = append(args, seriesID)
	}
	if publicOnly {
		conds = append(conds, fmt.Sprintf("c.state=$%d", len(args)+1))
		args = append(args, "published")
	}
	if len(conds) > 0 {
		query += " WHERE " + strings.Join(conds, " AND ")
	}
	query += " ORDER BY c.created_at DESC"
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Chapter
	for rows.Next() {
		var ch Chapter
		var pubAt sql.NullTime
		if err := rows.Scan(&ch.ID, &ch.SeriesID, &ch.Number, &ch.Title, &ch.State, &ch.Access, &pubAt, &ch.CreatedAt, &ch.UpdatedAt); err != nil {
			return nil, err
		}
		if pubAt.Valid {
			ch.PublicAt = &pubAt.Time
		}
		out = append(out, ch)
	}
	return out, rows.Err()
}

func (s *ChapterService) Get(ctx context.Context, id string) (Chapter, error) {
	var ch Chapter
	var pubAt sql.NullTime
	err := s.db.QueryRowContext(ctx, `
		SELECT c.id, c.series_id, c.number::int, c.title, c.state, c.access, c.public_at, s.group_id, c.created_at, c.updated_at
		FROM chapters c
		JOIN series s ON s.id = c.series_id
		WHERE c.id=$1
	`, id).Scan(&ch.ID, &ch.SeriesID, &ch.Number, &ch.Title, &ch.State, &ch.Access, &pubAt, &ch.GroupID, &ch.CreatedAt, &ch.UpdatedAt)
	if err != nil {
		return Chapter{}, err
	}
	if pubAt.Valid {
		ch.PublicAt = &pubAt.Time
	}
	return ch, nil
}

func (s *ChapterService) Update(ctx context.Context, id string, in UpdateChapterInput) (Chapter, error) {
	ch, err := s.Get(ctx, id)
	if err != nil {
		return Chapter{}, err
	}
	if in.Title != nil {
		ch.Title = *in.Title
	}
	if in.State != nil {
		ch.State = *in.State
	}
	if in.Access != nil {
		ch.Access = *in.Access
		if *in.Access == "early" && ch.PublicAt == nil {
			t := time.Now().Add(1 * time.Hour)
			ch.PublicAt = &t
		}
	}
	if in.PublicAt != nil {
		pt, err := parseTimePtr(in.PublicAt)
		if err != nil {
			return Chapter{}, fmt.Errorf("public_at invalido: %w", err)
		}
		ch.PublicAt = pt
	}
	if in.Number != nil && *in.Number != ch.Number {
		if *in.Number <= 0 {
			return Chapter{}, fmt.Errorf("numero do capitulo deve ser maior que zero")
		}
		// Verifica se o novo número já existe nesta série
		var existingID string
		err := s.db.QueryRowContext(ctx, `SELECT id FROM chapters WHERE series_id=$1 AND number=$2 AND id<>$3`, ch.SeriesID, *in.Number, ch.ID).Scan(&existingID)
		if err == nil {
			// Número já existe: renumera o capítulo existente para o próximo livre
			nextFree, err := s.nextFreeChapterNumber(ctx, ch.SeriesID, *in.Number+1)
			if err != nil {
				return Chapter{}, fmt.Errorf("falha ao encontrar número livre: %w", err)
			}
			_, err = s.db.ExecContext(ctx, `UPDATE chapters SET number=$1 WHERE id=$2`, nextFree, existingID)
			if err != nil {
				return Chapter{}, fmt.Errorf("falha ao renumera capítulo existente: %w", err)
			}
		} else if err != sql.ErrNoRows {
			return Chapter{}, fmt.Errorf("falha ao verificar número duplicado: %w", err)
		}
		ch.Number = *in.Number
	}

	var pubAtInterface any
	if ch.PublicAt != nil {
		pubAtInterface = *ch.PublicAt
	}
	_, err = s.db.ExecContext(ctx, "UPDATE chapters SET title=$1, number=$2, state=$3, access=$4, public_at=$5, updated_at=now() WHERE id=$6", ch.Title, ch.Number, ch.State, ch.Access, pubAtInterface, id)
	return ch, err
}

func (s *ChapterService) nextFreeChapterNumber(ctx context.Context, seriesID string, startFrom int) (int, error) {
	var max int
	err := s.db.QueryRowContext(ctx, `SELECT COALESCE(MAX(number), 0) FROM chapters WHERE series_id=$1 AND number>=$2`, seriesID, startFrom).Scan(&max)
	if err != nil {
		return 0, err
	}
	return max + 1, nil
}

func (s *ChapterService) Delete(ctx context.Context, id string) error {
	var seriesID string
	err := s.db.QueryRowContext(ctx, "SELECT series_id FROM chapters WHERE id=$1 FOR UPDATE", id).Scan(&seriesID)
	if err == sql.ErrNoRows {
		return fmt.Errorf("capitulo nao encontrado: %s", id)
	}
	if err != nil {
		return err
	}
	res, err := s.db.ExecContext(ctx, "DELETE FROM chapters WHERE id=$1", id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return fmt.Errorf("capitulo nao encontrado: %s", id)
	}
	if s.st != nil {
		prefix := "series/" + seriesID + "/chapters/" + id + "/"
		if err := s.st.DeletePrefix(ctx, prefix); err != nil {
			return err
		}
	}
	s.invalidateCache(ctx, seriesID, id)
	return nil
}

// Publish passa um capitulo de ready para published dentro de uma transacao,
// atualizando o updated_at da serie e invalidando o cache. As imagens ja estao
// no caminho final, nao ha copia de storage.
func (s *ChapterService) Publish(ctx context.Context, id string) (Chapter, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Chapter{}, err
	}
	defer tx.Rollback()

	var ch Chapter
	var pubAt sql.NullTime
	var number sql.NullString
	var seriesID string
	err = tx.QueryRowContext(ctx, `
		SELECT c.id, c.series_id, c.number::int::text, c.title, c.state, c.access, c.public_at, c.created_at, c.updated_at
		FROM chapters c WHERE c.id=$1 FOR UPDATE`, id).
		Scan(&ch.ID, &ch.SeriesID, &number, &ch.Title, &ch.State, &ch.Access, &pubAt, &ch.CreatedAt, &ch.UpdatedAt)
	if err == sql.ErrNoRows {
		return Chapter{}, fmt.Errorf("capitulo nao encontrado: %s", id)
	}
	if err != nil {
		return Chapter{}, err
	}
	if n, err := strconv.Atoi(number.String); err == nil {
		ch.Number = n
	}
	seriesID = ch.SeriesID

	if !uploadstate.CanTransitionChapter(uploadstate.ChapterState(ch.State), uploadstate.ChapterPublished) {
		return Chapter{}, fmt.Errorf("transicao invalida %s -> published", ch.State)
	}

	now := time.Now()
	if _, err = tx.ExecContext(ctx, `UPDATE chapters SET state=$1, public_at=$2, updated_at=$2 WHERE id=$3`,
		uploadstate.ChapterPublished, now, id); err != nil {
		return Chapter{}, err
	}
	if _, err = tx.ExecContext(ctx, `UPDATE series SET updated_at=$1 WHERE id=$2`, now, seriesID); err != nil {
		return Chapter{}, err
	}
	if err = tx.Commit(); err != nil {
		return Chapter{}, err
	}

	ch.State = string(uploadstate.ChapterPublished)
	ch.PublicAt = &now
	s.invalidateCache(ctx, seriesID, id)
	return ch, nil
}

// PublishBatch publica atomicamente todos os capítulos prontos de um lote.
// Ou todos saem para published ou nenhum (rollback em qualquer falha).
func (s *ChapterService) PublishBatch(ctx context.Context, batchID string) ([]Chapter, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	type chapterRef struct {
		id        string
		seriesID  string
		state     string
	}
	rows, err := tx.QueryContext(ctx, `
		SELECT c.id, c.series_id, c.state
		FROM chapters c
		JOIN upload_items ui ON ui.id = c.upload_item_id
		WHERE ui.batch_id = $1
		FOR UPDATE`, batchID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var refs []chapterRef
	seriesSet := make(map[string]bool)
	for rows.Next() {
		var ref chapterRef
		if err := rows.Scan(&ref.id, &ref.seriesID, &ref.state); err != nil {
			return nil, err
		}
		refs = append(refs, ref)
		seriesSet[ref.seriesID] = true
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	for _, ref := range refs {
		if !uploadstate.CanTransitionChapter(uploadstate.ChapterState(ref.state), uploadstate.ChapterPublished) {
			return nil, fmt.Errorf("capitulo %s nao esta pronto para publicacao: %s", ref.id, ref.state)
		}
	}

	now := time.Now()
	for _, ref := range refs {
		if _, err = tx.ExecContext(ctx, `UPDATE chapters SET state=$1, public_at=$2, updated_at=$2 WHERE id=$3 AND state=$4`,
			uploadstate.ChapterPublished, now, ref.id, uploadstate.ChapterReady); err != nil {
			return nil, err
		}
	}
	for seriesID := range seriesSet {
		if _, err = tx.ExecContext(ctx, `UPDATE series SET updated_at=$1 WHERE id=$2`, now, seriesID); err != nil {
			return nil, err
		}
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}

	out := make([]Chapter, 0, len(refs))
	for _, ref := range refs {
		out = append(out, Chapter{
			ID:        ref.id,
			SeriesID:  ref.seriesID,
			State:     string(uploadstate.ChapterPublished),
			PublicAt:  &now,
			CreatedAt: now.Format(time.RFC3339),
			UpdatedAt: now.Format(time.RFC3339),
		})
	}
	for seriesID := range seriesSet {
		s.invalidateCache(ctx, seriesID, "")
	}
	for _, ref := range refs {
		s.invalidateCache(ctx, ref.seriesID, ref.id)
	}
	return out, nil
}

// Unpublish passa um capitulo de published de volta para ready (reversao).
func (s *ChapterService) Unpublish(ctx context.Context, id string) (Chapter, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Chapter{}, err
	}
	defer tx.Rollback()

	var ch Chapter
	var pubAt sql.NullTime
	var number sql.NullString
	var seriesID string
	err = tx.QueryRowContext(ctx, `
		SELECT c.id, c.series_id, c.number::int::text, c.title, c.state, c.access, c.public_at, c.created_at, c.updated_at
		FROM chapters c WHERE c.id=$1 FOR UPDATE`, id).
		Scan(&ch.ID, &ch.SeriesID, &number, &ch.Title, &ch.State, &ch.Access, &pubAt, &ch.CreatedAt, &ch.UpdatedAt)
	if err == sql.ErrNoRows {
		return Chapter{}, fmt.Errorf("capitulo nao encontrado: %s", id)
	}
	if err != nil {
		return Chapter{}, err
	}
	if n, err := strconv.Atoi(number.String); err == nil {
		ch.Number = n
	}
	seriesID = ch.SeriesID

	if ch.State != string(uploadstate.ChapterPublished) {
		return Chapter{}, fmt.Errorf("apenas capitulos publicados podem ser despublicados: %s", ch.State)
	}

	now := time.Now()
	if _, err = tx.ExecContext(ctx, `UPDATE chapters SET state='ready', updated_at=$1 WHERE id=$2`, now, id); err != nil {
		return Chapter{}, err
	}
	if _, err = tx.ExecContext(ctx, `UPDATE series SET updated_at=$1 WHERE id=$2`, now, seriesID); err != nil {
		return Chapter{}, err
	}
	if err = tx.Commit(); err != nil {
		return Chapter{}, err
	}

	ch.State = string(uploadstate.ChapterReady)
	ch.PublicAt = nil
	s.invalidateCache(ctx, seriesID, id)
	return ch, nil
}

func (s *ChapterService) invalidateCache(ctx context.Context, seriesID, chapterID string) {
	if s.cache == nil {
		return
	}
	keys := []string{"series:list:public", "home:series", "series:detail:" + seriesID}
	if chapterID != "" {
		keys = append(keys, "chapter:"+chapterID)
	}
	for _, k := range keys {
		_ = s.cache.Delete(ctx, k)
	}
}

func (s *ChapterService) LookupBySeriesAndNumber(ctx context.Context, seriesSlug string, number int) (Chapter, error) {
	if seriesSlug == "" {
		return Chapter{}, errors.New("series_slug e obrigatorio")
	}
	if number <= 0 {
		return Chapter{}, errors.New("numero deve ser maior que zero")
	}
	var ch Chapter
	var pubAt sql.NullTime
	err := s.db.QueryRowContext(ctx,
		`SELECT c.id, c.series_id, c.number::int, c.title, c.state, c.access, c.public_at, c.created_at, c.updated_at
		 FROM chapters c
		 JOIN series s ON s.id = c.series_id
		 WHERE s.slug=$1 AND c.number=$2`,
		seriesSlug, number,
	).Scan(&ch.ID, &ch.SeriesID, &ch.Number, &ch.Title, &ch.State, &ch.Access, &pubAt, new(string), new(string))
	if err != nil {
		return Chapter{}, err
	}
	if pubAt.Valid {
		ch.PublicAt = &pubAt.Time
	}
	return ch, nil
}


