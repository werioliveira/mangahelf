package services

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/mangashelf/mangashelf/internal/authz"
)

// AccessResolver resolve acesso a capÃ­tulos (resolver Ãºnico â€” seÃ§Ã£o 5.2 do roadmap).
// Usa authz.Resolver internamente para decisÃµes de permissÃ£o.
type AccessResolver struct {
	authz *authz.Resolver
	db    *sql.DB
}

func NewAccessResolver(db *sql.DB) *AccessResolver {
	return &AccessResolver{db: db}
}

func (r *AccessResolver) WithAuthz(authz *authz.Resolver) *AccessResolver {
	r.authz = authz
	return r
}

// chapterInfo carrega as informaÃ§Ãµes de acesso de um capÃ­tulo (incluindo a sÃ©rie).
type chapterInfo struct {
	ID           string
	SeriesID     string
	SeriesAccess string // 'public' | 'vip_only'
	Access       string // 'public' | 'early' | 'vip_only'
	PublicAt     *time.Time
	GroupID      string
}

func (r *AccessResolver) loadChapter(ctx context.Context, chapterID string) (*chapterInfo, error) {
	var c chapterInfo
	var publicAt sql.NullTime
	var groupID sql.NullString
	var seriesAccess sql.NullString
	err := r.db.QueryRowContext(ctx,
		`SELECT c.id, c.series_id, c.access, c.public_at, s.group_id, s.access
		 FROM chapters c
		 JOIN series s ON s.id = c.series_id
		 WHERE c.id=$1`,
		chapterID,
	).Scan(&c.ID, &c.SeriesID, &c.Access, &publicAt, &groupID, &seriesAccess)
	if err != nil {
		if err == sql.ErrNoRows {
			return nil, errors.New("capitulo nao encontrado")
		}
		return nil, err
	}
	if publicAt.Valid {
		c.PublicAt = &publicAt.Time
	}
	if groupID.Valid {
		c.GroupID = groupID.String
	}
	if seriesAccess.Valid {
		c.SeriesAccess = seriesAccess.String
	}
	return &c, nil
}

func (r *AccessResolver) ChapterInfo(ctx context.Context, chapterID string) (*chapterInfo, error) {
	return r.loadChapter(ctx, chapterID)
}

// CanRead retorna true se o usuÃ¡rio pode ler o capÃ­tulo.
// Usa authz.Can para decisÃµes de permissÃ£o.
func (r *AccessResolver) CanRead(ctx context.Context, userID string, chapterID string) (bool, error) {
	ch, err := r.loadChapter(ctx, chapterID)
	if err != nil {
		return false, err
	}

	if r.authz != nil && userID != "" {
		uid, err := uuid.Parse(userID)
		if err != nil {
			return false, err
		}

		scope := authz.GlobalScope()
		if ch.GroupID != "" {
			if gid, err := uuid.Parse(ch.GroupID); err == nil {
				scope = authz.GroupScope(gid)
			}
		}

		subj := authz.Subject{UserID: uid, Active: true}
		if r.authz.Can(ctx, subj, authz.ContentReadVIP, scope) {
			return true, nil
		}

		perms := []authz.Perm{
			authz.ChapterPublish, authz.ChapterSetAccess,
			authz.MediaManage, authz.ReportHandle,
		}
		for _, p := range perms {
			if r.authz.Can(ctx, subj, p, scope) {
				return true, nil
			}
		}
	}

	switch ch.Access {
	case "public":
		return true, nil
	case "early":
		if ch.PublicAt != nil && !time.Now().Before(*ch.PublicAt) {
			// Promote to public automatically
			r.db.ExecContext(ctx, "UPDATE chapters SET access='public' WHERE id=$1 AND access='early'", ch.ID)
			return true, nil
		}
		return false, nil
	case "vip_only":
		if ch.SeriesAccess == "vip_only" {
			return false, nil
		}
		if ch.PublicAt != nil && !time.Now().Before(*ch.PublicAt) {
			return true, nil
		}
		return false, nil
	default:
		return false, nil
	}
}

func (r *AccessResolver) CanReadChapter(ctx context.Context, userID string, chapterID string) (*chapterInfo, bool, error) {
	can, err := r.CanRead(ctx, userID, chapterID)
	if err != nil {
		return nil, false, err
	}
	ch, err := r.loadChapter(ctx, chapterID)
	if err != nil {
		return nil, false, err
	}
	return ch, can, nil
}
