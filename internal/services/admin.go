package services

import (
	"context"
	"database/sql"
	"errors"
	"log/slog"
	"strconv"
	"time"

	"github.com/google/uuid"

	"github.com/mangashelf/mangashelf/internal/audit"
)

// AdminService oferece operacoes de moderacao para staff/editor.
type AdminService struct {
	db    *sql.DB
	audit *audit.Service
}

func NewAdminService(db *sql.DB, auditSvc *audit.Service) *AdminService {
	return &AdminService{db: db, audit: auditSvc}
}

// IsStaff verifica se o usuario tem permissao de moderacao (qualquer permissao de
// chapter.publish, chapter.set_access, media.manage ou report.handle).
func (s *AdminService) IsStaff(ctx context.Context, userID string) (bool, error) {
	var exists bool
	err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(
             SELECT 1 FROM user_roles ur
             JOIN role_permissions rp ON rp.role_id = ur.role_id
             WHERE ur.user_id = $1::uuid
               AND rp.permission_key IN ('chapter.publish','chapter.set_access','media.manage','report.handle')
        )`,
		userID,
	).Scan(&exists)
	if err != nil {
		return false, err
	}
	return exists, nil
}

// SeriesAdminPage e o resultado paginado de ListSeriesAdmin.
type SeriesAdminPage struct {
	Items      []SeriesAdmin `json:"items"`
	NextCursor string        `json:"next_cursor,omitempty"`
	Total      int           `json:"total"`
}

// ChapterAdminPage e o resultado paginado de ChapterService.ListAdmin.
// (declarado em chapter.go)

// SeriesAdmin representa uma serie para listagem administrativa.
type SeriesAdmin struct {
	ID                string `json:"id"`
	Title             string `json:"title"`
	Slug              string `json:"slug"`
	Synopsis          string `json:"synopsis"`
	Type              string `json:"type"`
	Status            string `json:"status"`
	Access            string `json:"access"`
	CoverStorageKey   string `json:"cover_storage_key,omitempty"`
	PublicationStatus string `json:"publication_status"`
	GroupID           string `json:"group_id,omitempty"`
	State             string `json:"state"`
	ChapterCount      int    `json:"chapter_count"`
	CreatedAt         string `json:"created_at"`
}

// ListSeriesAdmin lista series para moderacao com paginacao por cursor e offset.
func (s *AdminService) ListSeriesAdmin(ctx context.Context, cursor string, limit, offset int) ([]SeriesAdmin, string, int, error) {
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

	var total int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM series`).Scan(&total); err != nil {
		return nil, "", 0, err
	}

	args := []any{}
	n := 1
	where := ""
	if hasCursor {
		where = " WHERE (s.created_at, s.id) < ($" + itoa(n) + ", $" + itoa(n+1) + ")"
		args = append(args, cursorTime, cursorID)
		n += 2
	}

	query := `SELECT s.id, s.title, s.slug, s.synopsis, s.type, s.status, s.access, s.cover_storage_key, s.publication_status, s.group_id,
		       COUNT(c.id) as chapter_count, s.created_at
		 FROM series s
		 LEFT JOIN chapters c ON c.series_id = s.id` + where + `
		 GROUP BY s.id, s.title, s.slug, s.synopsis, s.type, s.status, s.access, s.cover_storage_key, s.publication_status, s.group_id, s.created_at
		 ORDER BY s.created_at DESC, s.id DESC`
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

	var out []SeriesAdmin
	for rows.Next() {
		var se SeriesAdmin
		var gid sql.NullString
		var synopsis sql.NullString
		var coverKey sql.NullString
		if err := rows.Scan(&se.ID, &se.Title, &se.Slug, &synopsis, &se.Type, &se.Status, &se.Access, &coverKey, &se.PublicationStatus, &gid, &se.ChapterCount, &se.CreatedAt); err != nil {
			return nil, "", 0, err
		}
		if synopsis.Valid {
			se.Synopsis = synopsis.String
		}
		if coverKey.Valid {
			se.CoverStorageKey = coverKey.String
		}
		if gid.Valid {
			se.GroupID = gid.String
		}
		out = append(out, se)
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
		out = []SeriesAdmin{}
	}
	return out, nextCursor, total, nil
}

