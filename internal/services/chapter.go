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

var ErrChapterNumberConflict = errors.New("numero de capitulo em conflito")

type Chapter struct {
	ID              string     `json:"id"`
	SeriesID        string     `json:"series_id"`
	SeriesTitle     string     `json:"series_title,omitempty"`
	Number          float64    `json:"number"`
	Title           string     `json:"title,omitempty"`
	State           string     `json:"state"`
	Access          string     `json:"access"`
	PublicAt        *time.Time `json:"public_at,omitempty"`
	ScheduledAt     *time.Time `json:"scheduled_at,omitempty"`
	GroupID         string     `json:"group_id,omitempty"`
	HasConflict     bool       `json:"has_conflict"`
	NumberAmbiguous bool       `json:"number_ambiguous"`
	CreatedAt       string     `json:"created_at"`
	UpdatedAt       string     `json:"updated_at"`
	IsNew           bool       `json:"is_new"`
	PageCount       int        `json:"page_count"`
}

type CreateChapterInput struct {
	SeriesID string  `json:"series_id"`
	Number   float64 `json:"number"`
	Title    string  `json:"title,omitempty"`
	State    string  `json:"state"`
	Access   string  `json:"access"`
	PublicAt *string `json:"public_at,omitempty"`
}

type UpdateChapterInput struct {
	Title    *string  `json:"title,omitempty"`
	Number   *float64 `json:"number,omitempty"`
	State    *string  `json:"state,omitempty"`
	Access   *string  `json:"access,omitempty"`
	PublicAt *string  `json:"public_at,omitempty"`
}

type ChapterService struct {
	db                   *sql.DB
	cache                ports.Cache
	st                   ports.MultipartStorage
	defaultAccess        string
	maxChaptersPerSeries int
}

func NewChapterService(db *sql.DB, cache ports.Cache, st ports.MultipartStorage, defaultAccess string, maxChaptersPerSeries int) *ChapterService {
	return &ChapterService{db: db, cache: cache, st: st, defaultAccess: defaultAccess, maxChaptersPerSeries: maxChaptersPerSeries}
}

// DB expõe a conexão para handlers que precisam consultar contagens/limites.
func (s *ChapterService) DB() *sql.DB { return s.db }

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
		in.State = "needs_review"
	}
	if in.Access == "" {
		in.Access = s.defaultAccess
		if in.Access == "" {
			in.Access = "public"
		}
	}
	// Limite maximo de capitulos por serie (0 = sem limite).
	if s.maxChaptersPerSeries > 0 && in.SeriesID != "" {
		var count int
		if err := s.db.QueryRowContext(ctx,
			"SELECT count(*) FROM chapters WHERE series_id=$1", in.SeriesID,
		).Scan(&count); err == nil && count >= s.maxChaptersPerSeries {
			return Chapter{}, errors.New("limite de capitulos por serie atingido")
		}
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
		"INSERT INTO chapters (series_id, number, title, state, access, public_at, has_conflict, number_ambiguous) VALUES ($1, $2, $3, $4, $5, $6, false, false) RETURNING id, series_id, number, title, state, access, public_at, has_conflict, number_ambiguous, created_at, updated_at",
		in.SeriesID, in.Number, in.Title, in.State, in.Access, publicAtInterface,
	).Scan(&id, &in.SeriesID, &in.Number, &in.Title, &in.State, &in.Access, &publicAtInterface, new(bool), new(bool), new(string), new(string))
	if err != nil {
		return Chapter{}, err
	}
	ch := Chapter{ID: id, SeriesID: in.SeriesID, Number: in.Number, Title: in.Title, State: in.State, Access: in.Access, HasConflict: false, NumberAmbiguous: false}
	if pubAt != nil {
		ch.PublicAt = pubAt
	}
	return ch, nil
}

func (s *ChapterService) List(ctx context.Context, seriesID string, publicOnly bool) ([]Chapter, error) {
	out, _, err := s.listInternal(ctx, seriesID, publicOnly, "", 0)
	return out, err
}

