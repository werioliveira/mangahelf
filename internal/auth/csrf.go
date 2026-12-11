package auth

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"net/http"
	"strings"

	"github.com/alexedwards/scs/v2"
)

// generateToken produz um token aleatório hexadecimal de n bytes.
func generateToken(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

// isExemptRoute retorna true para rotas de estabelecimento de sessão que são
// isentas apenas do token CSRF (não de Origin/Fetch-Metadata/Content-Type).
func isExemptRoute(path string) bool {
	switch path {
	case "/auth/login", "/auth/register", "/auth/mobile/login", "/auth/mobile/register",
		"/auth/passkey/login/begin", "/auth/passkey/login/finish",
		"/auth/password/forgot", "/auth/password/reset", "/auth/mfa/verify", "/auth/email/verify",
		"/auth/email/resend", "/setup":
		return true
	}
	return false
}

// CSRFMiddleware implementa ADR-12: isenção é só do token.
// Rotas anonimas (login, register, forgot, reset, mfa/verify, email/verify)
// são isentas apenas do X-CSRF-Token. Continuam obrigatórios: Fetch Metadata
// (Sec-Fetch-Site), Origin na allowlist e Content-Type: application/json.
func CSRFMiddleware(cfg Config, sm *scs.SessionManager) func(http.Handler) http.Handler {
	exempt := map[string]bool{
		"/auth/login":                true,
		"/auth/register":             true,
		"/auth/mobile/login":         true,
		"/auth/mobile/register":      true,
		"/auth/passkey/login/begin":  true,
		"/auth/passkey/login/finish": true,
		"/setup":                     true,
	}

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			// Bearer válido de sessão mobile é imune a CSRF e não usa cookie:
			// dispensa token CSRF, Fetch Metadata e Origin (Origin+Bearer já
			// foi rejeitado com 401 no middleware de autenticação).
			if p, ok := PrincipalFromContext(r.Context()); ok && p.IsMobile() {
				next.ServeHTTP(w, r)
				return
			}

			// Sempre garante/rotaciona o token CSRF na sessão para requisições seguras.
			if r.Method == http.MethodGet || r.Method == http.MethodHead || r.Method == http.MethodOptions {
				token := sm.GetString(r.Context(), "csrf")
				if token == "" {
					t, err := generateToken(32)
					if err != nil {
						http.Error(w, "erro interno", http.StatusInternalServerError)
						return
					}
					token = t
					sm.Put(r.Context(), "csrf", token)
				}
				w.Header().Set("X-CSRF-Token", token)
				next.ServeHTTP(w, r)
				return
			}

			// 1. Fetch Metadata: Sec-Fetch-Site, se presente, deve ser same-origin ou none,
			// a menos que a Origin esteja na allowlist (ex.: frontend em porta diferente do backend).
			if site := r.Header.Get("Sec-Fetch-Site"); site != "" && site != "same-origin" && site != "none" {
				if origin := r.Header.Get("Origin"); origin != "" {
					if _, ok := cfg.AllowedOrigins[origin]; ok {
						// origem permitida: libera mesmo sendo cross-site
					} else {
						http.Error(w, "csrf fetch site invalido", http.StatusForbidden)
						return
					}
				} else {
					http.Error(w, "csrf fetch site invalido", http.StatusForbidden)
					return
				}
			}

			// 2. Origin: se presente, deve estar na allowlist derivada de PUBLIC_URL + EXTRA_ORIGINS.
			if origin := r.Header.Get("Origin"); origin != "" {
				if _, ok := cfg.AllowedOrigins[origin]; !ok {
					http.Error(w, "csrf origin invalido", http.StatusForbidden)
					return
				}
			}

			// 3. /admin/*: exige header customizado X-MS-Admin: 1. Se cross-site,
			// exige que a Origin esteja na allowlist.
			if strings.HasPrefix(r.URL.Path, "/admin/") {
				if r.Header.Get("X-MS-Admin") != "1" {
					http.Error(w, "csrf admin invalido", http.StatusForbidden)
					return
				}
				if site := r.Header.Get("Sec-Fetch-Site"); site == "cross-site" {
					origin := r.Header.Get("Origin")
					if origin == "" {
						http.Error(w, "csrf admin invalido", http.StatusForbidden)
						return
					}
					if _, ok := cfg.AllowedOrigins[origin]; !ok {
						http.Error(w, "csrf admin invalido", http.StatusForbidden)
						return
					}
				}
			}

			// Estabelecimento de sessão: isento do token CSRF (não há sessão prévia).
			if exempt[r.URL.Path] {
				next.ServeHTTP(w, r)
				return
			}

			// Requisições autenticadas exigem token CSRF válido.
			token := sm.GetString(r.Context(), "csrf")
			if token == "" {
				http.Error(w, "csrf token ausente", http.StatusForbidden)
				return
			}
			provided := r.Header.Get("X-CSRF-Token")
			if provided == "" || subtle.ConstantTimeCompare([]byte(provided), []byte(token)) == 0 {
				http.Error(w, "csrf token invalido", http.StatusForbidden)
				return
			}

			// Requisições anônimas que alteram estado exigem Content-Type: application/json.
			if sm.GetString(r.Context(), "uid") == "" {
				ct := r.Header.Get("Content-Type")
				if !strings.HasPrefix(ct, "application/json") {
					http.Error(w, "content-type invalido", http.StatusForbidden)
					return
				}
			}

			next.ServeHTTP(w, r)
		})
	}
}
