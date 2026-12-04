package services

import (
	"context"
	"database/sql"
	"errors"
	"strconv"
	"strings"
	"time"
)

// Report representa uma denúncia de conteúdo.
type Report struct {
	ID         string `json:"id"`
	ReporterID string `json:"reporter_id"`
	TargetType string `json:"target_type"`
	TargetID   string `json:"target_id"`
	Reason     string `json:"reason"`
	Status     string `json:"status"`
	CreatedAt  string `json:"created_at"`
	ResolvedAt string `json:"resolved_at,omitempty"`
	ResolvedBy string `json:"resolved_by,omitempty"`
}

// CreateReportInput input para criar uma denúncia.
type CreateReportInput struct {
	TargetType string `json:"target_type"`
	TargetID   string `json:"target_id"`
	Reason     string `json:"reason"`
}

var (
	ErrReportNotFound       = errors.New("denuncia nao encontrada")
	ErrReportDuplicate      = errors.New("voce ja denunciou este conteudo")
	ErrReportOwnContent     = errors.New("nao e possivel denunciar o proprio conteudo")
	ErrReportInvalidTarget  = errors.New("alvo de denuncia invalido (series|chapter|comment)")
	ErrReportTargetNotFound = errors.New("conteudo denunciado nao encontrado")
	ErrReportAlreadyHandled = errors.New("denuncia ja foi processada")
	ErrReportResolveOwn     = errors.New("admin nao pode processar a propria denuncia")
	ErrReportReasonRequired = errors.New("motivo obrigatorio")
)

func validReportTarget(t string) bool {
	return t == "comment"
}

// ReportService gerencia denúncias de conteúdo.
type ReportService struct {
	db *sql.DB
}

func NewReportService(db *sql.DB) *ReportService {
	return &ReportService{db: db}
}

// targetOwner returns the owner of the reported comment and whether it exists.
// The owner is the comment user_id. An empty owner with exists=true means the
// comment has no identifiable owner (e.g. author since deleted).
func (s *ReportService) targetOwner(ctx context.Context, targetType, targetID string) (owner string, exists bool, err error) {
	if targetType != "comment" {
		return "", false, ErrReportInvalidTarget
	}
	err = s.db.QueryRowContext(ctx, `SELECT user_id FROM chapter_comments WHERE id=$1`, targetID).Scan(&owner)
	if err == sql.ErrNoRows {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	return owner, true, nil
}

// CreateReport cria uma denúncia feita por um usuário autenticado.
func (s *ReportService) CreateReport(ctx context.Context, reporterID string, in CreateReportInput) (Report, error) {
	if reporterID == "" {
		return Report{}, errors.New("reporter obrigatorio")
	}
	if !validReportTarget(in.TargetType) {
		return Report{}, ErrReportInvalidTarget
	}
	if in.TargetID == "" {
		return Report{}, ErrReportInvalidTarget
	}
	if strings.TrimSpace(in.Reason) == "" {
		return Report{}, ErrReportReasonRequired
	}

	// reporter precisa existir e estar ativo
	var reporterActive bool
	if err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND status='active')`,
		reporterID,
	).Scan(&reporterActive); err != nil {
		return Report{}, err
	}
	if !reporterActive {
		return Report{}, errors.New("usuario nao encontrado")
	}

	owner, exists, err := s.targetOwner(ctx, in.TargetType, in.TargetID)
	if err != nil {
		return Report{}, err
	}
	if !exists {
		return Report{}, ErrReportTargetNotFound
	}
	if owner == reporterID {
		return Report{}, ErrReportOwnContent
	}

	var r Report
	var resolvedAt, resolvedBy sql.NullString
	err = s.db.QueryRowContext(ctx,
		`INSERT INTO reports (reporter_id, target_type, target_id, reason)
		 VALUES ($1, $2, $3, $4)
		 RETURNING id, reporter_id, target_type, target_id, reason, status, created_at, resolved_at, resolved_by`,
		reporterID, in.TargetType, in.TargetID, strings.TrimSpace(in.Reason),
	).Scan(&r.ID, &r.ReporterID, &r.TargetType, &r.TargetID, &r.Reason, &r.Status, &r.CreatedAt, &resolvedAt, &resolvedBy)
	if err != nil {
		if strings.Contains(err.Error(), "uq_reports_reporter_target") ||
			strings.Contains(err.Error(), "duplicate key value violates unique constraint") {
			return Report{}, ErrReportDuplicate
		}
		return Report{}, err
	}
	if resolvedAt.Valid {
		r.ResolvedAt = resolvedAt.String
	}
	if resolvedBy.Valid {
		r.ResolvedBy = resolvedBy.String
	}
	return r, nil
}

// ListReports lista denúncias com filtro por status e paginação por cursor.
func (s *ReportService) ListReports(ctx context.Context, status, cursor string, limit int) ([]Report, string, int, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	if status != "" && status != "pending" && status != "resolved" && status != "dismissed" {
		return nil, "", 0, errors.New("status invalido (pending|resolved|dismissed)")
	}

	cursorTime, cursorID, hasCursor, err := ParseCursor(cursor)
	if err != nil {
		return nil, "", 0, err
	}

	var total int
	countQuery := `SELECT COUNT(*) FROM reports`
	countArgs := []any{}
	if status != "" {
		countQuery += " WHERE status = $1"
		countArgs = append(countArgs, status)
	}
	if err := s.db.QueryRowContext(ctx, countQuery, countArgs...).Scan(&total); err != nil {
		return nil, "", 0, err
	}

	args := []any{}
	n := 1
	where := ""
	if status != "" {
		where = " WHERE status = $" + strconv.Itoa(n)
		args = append(args, status)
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

	query := `SELECT id, reporter_id, target_type, target_id, reason, status, created_at, resolved_at, resolved_by
		 FROM reports` + where + `
		 ORDER BY created_at DESC, id DESC
		 LIMIT $` + strconv.Itoa(n)
	args = append(args, limit+1)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, "", 0, err
	}
	defer rows.Close()

	var out []Report
	for rows.Next() {
		var r Report
		var resolvedAt, resolvedBy sql.NullString
		if err := rows.Scan(&r.ID, &r.ReporterID, &r.TargetType, &r.TargetID, &r.Reason, &r.Status, &r.CreatedAt, &resolvedAt, &resolvedBy); err != nil {
			return nil, "", 0, err
		}
		if resolvedAt.Valid {
			r.ResolvedAt = resolvedAt.String
		}
		if resolvedBy.Valid {
			r.ResolvedBy = resolvedBy.String
		}
		out = append(out, r)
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
		out = []Report{}
	}
	return out, nextCursor, total, nil
}

// CountPendingReports retorna o número de denúncias pendentes.
func (s *ReportService) CountPendingReports(ctx context.Context) (int, error) {
	var n int
	err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM reports WHERE status='pending'`).Scan(&n)
	return n, err
}