// ListPaged lista capítulos publicados com paginação por cursor
// (created_at DESC, id DESC). Retorna a próxima página e o cursor.
func (s *ChapterService) ListPaged(ctx context.Context, seriesID, cursor string, limit int) ([]Chapter, string, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	return s.listInternal(ctx, seriesID, true, cursor, limit)
}

func (s *ChapterService) listInternal(ctx context.Context, seriesID string, publicOnly bool, cursor string, limit int) ([]Chapter, string, error) {
	query := `		SELECT c.id, c.series_id, c.number, c.title, c.state, c.access, c.public_at, c.scheduled_at, c.has_conflict, c.number_ambiguous, c.created_at, c.updated_at, COALESCE((SELECT COUNT(*) FROM chapter_pages cp WHERE cp.chapter_id = c.id), 0) as page_count FROM chapters c`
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
	if limit > 0 {
		cursorTime, cursorID, hasCursor, err := ParseCursor(cursor)
		if err != nil {
			return nil, "", err
		}
		if hasCursor {
			conds = append(conds, fmt.Sprintf("(c.created_at, c.id) < ($%d, $%d)", len(args)+1, len(args)+2))
			args = append(args, cursorTime, cursorID)
		}
	}
	if len(conds) > 0 {
		query += " WHERE " + strings.Join(conds, " AND ")
	}
	if limit > 0 {
		query += fmt.Sprintf(" ORDER BY c.created_at DESC, c.id DESC LIMIT $%d", len(args)+1)
		args = append(args, limit+1)
	} else {
		query += " ORDER BY c.created_at DESC"
	}
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, "", err
	}
	defer rows.Close()
	var out []Chapter
	for rows.Next() {
		var ch Chapter
		var pubAt, schedAt sql.NullTime
		var hasConflict, numberAmbiguous sql.NullBool
		if err := rows.Scan(&ch.ID, &ch.SeriesID, &ch.Number, &ch.Title, &ch.State, &ch.Access, &pubAt, &schedAt, &hasConflict, &numberAmbiguous, &ch.CreatedAt, &ch.UpdatedAt, &ch.PageCount); err != nil {
			return nil, "", err
		}
		if pubAt.Valid {
			ch.PublicAt = &pubAt.Time
		}
		if schedAt.Valid {
			ch.ScheduledAt = &schedAt.Time
		}
		if hasConflict.Valid {
			ch.HasConflict = hasConflict.Bool
		}
		if numberAmbiguous.Valid {
			ch.NumberAmbiguous = numberAmbiguous.Bool
		}
		// Compute IsNew: chapter created in last 7 days
		if t, err := time.Parse(time.RFC3339, ch.CreatedAt); err == nil {
			ch.IsNew = time.Since(t) <= 7*24*time.Hour
		}
		out = append(out, ch)
	}
	if err := rows.Err(); err != nil {
		return nil, "", err
	}
	nextCursor := ""
	if limit > 0 && len(out) > limit {
		out = out[:limit]
		last := out[len(out)-1]
		if t, err := time.Parse(time.RFC3339Nano, last.CreatedAt); err == nil {
			nextCursor = EncodeCursor(t, last.ID)
		} else if t, err := time.Parse(time.RFC3339, last.CreatedAt); err == nil {
			nextCursor = EncodeCursor(t, last.ID)
		}
	}
	return out, nextCursor, nil
}

