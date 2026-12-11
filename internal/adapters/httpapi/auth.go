package httpapi

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/mail"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/mangashelf/mangashelf/internal/auth"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type AuthHandler struct {
	svc         *services.AuthService
	settingsSvc *services.SettingService
}

func NewAuthHandler(svc *services.AuthService) *AuthHandler {
	return &AuthHandler{svc: svc}
}

// SetSettingsService injeta o servico de settings (opcional) para validar
// password_min_length e outras politicas configuraveis via CMS.
func (h *AuthHandler) SetSettingsService(s *services.SettingService) {
	h.settingsSvc = s
}

func (h *AuthHandler) passwordMinLength(ctx context.Context) int {
	if h.settingsSvc == nil {
		return 0
	}
	setting, ok, err := h.settingsSvc.Get(ctx, "password_min_length")
	if err != nil || !ok {
		return 0
	}
	var n int
	if err := json.Unmarshal(setting.Value, &n); err != nil {
		return 0
	}
	return n
}

func (h *AuthHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodPost, "/auth/register", authz.Public(), h.register)
	r.HandlePolicy(http.MethodPost, "/auth/login", authz.Public(), h.login)
	r.HandlePolicy(http.MethodPost, "/auth/mobile/register", authz.Public(), h.mobileRegister)
	r.HandlePolicy(http.MethodPost, "/auth/mobile/login", authz.Public(), h.mobileLogin)
	r.HandlePolicy(http.MethodPost, "/auth/logout", authz.Authenticated(), h.logout)
	r.HandlePolicy(http.MethodGet, "/auth/me", authz.Public(), h.me)
	r.HandlePolicy(http.MethodGet, "/auth/sessions", authz.Authenticated(), h.listSessions)
	r.HandlePolicy(http.MethodPost, "/auth/sessions/{id}/revoke", authz.Authenticated(), h.revokeSession)
	r.HandlePolicy(http.MethodPost, "/auth/sessions/revoke-others", authz.Authenticated(), h.revokeOthers)
	r.HandlePolicy(http.MethodPost, "/auth/mfa/totp/begin", authz.Authenticated(), h.mfaTotpBegin)
	r.HandlePolicy(http.MethodPost, "/auth/mfa/totp/confirm", authz.Authenticated(), h.mfaTotpConfirm)
	r.HandlePolicy(http.MethodPost, "/auth/mfa/verify", authz.Authenticated(), h.mfaVerify)
	r.HandlePolicy(http.MethodPost, "/auth/reauth", authz.Authenticated(), h.reauth)
	r.HandlePolicy(http.MethodGet, "/setup/status", authz.Public(), h.setupStatus)
	r.HandlePolicy(http.MethodPost, "/setup", authz.Public(), h.setup)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// paginationParams interpreta limit/cursor nas listagens pagináveis.
// Sem nenhum dos dois, paged=false (resposta legada completa em array).
// Com qualquer um deles, a resposta vira envelope {items, next_cursor}.
func paginationParams(r *http.Request) (limit int, cursor string, paged bool, valid bool) {
	q := r.URL.Query()
	_, hasLimit := q["limit"]
	_, hasCursor := q["cursor"]
	if !hasLimit && !hasCursor {
		return 0, "", false, true
	}
	limit = 50
	if hasLimit {
		n, err := strconv.Atoi(q.Get("limit"))
		if err != nil || n <= 0 {
			return 0, "", true, false
		}
		limit = n
		if limit > 100 {
			limit = 100
		}
	}
	return limit, q.Get("cursor"), true, true
}

func decodeCreds(r *http.Request) (email, password string, ok bool) {
	var in map[string]string
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		return "", "", false
	}
	email = in["email"]
	password = in["password"]
	ok = email != "" && password != ""
	return
}