// getReportForUpdate busca uma denúncia e seu status atual.
func (s *ReportService) getReportForUpdate(ctx context.Context, id string) (Report, error) {
	var r Report
	var resolvedAt, resolvedBy sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT id, reporter_id, target_type, target_id, reason, status, created_at, resolved_at, resolved_by
		 FROM reports WHERE id=$1`, id,
	).Scan(&r.ID, &r.ReporterID, &r.TargetType, &r.TargetID, &r.Reason, &r.Status, &r.CreatedAt, &resolvedAt, &resolvedBy)
	if err == sql.ErrNoRows {
		return Report{}, ErrReportNotFound
	}
	if err != nil {
		return Report{}, err
	}
	if resolvedAt.Valid {
		r.ResolvedAt = resolvedAt.String
	}
	if resolvedBy.Valid {
		r.ResolvedBy = resolvedBy.String
	}
	return r, nil
}

// setStatus atualiza o status de uma denúncia para resolved|dismissed.
func (s *ReportService) setStatus(ctx context.Context, id, status, adminID string) (Report, error) {
	r, err := s.getReportForUpdate(ctx, id)
	if err != nil {
		return Report{}, err
	}
	if r.Status != "pending" {
		return Report{}, ErrReportAlreadyHandled
	}
	if adminID != "" && r.ReporterID == adminID {
		return Report{}, ErrReportResolveOwn
	}

	var resolvedAt, resolvedBy sql.NullString
	err = s.db.QueryRowContext(ctx,
		`UPDATE reports
		 SET status=$1, resolved_at=now(), resolved_by=$2
		 WHERE id=$3 AND status='pending'
		 RETURNING id, reporter_id, target_type, target_id, reason, status, created_at, resolved_at, resolved_by`,
		status, adminID, id,
	).Scan(&r.ID, &r.ReporterID, &r.TargetType, &r.TargetID, &r.Reason, &r.Status, &r.CreatedAt, &resolvedAt, &resolvedBy)
	if err == sql.ErrNoRows {
		return Report{}, ErrReportAlreadyHandled
	}
	if err != nil {
		return Report{}, err
	}
	if resolvedAt.Valid {
		r.ResolvedAt = resolvedAt.String
	}
	if resolvedBy.Valid {
		r.ResolvedBy = resolvedBy.String
	}
	return r, nil
}

// ResolveReport marca uma denúncia como resolvida.
func (s *ReportService) ResolveReport(ctx context.Context, id, adminID string) (Report, error) {
	return s.setStatus(ctx, id, "resolved", adminID)
}

// DismissReport marca uma denúncia como dispensada.
func (s *ReportService) DismissReport(ctx context.Context, id, adminID string) (Report, error) {
	return s.setStatus(ctx, id, "dismissed", adminID)
}