func (s *ChapterService) Get(ctx context.Context, id string) (Chapter, error) {
	var ch Chapter
	var pubAt, schedAt sql.NullTime
	var hasConflict, numberAmbiguous sql.NullBool
	err := s.db.QueryRowContext(ctx, `
		SELECT c.id, c.series_id, c.number, c.title, c.state, c.access, c.public_at, c.scheduled_at, c.has_conflict, c.number_ambiguous, s.group_id, c.created_at, c.updated_at
		FROM chapters c
		JOIN series s ON s.id = c.series_id
		WHERE c.id=$1
	`, id).Scan(&ch.ID, &ch.SeriesID, &ch.Number, &ch.Title, &ch.State, &ch.Access, &pubAt, &schedAt, &hasConflict, &numberAmbiguous, &ch.GroupID, &ch.CreatedAt, &ch.UpdatedAt)
	if err != nil {
		return Chapter{}, err
	}
	if pubAt.Valid {
		ch.PublicAt = &pubAt.Time
	}
	if schedAt.Valid {
		ch.ScheduledAt = &schedAt.Time
	}
	if hasConflict.Valid {
		ch.HasConflict = hasConflict.Bool
	}
	if numberAmbiguous.Valid {
		ch.NumberAmbiguous = numberAmbiguous.Bool
	}
	// Compute IsNew: chapter created in last 7 days
	if t, err := time.Parse(time.RFC3339, ch.CreatedAt); err == nil {
		ch.IsNew = time.Since(t) <= 7*24*time.Hour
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
			return Chapter{}, ErrChapterNumberConflict
		} else if err != sql.ErrNoRows {
			return Chapter{}, fmt.Errorf("falha ao verificar nÃºmero duplicado: %w", err)
		}
		ch.Number = *in.Number
		ch.NumberAmbiguous = false
		ch.HasConflict = false
	}

	var pubAtInterface any
	if ch.PublicAt != nil {
		pubAtInterface = *ch.PublicAt
	}
	_, err = s.db.ExecContext(ctx, "UPDATE chapters SET title=$1, number=$2, state=$3, access=$4, public_at=$5, has_conflict=$6, number_ambiguous=$7, updated_at=now() WHERE id=$8", ch.Title, ch.Number, ch.State, ch.Access, pubAtInterface, ch.HasConflict, ch.NumberAmbiguous, id)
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

