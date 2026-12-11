package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"net/http"
	"strings"
	"time"
)

// Tipos de cliente de uma sessão (user_sessions.client_type).
const (
	ClientTypeWeb    = "web"
	ClientTypeMobile = "mobile"
)

// MobileTokenPrefix prefixa todo token Bearer mobile para facilitar
// secret scanning e redação em logs.
const MobileTokenPrefix = "msm_"

// Limites de expiração da sessão mobile: 30 dias de inatividade
// (deslizante, via last_seen_at) e teto absoluto de 90 dias.
const (
	MobileSessionIdleTTL     = 30 * 24 * time.Hour
	MobileSessionAbsoluteTTL = 90 * 24 * time.Hour
)

// GenerateMobileToken gera um token opaco de 32 bytes em base64url com prefixo.
func GenerateMobileToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return MobileTokenPrefix + base64.RawURLEncoding.EncodeToString(b), nil
}

// HashMobileToken retorna o SHA-256 do token; é só o hash que vai ao banco.
func HashMobileToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

// MobileTokenHashMatches compara hashes em tempo constante.
func MobileTokenHashMatches(provided, stored []byte) bool {
	if len(provided) != len(stored) {
		return false
	}
	return subtle.ConstantTimeCompare(provided, stored) == 1
}

// BearerToken extrai o token do header Authorization (único lugar aceito:
// nunca query string, body ou cookie). Retorna ("", false) se ausente ou malformado.
func BearerToken(r *http.Request) (string, bool) {
	h := r.Header.Get("Authorization")
	if h == "" {
		return "", false
	}
	token, ok := strings.CutPrefix(h, "Bearer ")
	if !ok {
		return "", false
	}
	token = strings.TrimSpace(token)
	if token == "" || strings.Contains(token, " ") {
		return "", false
	}
	return token, true
}

// IsMobileToken reports whether token carries the mobile prefix.
func IsMobileToken(token string) bool {
	return strings.HasPrefix(token, MobileTokenPrefix)
}

// MobileSessionExpired applies the mobile idle/absolute expiry rules.
func MobileSessionExpired(authTime time.Time, lastSeenAt *time.Time, now time.Time) bool {
	if now.Sub(authTime) > MobileSessionAbsoluteTTL {
		return true
	}
	if lastSeenAt != nil && now.Sub(*lastSeenAt) > MobileSessionIdleTTL {
		return true
	}
	return false
}