func (h *AuthHandler) register(w http.ResponseWriter, r *http.Request) {
	email, password, ok := decodeCreds(r)
	if !ok {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if min := h.passwordMinLength(r.Context()); min > 0 && len(password) < min {
		http.Error(w, "senha muito curta", http.StatusBadRequest)
		return
	}
	u, err := h.svc.Register(r.Context(), email, "", password)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if err := h.svc.SaveSession(w, r, u.ID); err != nil {
		http.Error(w, "erro ao criar sessao", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"user_id": u.ID, "email": u.Email})
}

func (h *AuthHandler) login(w http.ResponseWriter, r *http.Request) {
	email, password, ok := decodeCreds(r)
	if !ok {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	u, err := h.svc.Login(r.Context(), email, password, r.RemoteAddr, r.UserAgent())
	if err != nil {
		http.Error(w, "credenciais invalidas", http.StatusUnauthorized)
		return
	}
	if err := h.svc.SaveSession(w, r, u.ID); err != nil {
		http.Error(w, "erro ao criar sessao", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"user_id": u.ID, "email": u.Email})
}

func (h *AuthHandler) mobileRegister(w http.ResponseWriter, r *http.Request) {
	email, password, ok := decodeCreds(r)
	if !ok {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if min := h.passwordMinLength(r.Context()); min > 0 && len(password) < min {
		http.Error(w, "senha muito curta", http.StatusBadRequest)
		return
	}
	u, err := h.svc.Register(r.Context(), email, "", password)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	token, err := h.svc.CreateMobileSession(r.Context(), r, u.ID)
	if err != nil {
		http.Error(w, "erro ao criar sessao", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"token": token, "user_id": u.ID, "email": u.Email})
}

func (h *AuthHandler) mobileLogin(w http.ResponseWriter, r *http.Request) {
	email, password, ok := decodeCreds(r)
	if !ok {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	u, err := h.svc.Login(r.Context(), email, password, r.RemoteAddr, r.UserAgent())
	if err != nil {
		http.Error(w, "credenciais invalidas", http.StatusUnauthorized)
		return
	}
	token, err := h.svc.CreateMobileSession(r.Context(), r, u.ID)
	if err != nil {
		http.Error(w, "erro ao criar sessao", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"token": token, "user_id": u.ID, "email": u.Email})
}

// currentSessionID retorna o sid da sessão corrente (cookie web ou Bearer mobile).
func (h *AuthHandler) currentSessionID(r *http.Request) string {
	if p, ok := auth.PrincipalFromContext(r.Context()); ok && p.SessionID != uuid.Nil {
		return p.SessionID.String()
	}
	return h.svc.SM().GetString(r.Context(), "sid")
}

func (h *AuthHandler) logout(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.ClearSession(w, r); err != nil {
		http.Error(w, "erro ao encerrar sessao", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *AuthHandler) me(w http.ResponseWriter, r *http.Request) {
	id, ok := h.svc.UserIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"user_id": id})
}

func (h *AuthHandler) listSessions(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.svc.UserIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	userID, err := uuid.Parse(uid)
	if err != nil {
		http.Error(w, "usuario invalido", http.StatusBadRequest)
		return
	}

	rows, err := h.svc.DB().QueryContext(r.Context(),
		`SELECT id, user_agent, ip, last_seen_at, auth_time, client_type, COALESCE(device_name, '')
		 FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL
		 ORDER BY last_seen_at DESC`,
		userID,
	)
	if err != nil {
		http.Error(w, "erro ao listar sessoes", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	type sessionInfo struct {
		ID         string    `json:"id"`
		UserAgent  string    `json:"user_agent"`
		IP         string    `json:"ip"`
		LastSeenAt time.Time `json:"last_seen_at"`
		AuthTime   time.Time `json:"auth_time"`
		ClientType string    `json:"client_type"`
		DeviceName string    `json:"device_name"`
		Current    bool      `json:"current"`
	}

	var sessions []sessionInfo
	currentSID := h.currentSessionID(r)
	for rows.Next() {
		var s sessionInfo
		var id uuid.UUID
		var ip sql.NullString
		if err := rows.Scan(&id, &s.UserAgent, &ip, &s.LastSeenAt, &s.AuthTime, &s.ClientType, &s.DeviceName); err != nil {
			http.Error(w, "erro ao listar sessoes", http.StatusInternalServerError)
			return
		}
		s.ID = id.String()
		if ip.Valid {
			s.IP = truncateIP(ip.String)
		}
		s.Current = s.ID == currentSID
		sessions = append(sessions, s)
	}
	writeJSON(w, http.StatusOK, map[string]any{"sessions": sessions})
}

func truncateIP(ip string) string {
	parts := strings.Split(ip, ":")
	if len(parts) > 2 {
		return strings.Join(parts[:len(parts)-1], ":") + ":*"
	}
	return ip
}

func (h *AuthHandler) revokeSession(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.svc.UserIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	sessionID := chi.URLParam(r, "id")
	sidUUID, err := uuid.Parse(sessionID)
	if err != nil {
		http.Error(w, "id de sessao invalido", http.StatusBadRequest)
		return
	}

	userID, err := uuid.Parse(uid)
	if err != nil {
		http.Error(w, "usuario invalido", http.StatusBadRequest)
		return
	}

	// Verificar se a sessao pertence ao usuario
	var ownerID uuid.UUID
	err = h.svc.DB().QueryRowContext(r.Context(),
		`SELECT user_id FROM user_sessions WHERE id = $1 AND revoked_at IS NULL`,
		sidUUID,
	).Scan(&ownerID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			http.Error(w, "sessao nao encontrada", http.StatusNotFound)
			return
		}
		http.Error(w, "erro ao revogar sessao", http.StatusInternalServerError)
		return
	}
	if ownerID != userID {
		http.Error(w, "nao autorizado", http.StatusForbidden)
		return
	}

	_, err = h.svc.DB().ExecContext(r.Context(),
		`UPDATE user_sessions SET revoked_at = now(), revoked_reason = 'user_revoke' WHERE id = $1`,
		sidUUID,
	)
	if err != nil {
		http.Error(w, "erro ao revogar sessao", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *AuthHandler) revokeOthers(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.svc.UserIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	userID, err := uuid.Parse(uid)
	if err != nil {
		http.Error(w, "usuario invalido", http.StatusBadRequest)
		return
	}
	currentSID := h.currentSessionID(r)
	var exceptSID *uuid.UUID
	if currentSID != "" {
		if sid, err := uuid.Parse(currentSID); err == nil {
			exceptSID = &sid
		}
	}

	_, err = h.svc.DB().ExecContext(r.Context(),
		`UPDATE user_sessions SET revoked_at = now(), revoked_reason = 'revoke_others'
		 WHERE user_id = $1 AND revoked_at IS NULL AND id <> COALESCE($2, id)`,
		userID, exceptSID,
	)
	if err != nil {
		http.Error(w, "erro ao revogar sessoes", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *AuthHandler) setupStatus(w http.ResponseWriter, r *http.Request) {
	var count int
	err := h.svc.DB().QueryRowContext(r.Context(),
		`SELECT count(*) FROM users`,
	).Scan(&count)
	if err != nil {
		http.Error(w, "erro ao verificar setup", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"needs_setup": count == 0})
}

type setupRequest struct {
	Token    string `json:"token"`
	Email    string `json:"email"`
	Username string `json:"username"`
	Password string `json:"password"`
}

func (h *AuthHandler) setup(w http.ResponseWriter, r *http.Request) {
	var req setupRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}

	// Verificar se ja existe owner
	var count int
	if err := h.svc.DB().QueryRowContext(r.Context(),
		`SELECT count(*) FROM users`,
	).Scan(&count); err != nil {
		http.Error(w, "erro interno", http.StatusInternalServerError)
		return
	}
	if count > 0 {
		http.Error(w, "setup nao disponivel", http.StatusNotFound)
		return
	}

	// Validar token de setup
	tokenBytes, err := hex.DecodeString(req.Token)
	if err != nil {
		http.Error(w, "token invalido", http.StatusUnauthorized)
		return
	}
	tokenHash := sha256.Sum256(tokenBytes)
	var storedHash []byte
	var expiresAt time.Time
	err = h.svc.DB().QueryRowContext(r.Context(),
		`SELECT token_hash, expires_at FROM setup_tokens WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
		tokenHash[:],
	).Scan(&storedHash, &expiresAt)
	if err != nil {
		http.Error(w, "token invalido ou expirado", http.StatusUnauthorized)
		return
	}
	if subtleCompare(tokenHash[:], storedHash) != 0 {
		http.Error(w, "token invalido", http.StatusUnauthorized)
		return
	}

	// Validar email
	if _, err := mail.ParseAddress(req.Email); err != nil || req.Email == "" {
		http.Error(w, "email invalido", http.StatusBadRequest)
		return
	}
	if len(req.Password) < 12 {
		http.Error(w, "senha muito curta (minimo 12 caracteres)", http.StatusBadRequest)
		return

	}
	if min := h.passwordMinLength(r.Context()); min > 12 && len(req.Password) < min {
		http.Error(w, "senha muito curta", http.StatusBadRequest)
		return
	}
	normalizedEmail := strings.ToLower(strings.TrimSpace(req.Email))
	username := strings.ToLower(strings.TrimSpace(req.Username))
	if username == "" {
		username = normalizedEmail
	}

	tx, err := h.svc.DB().BeginTx(r.Context(), nil)
	if err != nil {
		http.Error(w, "erro interno", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	// Criar grupo "Padrao"
	var groupID uuid.UUID
	err = tx.QueryRowContext(r.Context(),
		`INSERT INTO groups (name, slug) VALUES ($1, $2) RETURNING id`,
		"Padrao", "padrao",
	).Scan(&groupID)
	if err != nil {
		http.Error(w, "erro interno", http.StatusInternalServerError)
		return
	}

	// Criar usuario owner
	passwordHash, err := services.HashPassword(req.Password)
	if err != nil {
		http.Error(w, "erro interno", http.StatusInternalServerError)
		return
	}
	var userID string
	err = tx.QueryRowContext(r.Context(),
		`INSERT INTO users (email, username, name, password_hash, status, email_verified_at)
		 VALUES ($1, $2, $3, $4, 'active', now())
		 RETURNING id`,
		normalizedEmail, username, normalizedEmail, passwordHash,
	).Scan(&userID)
	if err != nil {
		http.Error(w, "erro ao criar usuario", http.StatusBadRequest)
		return
	}

	// Adicionar como membro-gestor do grupo padrao
	var adminRoleID string
	err = tx.QueryRowContext(r.Context(),
		"SELECT id FROM roles WHERE name = 'admin'",
	).Scan(&adminRoleID)
	if err == nil {
		tx.ExecContext(r.Context(),
			`INSERT INTO group_members (group_id, user_id, role_id) VALUES ($1, $2, $3)`,
			groupID, userID, adminRoleID,
		)
		// Also assign globally via user_roles for global scope permissions
		tx.ExecContext(r.Context(),
			`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
			userID, adminRoleID,
		)
	}

	// Consumir token de setup
	tx.ExecContext(r.Context(),
		`UPDATE setup_tokens SET used_at = now() WHERE token_hash = $1`,
		storedHash,
	)

	if err := tx.Commit(); err != nil {
		http.Error(w, "erro interno", http.StatusInternalServerError)
		return
	}

	uID, _ := uuid.Parse(userID)
	if err := h.svc.SaveSession(w, r, userID); err != nil {
		http.Error(w, "erro ao criar sessao", http.StatusInternalServerError)
		return
	}
	_ = uID

	writeJSON(w, http.StatusCreated, map[string]string{
		"user_id": userID,
		"status":  "owner_created",
	})
}

func subtleCompare(a, b []byte) int {
	if len(a) != len(b) {
		return -1
	}
	var diff byte
	for i := range a {
		diff |= a[i] ^ b[i]
	}
	if diff == 0 {
		return 0
	}
	return -1
}

func generateSetupToken(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func (h *AuthHandler) mfaTotpBegin(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 501, map[string]string{"error": "not implemented"})
}
func (h *AuthHandler) mfaTotpConfirm(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 501, map[string]string{"error": "not implemented"})
}
func (h *AuthHandler) mfaVerify(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 501, map[string]string{"error": "not implemented"})
}
func (h *AuthHandler) reauth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 501, map[string]string{"error": "not implemented"})
}