// Publish passa um capitulo de needs_review/draft/scheduled para published dentro de uma transacao,
// atualizando o updated_at da serie e invalidando o cache. As imagens ja estao
// no caminho final, nao ha copia de storage.
// Bloqueia publicação se has_conflict=true ou number_ambiguous=true.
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
	var hasConflict, numberAmbiguous sql.NullBool
	err = tx.QueryRowContext(ctx, `
		SELECT c.id, c.series_id, c.number::text, c.title, c.state, c.access, c.public_at, c.has_conflict, c.number_ambiguous, c.created_at, c.updated_at
		FROM chapters c WHERE c.id=$1 FOR UPDATE`, id).
		Scan(&ch.ID, &ch.SeriesID, &number, &ch.Title, &ch.State, &ch.Access, &pubAt, &hasConflict, &numberAmbiguous, &ch.CreatedAt, &ch.UpdatedAt)
	if err == sql.ErrNoRows {
		return Chapter{}, fmt.Errorf("capitulo nao encontrado: %s", id)
	}
	if err != nil {
		return Chapter{}, err
	}
	if n, err := strconv.Atoi(number.String); err == nil {
		ch.Number = float64(n)
	}
	seriesID = ch.SeriesID
	if hasConflict.Valid {
		ch.HasConflict = hasConflict.Bool
	}
	if numberAmbiguous.Valid {
		ch.NumberAmbiguous = numberAmbiguous.Bool
	}

	// Bloquear publicação se houver conflito ou ambiguidade
	if ch.HasConflict {
		return Chapter{}, fmt.Errorf("não é possível publicar: capítulo tem conflito de numeração (has_conflict=true). Resolva o conflito antes de publicar")
	}
	if ch.NumberAmbiguous {
		return Chapter{}, fmt.Errorf("não é possível publicar: número do capítulo é ambíguo (number_ambiguous=true). Revise o número antes de publicar")
	}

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
// Capítulos com has_conflict=true ou number_ambiguous=true são pulados (não publicados)
// e reportados na lista de retorno.
// Retorna (publicados, pulados, erro). Se houver erro de transação, rollback total.
func (s *ChapterService) PublishBatch(ctx context.Context, batchID string) ([]Chapter, []Chapter, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, nil, err
	}
	defer tx.Rollback()

	type chapterRef struct {
		id              string
		seriesID        string
		state           string
		hasConflict     bool
		numberAmbiguous bool
	}
	rows, err := tx.QueryContext(ctx, `
		SELECT c.id, c.series_id, c.state, c.has_conflict, c.number_ambiguous
		FROM chapters c
		JOIN upload_items ui ON ui.id = c.upload_item_id
		WHERE ui.batch_id = $1
		FOR UPDATE`, batchID)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	var refs []chapterRef
	var skipped []chapterRef
	seriesSet := make(map[string]bool)
	for rows.Next() {
		var ref chapterRef
		if err := rows.Scan(&ref.id, &ref.seriesID, &ref.state, &ref.hasConflict, &ref.numberAmbiguous); err != nil {
			return nil, nil, err
		}
		// Pular capítulos com conflito ou ambiguidade
		if ref.hasConflict || ref.numberAmbiguous {
			skipped = append(skipped, ref)
			continue
		}
		refs = append(refs, ref)
		seriesSet[ref.seriesID] = true
	}
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}

	for _, ref := range refs {
		if !uploadstate.CanTransitionChapter(uploadstate.ChapterState(ref.state), uploadstate.ChapterPublished) {
			return nil, nil, fmt.Errorf("capitulo %s nao esta pronto para publicacao: %s", ref.id, ref.state)
		}
	}

	now := time.Now()
	for _, ref := range refs {
		if _, err = tx.ExecContext(ctx, `UPDATE chapters SET state=$1, public_at=$2, updated_at=$2 WHERE id=$3`,
			uploadstate.ChapterPublished, now, ref.id); err != nil {
			return nil, nil, err
		}
	}
	for seriesID := range seriesSet {
		if _, err = tx.ExecContext(ctx, `UPDATE series SET updated_at=$1 WHERE id=$2`, now, seriesID); err != nil {
			return nil, nil, err
		}
	}
	if err = tx.Commit(); err != nil {
		return nil, nil, err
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

	skippedOut := make([]Chapter, 0, len(skipped))
	for _, ref := range skipped {
		skippedOut = append(skippedOut, Chapter{
			ID:              ref.id,
			SeriesID:        ref.seriesID,
			State:           ref.state,
			HasConflict:     ref.hasConflict,
			NumberAmbiguous: ref.numberAmbiguous,
			CreatedAt:       now.Format(time.RFC3339),
			UpdatedAt:       now.Format(time.RFC3339),
		})
	}

	for seriesID := range seriesSet {
		s.invalidateCache(ctx, seriesID, "")
	}
	for _, ref := range refs {
		s.invalidateCache(ctx, ref.seriesID, ref.id)
	}
	for _, ref := range skipped {
		s.invalidateCache(ctx, ref.seriesID, ref.id)
	}
	return out, skippedOut, nil
}

// Unpublish passa um capitulo de published de volta para draft (reversao editorial).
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
	var hasConflict, numberAmbiguous sql.NullBool
	err = tx.QueryRowContext(ctx, `
		SELECT c.id, c.series_id, c.number::text, c.title, c.state, c.access, c.public_at, c.has_conflict, c.number_ambiguous, c.created_at, c.updated_at
		FROM chapters c WHERE c.id=$1 FOR UPDATE`, id).
		Scan(&ch.ID, &ch.SeriesID, &number, &ch.Title, &ch.State, &ch.Access, &pubAt, &hasConflict, &numberAmbiguous, &ch.CreatedAt, &ch.UpdatedAt)
	if err == sql.ErrNoRows {
		return Chapter{}, fmt.Errorf("capitulo nao encontrado: %s", id)
	}
	if err != nil {
		return Chapter{}, err
	}
	if n, err := strconv.Atoi(number.String); err == nil {
		ch.Number = float64(n)
	}
	seriesID = ch.SeriesID
	if hasConflict.Valid {
		ch.HasConflict = hasConflict.Bool
	}
	if numberAmbiguous.Valid {
		ch.NumberAmbiguous = numberAmbiguous.Bool
	}

	if ch.State != string(uploadstate.ChapterPublished) {
		return Chapter{}, fmt.Errorf("apenas capitulos publicados podem ser despublicados: %s", ch.State)
	}

	if !uploadstate.CanTransitionChapter(uploadstate.ChapterState(ch.State), uploadstate.ChapterDraft) {
		return Chapter{}, fmt.Errorf("transicao invalida %s -> draft", ch.State)
	}

	now := time.Now()
	if _, err = tx.ExecContext(ctx, `UPDATE chapters SET state=$1, public_at=NULL, updated_at=$1 WHERE id=$2`, uploadstate.ChapterDraft, now, id); err != nil {
		return Chapter{}, err
	}
	if _, err = tx.ExecContext(ctx, `UPDATE series SET updated_at=$1 WHERE id=$2`, now, seriesID); err != nil {
		return Chapter{}, err
	}
	if err = tx.Commit(); err != nil {
		return Chapter{}, err
	}

	ch.State = string(uploadstate.ChapterDraft)
	ch.PublicAt = nil
	s.invalidateCache(ctx, seriesID, id)
	return ch, nil
}