// AdminChapterUpdate representa mudancas permitidas por admin em um capitulo.
type AdminChapterUpdate struct {
	State       *string  `json:"state,omitempty"`
	Access      *string  `json:"access,omitempty"`
	Title       *string  `json:"title,omitempty"`
	Number      *float64 `json:"number,omitempty"`
	ScheduledAt *string  `json:"scheduled_at,omitempty"`
}

// UpdateChapterAdmin permite que staff edite um capitulo.
func (s *AdminService) UpdateChapterAdmin(ctx context.Context, chapterID string, in AdminChapterUpdate) error {
	// verificar se o capitulo existe
	var exists bool
	err := s.db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM chapters WHERE id=$1)", chapterID).Scan(&exists)
	if err != nil {
		return err
	}
	if !exists {
		return errors.New("capitulo nao encontrado")
	}

	// construir update dinamico
	sets := []string{}
	args := []any{}
	argIdx := 1
	var publishNow bool
	if in.State != nil {
		sets = append(sets, "state=$"+strconv.Itoa(argIdx))
		args = append(args, *in.State)
		argIdx++
		// If state is being set to 'published', also set public_at = now()
		// (unless it's already set, or we're scheduling)
		if *in.State == "published" {
			publishNow = true
		}
	}
	if in.Access != nil {
		sets = append(sets, "access=$"+strconv.Itoa(argIdx))
		args = append(args, *in.Access)
		argIdx++
		// Acesso antecipado exige public_at para o timer de liberação.
		// Se ainda não houver, agenda para 1h à frente (mesma regra do ChapterService.Update).
		if *in.Access == "early" {
			var currentPublicAt sql.NullTime
			_ = s.db.QueryRowContext(ctx, "SELECT public_at FROM chapters WHERE id=$1", chapterID).Scan(&currentPublicAt)
			if !currentPublicAt.Valid {
				t := time.Now().Add(1 * time.Hour)
				sets = append(sets, "public_at=$"+strconv.Itoa(argIdx))
				args = append(args, t)
				argIdx++
			}
		}
	}
	if in.Title != nil {
		sets = append(sets, "title=$"+strconv.Itoa(argIdx))
		args = append(args, *in.Title)
		argIdx++
	}
	if in.Number != nil {
		if *in.Number <= 0 {
			return errors.New("numero do capitulo deve ser maior que zero")
		}
		// Verifica se o novo número já existe nesta série
		var seriesID string
		err := s.db.QueryRowContext(ctx, `SELECT series_id FROM chapters WHERE id=$1`, chapterID).Scan(&seriesID)
		if err != nil {
			return err
		}
		var existingID string
		err = s.db.QueryRowContext(ctx, `SELECT id FROM chapters WHERE series_id=$1 AND number=$2 AND id<>$3`, seriesID, *in.Number, chapterID).Scan(&existingID)
		if err == nil {
			return ErrChapterNumberConflict
		} else if err != sql.ErrNoRows {
			return err
		}
		sets = append(sets, "number=$"+strconv.Itoa(argIdx))
		args = append(args, *in.Number)
		argIdx++
		sets = append(sets, "number_ambiguous=false")
	}
	if in.ScheduledAt != nil {
		t, err := time.Parse(time.RFC3339, *in.ScheduledAt)
		if err != nil {
			return errors.New("scheduled_at invalido (use RFC3339)")
		}
		if t.Before(time.Now()) {
			return errors.New("scheduled_at deve ser no futuro")
		}
		sets = append(sets, "scheduled_at=$"+strconv.Itoa(argIdx))
		args = append(args, t)
		argIdx++
		sets = append(sets, "state='scheduled'")
	}
	if publishNow {
		// Check if public_at is already set
		var currentPublicAt sql.NullTime
		_ = s.db.QueryRowContext(ctx, "SELECT public_at FROM chapters WHERE id=$1", chapterID).Scan(&currentPublicAt)
		if !currentPublicAt.Valid {
			sets = append(sets, "public_at=now()")
		}
	}
	if len(sets) == 0 {
		return errors.New("nenhum campo para atualizar")
	}
	sets = append(sets, "updated_at=now()")
	args = append(args, chapterID)

	query := "UPDATE chapters SET " + sets[0]
	for i := 1; i < len(sets); i++ {
		query += ", " + sets[i]
	}
	query += " WHERE id=$" + strconv.Itoa(argIdx)

	_, err = s.db.ExecContext(ctx, query, args...)
	if err != nil {
		return err
	}

	// If we published, notify followers
	if publishNow {
		var seriesID string
		err = s.db.QueryRowContext(ctx, "SELECT series_id FROM chapters WHERE id=$1", chapterID).Scan(&seriesID)
		if err == nil && seriesID != "" {
			// Use a background goroutine to not block the response
			go func() {
				// Create a new context for the background operation
				bgCtx := context.Background()
				followSvc := NewFollowService(s.db)
				if err := followSvc.NotifyFollowersOfSeries(bgCtx, seriesID, time.Now()); err != nil {
					slog.Warn("admin: failed to notify followers after publish", "series_id", seriesID, "err", err)
				}
			}()
		}
	}
	return err
}

