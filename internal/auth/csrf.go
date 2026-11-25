package auth

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"net/http"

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

// CSRFMiddleware valida o token CSRF (cabeçalho X-CSRF-Token) em requisições
// que alteram estado (POST/PUT/PATCH/DELETE). Requisições seguras (GET/HEAD/OPTIONS)
// recebem/giram o token no cookie de sessão e expõem-no no cabeçalho X-CSRF-Token
// para que clientes (web e mobile) possam lê-lo e enviá-lo de volta.
//
// Rotas de estabelecimento de sessão (/auth/login, /auth/register) são isentas,
// pois não há sessão prévia a fixar.
func CSRFMiddleware(sm *scs.SessionManager) func(http.Handler) http.Handler {
	exempt := map[string]bool{
		"/auth/login":    true,
		"/auth/register": true,
	}

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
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

			// Estabelecimento de sessão: não valida CSRF (não há sessão prévia).
			if exempt[r.URL.Path] {
				next.ServeHTTP(w, r)
				return
			}

			// Requisições que alteram estado exigem token CSRF válido.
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
			next.ServeHTTP(w, r)
		})
	}
}