// Schedule agenda um capítulo para publicação automática em scheduledAt.
// O capítulo passa para o estado "scheduled" e o worker o publica quando o horário chegar.
func (s *ChapterService) Schedule(ctx context.Context, id string, scheduledAt time.Time) (Chapter, error) {
	if scheduledAt.Before(time.Now()) {
		return Chapter{}, fmt.Errorf("horario de agendamento deve ser no futuro")
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Chapter{}, err
	}
	defer tx.Rollback()

	var ch Chapter
	var pubAt, schedAt sql.NullTime
	var number sql.NullString
	var seriesID string
	var hasConflict, numberAmbiguous sql.NullBool
	err = tx.QueryRowContext(ctx, `
		SELECT c.id, c.series_id, c.number::text, c.title, c.state, c.access, c.public_at, c.scheduled_at, c.has_conflict, c.number_ambiguous, c.created_at, c.updated_at
		FROM chapters c WHERE c.id=$1 FOR UPDATE`, id).
		Scan(&ch.ID, &ch.SeriesID, &number, &ch.Title, &ch.State, &ch.Access, &pubAt, &schedAt, &hasConflict, &numberAmbiguous, &ch.CreatedAt, &ch.UpdatedAt)
	if err == sql.ErrNoRows {
		return Chapter{}, fmt.Errorf("capitulo nao encontrado: %s", id)
	}
	if err != nil {
		return Chapter{}, err
	}
	if n, err := strconv.Atoi(number.String); err == nil {
		ch.Number = float64(n)
	}
	seriesID = ch.SeriesID
	if hasConflict.Valid {
		ch.HasConflict = hasConflict.Bool
	}
	if numberAmbiguous.Valid {
		ch.NumberAmbiguous = numberAmbiguous.Bool
	}

	if !uploadstate.CanTransitionChapter(uploadstate.ChapterState(ch.State), uploadstate.ChapterScheduled) {
		return Chapter{}, fmt.Errorf("transicao invalida %s -> scheduled", ch.State)
	}
	if ch.HasConflict || ch.NumberAmbiguous {
		return Chapter{}, fmt.Errorf("não é possível agendar: resolva o conflito de numeração antes")
	}

	now := time.Now()
	if _, err = tx.ExecContext(ctx, `UPDATE chapters SET state=$1, scheduled_at=$2, updated_at=$3 WHERE id=$4`,
		uploadstate.ChapterScheduled, scheduledAt, now, id); err != nil {
		return Chapter{}, err
	}
	if _, err = tx.ExecContext(ctx, `UPDATE series SET updated_at=$1 WHERE id=$2`, now, seriesID); err != nil {
		return Chapter{}, err
	}
	if err = tx.Commit(); err != nil {
		return Chapter{}, err
	}

	ch.State = string(uploadstate.ChapterScheduled)
	ch.ScheduledAt = &scheduledAt
	s.invalidateCache(ctx, seriesID, id)
	return ch, nil
}