// AdminUser representa um usuario para listagem administrativa.
type AdminUser struct {
	ID         string `json:"id"`
	Email      string `json:"email"`
	Username   string `json:"username,omitempty"`
	Status     string `json:"status"`
	IsActive   bool   `json:"is_active"`
	Roles      string `json:"roles,omitempty"`
	HasVip     bool   `json:"has_vip"`
	VipExpires string `json:"vip_expires,omitempty"`
	CreatedAt  string `json:"created_at"`
}

// ListUsersAdmin lista todos os usuarios para moderacao.
func (s *AdminService) ListUsersAdmin(ctx context.Context, cursor string, limit, offset int) ([]AdminUser, string, int, error) {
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
	var total int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM users`).Scan(&total); err != nil {
		return nil, "", 0, err
	}
	args := []any{}
	n := 1
	where := ""
	if hasCursor {
		where = " WHERE (u.created_at, u.id) < ($" + itoa(n) + ", $" + itoa(n+1) + ")"
		args = append(args, cursorTime, cursorID)
		n += 2
	}
	query := `SELECT u.id, u.email, u.username, u.status,
		       COALESCE(string_agg(DISTINCT rp.permission_key, ','), '') as roles,
		       CASE WHEN vm.expires_at > now() THEN true ELSE false END as has_vip,
		       vm.expires_at as vip_expires,
		       u.created_at
		 FROM users u
		 LEFT JOIN user_roles ur ON ur.user_id = u.id
		 LEFT JOIN role_permissions rp ON rp.role_id = ur.role_id
		 LEFT JOIN vip_memberships vm ON vm.user_id = u.id AND vm.expires_at > now()` + where + `
		 GROUP BY u.id, u.email, u.username, u.status, vm.expires_at, u.created_at
		 ORDER BY u.created_at DESC, u.id DESC`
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
	var out []AdminUser
	for rows.Next() {
		var u AdminUser
		var roles sql.NullString
		var status string
		var hasVip sql.NullBool
		var vipExpires sql.NullTime
		if err := rows.Scan(&u.ID, &u.Email, &u.Username, &status, &roles, &hasVip, &vipExpires, &u.CreatedAt); err != nil {
			return nil, "", 0, err
		}
		u.Status = status
		u.IsActive = (status == "active")
		if roles.Valid {
			u.Roles = roles.String
		}
		if hasVip.Valid {
			u.HasVip = hasVip.Bool
		}
		if vipExpires.Valid {
			u.VipExpires = vipExpires.Time.Format(time.RFC3339)
		}
		out = append(out, u)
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
		out = []AdminUser{}
	}
	return out, nextCursor, total, nil
}

var _ = errors.New

// AdminUserUpdate representa mudancas permitidas por admin em um usuario.
type AdminUserUpdate struct {
	Status *string `json:"status,omitempty"`
}

// UpdateUserAdmin permite que staff edite o status de um usuario.
func (s *AdminService) UpdateUserAdmin(ctx context.Context, userID string, in AdminUserUpdate) error {
	var exists bool
	err := s.db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM users WHERE id=$1)", userID).Scan(&exists)
	if err != nil {
		return err
	}
	if !exists {
		return errors.New("usuario nao encontrado")
	}

	sets := []string{}
	args := []any{}
	argIdx := 1
	if in.Status != nil {
		sets = append(sets, "status=$"+strconv.Itoa(argIdx))
		args = append(args, *in.Status)
		argIdx++
	}
	if len(sets) == 0 {
		return errors.New("nenhum campo para atualizar")
	}
	sets = append(sets, "updated_at=now()")
	args = append(args, userID)

	query := "UPDATE users SET " + sets[0]
	for i := 1; i < len(sets); i++ {
		query += ", " + sets[i]
	}
	query += " WHERE id=$" + strconv.Itoa(argIdx)

	_, err = s.db.ExecContext(ctx, query, args...)
	return err
}

// GetUserRoles returns the role IDs assigned to a user.
func (s *AdminService) GetUserRoles(ctx context.Context, userID string) ([]string, error) {
	var exists bool
	err := s.db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM users WHERE id=$1)", userID).Scan(&exists)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, errors.New("usuario nao encontrado")
	}

	rows, err := s.db.QueryContext(ctx, `SELECT role_id FROM user_roles WHERE user_id = $1`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var roleIDs []string
	for rows.Next() {
		var roleID string
		if err := rows.Scan(&roleID); err != nil {
			return nil, err
		}
		roleIDs = append(roleIDs, roleID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if roleIDs == nil {
		roleIDs = []string{}
	}
	return roleIDs, nil
}

// SetUserRoles replaces all roles for a user with the provided role IDs.
func (s *AdminService) SetUserRoles(ctx context.Context, userID string, roleIDs []string, grantedBy string) error {
	var exists bool
	err := s.db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM users WHERE id=$1)", userID).Scan(&exists)
	if err != nil {
		return err
	}
	if !exists {
		return errors.New("usuario nao encontrado")
	}

	var grantedByUUID *uuid.UUID
	if grantedBy != "" {
		id, err := uuid.Parse(grantedBy)
		if err != nil {
			return err
		}
		grantedByUUID = &id
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	// Delete existing roles
	_, err = tx.ExecContext(ctx, `DELETE FROM user_roles WHERE user_id = $1`, userID)
	if err != nil {
		return err
	}

	// Insert new roles
	if len(roleIDs) > 0 {
		for _, roleID := range roleIDs {
			// Verify role exists
			var roleExists bool
			err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM roles WHERE id = $1)`, roleID).Scan(&roleExists)
			if err != nil {
				return err
			}
			if !roleExists {
				return errors.New("role nao encontrado: " + roleID)
			}

			_, err = tx.ExecContext(ctx,
				`INSERT INTO user_roles (user_id, role_id, granted_by) VALUES ($1, $2, $3)
				 ON CONFLICT (user_id, role_id) DO UPDATE SET granted_by = EXCLUDED.granted_by, granted_at = now()`,
				userID, roleID, grantedByUUID,
			)
			if err != nil {
				return err
			}
		}
	}

	if err := tx.Commit(); err != nil {
		return err
	}

	if s.audit != nil {
		var actor *audit.Actor
		if grantedByUUID != nil {
			actor = &audit.Actor{ID: *grantedByUUID}
		}
		s.audit.Log(ctx, "user.roles.update", actor, audit.Meta{"user_id": userID, "role_ids": roleIDs})
	}

	return nil
}
