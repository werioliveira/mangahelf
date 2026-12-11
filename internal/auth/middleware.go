package auth

import (
	"context"
	"errors"
	"log"
	"net/http"
	"net/netip"
	"strings"
	"time"

	"github.com/alexedwards/scs/v2"
	"github.com/google/uuid"
)

type contextKey string

const principalKey contextKey = "auth.principal"

var (
	ErrNoPrincipal = errors.New("auth: no principal in context")
)

type Principal struct {
	UserID     uuid.UUID
	SessionID  uuid.UUID
	Status     string
	AuthTime   time.Time
	MFAAt      *time.Time
	ClientType string
}

// IsMobile reports whether the principal came from a mobile Bearer session.
func (p *Principal) IsMobile() bool {
	return p != nil && p.ClientType == ClientTypeMobile
}

func WithPrincipal(ctx context.Context, p *Principal) context.Context {
	return context.WithValue(ctx, principalKey, p)
}

func PrincipalFromContext(ctx context.Context) (*Principal, bool) {
	p, ok := ctx.Value(principalKey).(*Principal)
	return p, ok
}

type Middleware struct {
	sm  *scs.SessionManager
	cfg Config
	q   *Queries
}

func NewMiddleware(sm *scs.SessionManager, cfg Config, q *Queries) *Middleware {
	return &Middleware{sm: sm, cfg: cfg, q: q}
}

func (m *Middleware) Authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()

		// Bearer: aceito somente para sessões mobile (token opaco msm_).
		// Cookie roubado como Bearer não tem o prefixo/hash mobile -> 401.
		if token, present := BearerToken(r); present {
			if r.Header.Get("Origin") != "" {
				http.Error(w, "unauthorized", http.StatusUnauthorized)
				return
			}
			if !IsMobileToken(token) {
				http.Error(w, "unauthorized", http.StatusUnauthorized)
				return
			}
			row, err := m.q.MobileSessionPrincipalByTokenHash(ctx, HashMobileToken(token))
			switch {
			case errors.Is(err, ErrSessionNotFound):
				http.Error(w, "unauthorized", http.StatusUnauthorized)
				return
			case err != nil:
				log.Printf("MobileSessionPrincipal error: %v", err)
				http.Error(w, "internal error", http.StatusInternalServerError)
				return
			}
			if row.RevokedAt != nil || row.Status != "active" ||
				MobileSessionExpired(row.AuthTime, row.LastSeenAt, time.Now().UTC()) {
				http.Error(w, "unauthorized", http.StatusUnauthorized)
				return
			}
			m.touchLastSeen(ctx, row)
			p := principalFromRow(row)
			next.ServeHTTP(w, r.WithContext(WithPrincipal(ctx, p)))
			return
		}

		sid := m.sm.GetString(ctx, "sid")
		uid := m.sm.GetString(ctx, "uid")

		if sid == "" && uid == "" {
			next.ServeHTTP(w, r)
			return
		}

		if sid != "" {
			sidUUID, err := uuid.Parse(sid)
			if err != nil {
				m.sm.Destroy(ctx)
				next.ServeHTTP(w, r)
				return
			}

			row, err := m.q.SessionPrincipal(ctx, sidUUID)
			switch {
			case errors.Is(err, ErrSessionNotFound):
				m.sm.Destroy(ctx)
				next.ServeHTTP(w, r)
				return
			case err != nil:
				log.Printf("SessionPrincipal error: %v", err)
				http.Error(w, "internal error", http.StatusInternalServerError)
				return
			}

			if row.RevokedAt != nil || row.Status != "active" || sessionExpired(row, m.cfg) {
				m.sm.Destroy(ctx)
				next.ServeHTTP(w, r)
				return
			}

			// Cookie só vale para sessões web; sessão mobile nunca autentica por cookie.
			if row.ClientType == ClientTypeMobile {
				m.sm.Destroy(ctx)
				next.ServeHTTP(w, r)
				return
			}

			m.touchLastSeen(ctx, row)

			p := principalFromRow(row)
			next.ServeHTTP(w, r.WithContext(WithPrincipal(ctx, p)))
			return
		}

		// Fallback: session has uid but no sid (legacy SaveSession path)
		uidUUID, err := uuid.Parse(uid)
		if err != nil {
			m.sm.Destroy(ctx)
			next.ServeHTTP(w, r)
			return
		}
		p := &Principal{
			UserID:     uidUUID,
			SessionID:  uuid.Nil,
			Status:     "active",
			AuthTime:   time.Now().UTC(),
			MFAAt:      nil,
			ClientType: ClientTypeWeb,
		}
		next.ServeHTTP(w, r.WithContext(WithPrincipal(ctx, p)))
	})
}

func (m *Middleware) RequireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, ok := PrincipalFromContext(r.Context())
		if !ok {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (m *Middleware) RequireRecentAuth(maxAge time.Duration, needMFA bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			p, ok := PrincipalFromContext(r.Context())
			if !ok {
				http.Error(w, "unauthorized", http.StatusUnauthorized)
				return
			}
			ref := p.AuthTime
			if needMFA {
				if p.MFAAt == nil {
					http.Error(w, "mfa required", http.StatusForbidden)
					return
				}
				ref = *p.MFAAt
			}
			if time.Since(ref) > maxAge {
				http.Error(w, "reauth required", http.StatusUnauthorized)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func (m *Middleware) touchLastSeen(ctx context.Context, row *SessionPrincipalRow) {
	if row.LastSeenAt == nil {
		return
	}
	if time.Since(*row.LastSeenAt) > time.Minute {
		m.q.TouchSession(ctx, row.SID)
	}
}

func principalFromRow(row *SessionPrincipalRow) *Principal {
	clientType := row.ClientType
	if clientType == "" {
		clientType = ClientTypeWeb
	}
	return &Principal{
		UserID:     row.UserID,
		SessionID:  row.SID,
		Status:     row.Status,
		AuthTime:   row.AuthTime,
		MFAAt:      row.MFAAt,
		ClientType: clientType,
	}
}

func sessionExpired(row *SessionPrincipalRow, cfg Config) bool {
	if time.Since(row.AuthTime) > cfg.SessionAbsoluteTTL {
		return true
	}
	if row.MFAAt != nil && time.Since(*row.MFAAt) > cfg.SessionIdleTTL {
		return true
	}
	if row.LastSeenAt != nil && time.Since(*row.LastSeenAt) > cfg.SessionIdleTTL {
		return true
	}
	return false
}

func ClientIP(r *http.Request, trusted []netip.Prefix, header string) netip.Addr {
	remote, _ := netip.ParseAddrPort(r.RemoteAddr)
	ip := remote.Addr()
	for _, p := range trusted {
		if p.Contains(ip) {
			if v := r.Header.Get(header); v != "" {
				if parsed, err := netip.ParseAddr(strings.TrimSpace(v)); err == nil {
					return parsed
				}
			}
			break
		}
	}
	return ip
}