// PublishScheduled publica todos os capítulos agendados cujo horário já chegou.
// Chamado periodicamente pelo worker/scheduler. Retorna os capítulos publicados.
func (s *ChapterService) PublishScheduled(ctx context.Context) ([]Chapter, error) {
	now := time.Now()
	rows, err := s.db.QueryContext(ctx, `
		SELECT c.id, c.series_id, c.number, c.title, c.state, c.access, c.public_at, c.scheduled_at, c.has_conflict, c.number_ambiguous, c.created_at, c.updated_at
		FROM chapters c
		WHERE c.state=$1 AND c.scheduled_at IS NOT NULL AND c.scheduled_at <= $2
		FOR UPDATE`, uploadstate.ChapterScheduled, now)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	type ref struct {
		id              string
		seriesID        string
		hasConflict     bool
		numberAmbiguous bool
	}
	var refs []ref
	seriesSet := make(map[string]bool)
	for rows.Next() {
		var ch Chapter
		var pubAt, schedAt sql.NullTime
		var hasConflict, numberAmbiguous sql.NullBool
		if err := rows.Scan(&ch.ID, &ch.SeriesID, &ch.Number, &ch.Title, &ch.State, &ch.Access, &pubAt, &schedAt, &hasConflict, &numberAmbiguous, &ch.CreatedAt, &ch.UpdatedAt); err != nil {
			return nil, err
		}
		if hasConflict.Valid && hasConflict.Bool {
			continue
		}
		if numberAmbiguous.Valid && numberAmbiguous.Bool {
			continue
		}
		refs = append(refs, ref{id: ch.ID, seriesID: ch.SeriesID})
		seriesSet[ch.SeriesID] = true
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rows.Close()

	if len(refs) == 0 {
		return nil, nil
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	for _, r := range refs {
		if _, err = tx.ExecContext(ctx, `UPDATE chapters SET state=$1, public_at=$2, scheduled_at=NULL, updated_at=$2 WHERE id=$3`,
			uploadstate.ChapterPublished, now, r.id); err != nil {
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
	for _, r := range refs {
		out = append(out, Chapter{
			ID:        r.id,
			SeriesID:  r.seriesID,
			State:     string(uploadstate.ChapterPublished),
			PublicAt:  &now,
			CreatedAt: now.Format(time.RFC3339),
			UpdatedAt: now.Format(time.RFC3339),
		})
		s.invalidateCache(ctx, r.seriesID, r.id)
	}
	for seriesID := range seriesSet {
		s.invalidateCache(ctx, seriesID, "")
	}
	return out, nil
}

func (s *ChapterService) invalidateCache(ctx context.Context, seriesID, chapterID string) {
	keys := []string{"series:list:public", "home:series", "series:detail:" + seriesID}
	if chapterID != "" {
		keys = append(keys, "chapter:"+chapterID)
	}
	for _, k := range keys {
		_ = s.cache.Delete(ctx, k)
	}
}

func (s *ChapterService) LookupBySeriesAndNumber(ctx context.Context, seriesSlug string, numberStr string) (Chapter, error) {
	if seriesSlug == "" {
		return Chapter{}, errors.New("series_slug e obrigatorio")
	}
	if numberStr == "" {
		return Chapter{}, errors.New("number e obrigatorio")
	}
	var ch Chapter
	var pubAt, schedAt sql.NullTime
	var hasConflict, numberAmbiguous sql.NullBool
	err := s.db.QueryRowContext(ctx,
		`SELECT c.id, c.series_id, c.number, c.title, c.state, c.access, c.public_at, c.scheduled_at, c.has_conflict, c.number_ambiguous, c.created_at, c.updated_at
		 FROM chapters c
		 JOIN series s ON s.id = c.series_id
		 WHERE s.slug=$1 AND c.number=$2::numeric`,
		seriesSlug, numberStr,
	).Scan(&ch.ID, &ch.SeriesID, &ch.Number, &ch.Title, &ch.State, &ch.Access, &pubAt, &schedAt, &hasConflict, &numberAmbiguous, new(string), new(string))
	if err != nil {
		return Chapter{}, err
	}
	if pubAt.Valid {
		ch.PublicAt = &pubAt.Time
	}
	if schedAt.Valid {
		ch.ScheduledAt = &schedAt.Time
	}
	if hasConflict.Valid {
		ch.HasConflict = hasConflict.Bool
	}
	if numberAmbiguous.Valid {
		ch.NumberAmbiguous = numberAmbiguous.Bool
	}
	return ch, nil
}

// ListAdmin lista capitulos para moderacao com paginacao por cursor e offset.
func (s *ChapterService) ListAdmin(ctx context.Context, seriesID, state, cursor string, limit, offset int) ([]Chapter, string, int, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}

	cursorTime, cursorID, hasCursor, err := ParseCursor(cursor)
	if err != nil {
		return nil, "", 0, err
	}

	// build where
	conds := []string{}
	args := []any{}
	n := 1
	if seriesID != "" {
		conds = append(conds, "c.series_id=$"+itoa(n))
		args = append(args, seriesID)
		n++
	}
	if state != "" && state != "all" {
		conds = append(conds, "c.state=$"+itoa(n))
		args = append(args, state)
		n++
	}
	where := ""
	if len(conds) > 0 {
		where = " WHERE " + strings.Join(conds, " AND ")
	}

	var total int
	countQ := "SELECT COUNT(*) FROM chapters c" + where
	if err := s.db.QueryRowContext(ctx, countQ, args...).Scan(&total); err != nil {
		return nil, "", 0, err
	}

	// cursor condition
	if hasCursor {
		cn := " AND (c.created_at, c.id) < ($" + itoa(n) + ", $" + itoa(n+1) + ")"
		if where == "" {
			where = " WHERE " + strings.TrimPrefix(cn, " AND ")
		} else {
			where += cn
		}
		args = append(args, cursorTime, cursorID)
		n += 2
	}

	query := `SELECT c.id, c.series_id, COALESCE(s.title,''), c.number::text, c.title, c.state, c.access, c.public_at, c.scheduled_at, c.has_conflict, c.number_ambiguous, c.created_at, c.updated_at
		FROM chapters c LEFT JOIN series s ON s.id = c.series_id` + where + `
		ORDER BY c.created_at DESC, c.id DESC`
	if !hasCursor && offset > 0 {
		query += " OFFSET $" + itoa(n)
		args = append(args, offset)
		n++
	}
	query += " LIMIT $" + itoa(n)
	args = append(args, limit+1)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, "", 0, err
	}
	defer rows.Close()

	var out []Chapter
	for rows.Next() {
		var ch Chapter
		var pubAt, schedAt sql.NullTime
		var hasConflict, numberAmbiguous sql.NullBool
		var numStr string
		var title sql.NullString
		if err := rows.Scan(&ch.ID, &ch.SeriesID, &ch.SeriesTitle, &numStr, &title, &ch.State, &ch.Access, &pubAt, &schedAt, &hasConflict, &numberAmbiguous, &ch.CreatedAt, &ch.UpdatedAt); err != nil {
			return nil, "", 0, err
		}
		if n, err := strconv.ParseFloat(numStr, 64); err == nil {
			ch.Number = n
		}
		if title.Valid {
			ch.Title = title.String
		}
		if pubAt.Valid {
			ch.PublicAt = &pubAt.Time
		}
		if schedAt.Valid {
			ch.ScheduledAt = &schedAt.Time
		}
		if hasConflict.Valid {
			ch.HasConflict = hasConflict.Bool
		}
		if numberAmbiguous.Valid {
			ch.NumberAmbiguous = numberAmbiguous.Bool
		}
		out = append(out, ch)
	}
	if err := rows.Err(); err != nil {
		return nil, "", 0, err
	}

	nextCursor := ""
	if len(out) > limit {
		out = out[:limit]
		last := out[len(out)-1]
		t, _ := time.Parse(time.RFC3339, last.CreatedAt)
		if t.IsZero() {
			t, _ = time.Parse(time.RFC3339Nano, last.CreatedAt)
		}
		nextCursor = EncodeCursor(t, last.ID)
	}
	if out == nil {
		out = []Chapter{}
	}
	return out, nextCursor, total, nil
}
