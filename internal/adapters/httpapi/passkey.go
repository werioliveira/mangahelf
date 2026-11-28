package httpapi

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"time"

	"github.com/alexedwards/scs/v2"
	"github.com/go-chi/chi/v5"
	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/mangashelf/mangashelf/internal/auth"
	"github.com/mangashelf/mangashelf/internal/authz"
)

type PasskeyHandler struct {
	svc *auth.Service
	sm  *scs.SessionManager
}

func NewPasskeyHandler(svc *auth.Service, sm *scs.SessionManager) *PasskeyHandler {
	return &PasskeyHandler{svc: svc, sm: sm}
}

func (h *PasskeyHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodPost, "/auth/passkey/register/begin", authz.Authenticated(), h.registerBegin)
	r.HandlePolicy(http.MethodPost, "/auth/passkey/register/finish", authz.Authenticated(), h.registerFinish)
	r.HandlePolicy(http.MethodPost, "/auth/passkey/login/begin", authz.Public(), h.loginBegin)
	r.HandlePolicy(http.MethodPost, "/auth/passkey/login/finish", authz.Public(), h.loginFinish)
	r.HandlePolicy(http.MethodGet, "/auth/passkey/credentials", authz.Authenticated(), h.listCredentials)
	r.HandlePolicy(http.MethodDelete, "/auth/passkey/credentials/{id}", authz.Authenticated(), h.removeCredential)
}

const (
	sessionKeyRegister = "webauthn_register"
	sessionKeyLogin    = "webauthn_login"
)

func (h *PasskeyHandler) registerBegin(w http.ResponseWriter, r *http.Request) {
	p, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		http.Error(w, "unauthenticated", http.StatusUnauthorized)
		return
	}

	creation, sessionData, err := h.svc.BeginWebAuthnRegistration(r.Context(), p.UserID, p.UserID.String())
	if err != nil {
		http.Error(w, "erro ao iniciar registro de access key", http.StatusInternalServerError)
		return
	}

	if err := storeSessionData(r.Context(), h.sm, sessionKeyRegister, sessionData); err != nil {
		http.Error(w, "erro interno", http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, creation.Response)
}

func (h *PasskeyHandler) registerFinish(w http.ResponseWriter, r *http.Request) {
	p, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		http.Error(w, "unauthenticated", http.StatusUnauthorized)
		return
	}

	sessionData, ok := popSessionData(r.Context(), h.sm, sessionKeyRegister)
	if !ok {
		http.Error(w, "desafio de registro expirado ou invalido", http.StatusBadRequest)
		return
	}

	if err := h.svc.FinishWebAuthnRegistration(r.Context(), p.UserID, sessionData, r); err != nil {
		http.Error(w, "erro ao finalizar registro de access key", http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (h *PasskeyHandler) loginBegin(w http.ResponseWriter, r *http.Request) {
	assertion, sessionData, err := h.svc.BeginWebAuthnLogin(r.Context())
	if err != nil {
		http.Error(w, "erro ao iniciar login com access key", http.StatusInternalServerError)
		return
	}

	if err := storeSessionData(r.Context(), h.sm, sessionKeyLogin, sessionData); err != nil {
		http.Error(w, "erro interno", http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, assertion.Response)
}

func (h *PasskeyHandler) loginFinish(w http.ResponseWriter, r *http.Request) {
	sessionData, ok := popSessionData(r.Context(), h.sm, sessionKeyLogin)
	if !ok {
		http.Error(w, "desafio de login expirado ou invalido", http.StatusBadRequest)
		return
	}

	if _, err := h.svc.FinishWebAuthnLogin(r.Context(), sessionData, r); err != nil {
		http.Error(w, "erro ao finalizar login com access key", http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (h *PasskeyHandler) listCredentials(w http.ResponseWriter, r *http.Request) {
	p, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		http.Error(w, "unauthenticated", http.StatusUnauthorized)
		return
	}

	creds, err := h.svc.ListWebAuthnCredentials(r.Context(), p.UserID)
	if err != nil {
		http.Error(w, "erro ao listar access keys", http.StatusInternalServerError)
		return
	}

	type credentialView struct {
		ID              string    `json:"id"`
		Name            string    `json:"name"`
		Transports      []string  `json:"transports"`
		BackupEligible  bool      `json:"backup_eligible"`
		BackupState     bool      `json:"backup_state"`
		LastUsedAt      *time.Time `json:"last_used_at"`
		CreatedAt       time.Time  `json:"created_at"`
	}

	out := make([]credentialView, 0, len(creds))
	for _, c := range creds {
		out = append(out, credentialView{
			ID:             base64.RawURLEncoding.EncodeToString(c.ID),
			Name:           c.Name,
			Transports:     c.Transports,
			BackupEligible: c.BackupEligible,
			BackupState:    c.BackupState,
			LastUsedAt:     c.LastUsedAt,
			CreatedAt:      c.CreatedAt,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"credentials": out})
}

func (h *PasskeyHandler) removeCredential(w http.ResponseWriter, r *http.Request) {
	p, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		http.Error(w, "unauthenticated", http.StatusUnauthorized)
		return
	}

	raw := chi.URLParam(r, "id")
	credentialID, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		http.Error(w, "id de access key invalido", http.StatusBadRequest)
		return
	}

	if err := h.svc.RemoveWebAuthnCredential(r.Context(), p.UserID, credentialID); err != nil {
		http.Error(w, "erro ao remover access key", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func storeSessionData(ctx context.Context, sm *scs.SessionManager, key string, sd webauthn.SessionData) error {
	b, err := json.Marshal(sd)
	if err != nil {
		return err
	}
	sm.Put(ctx, key, string(b))
	return nil
}

func popSessionData(ctx context.Context, sm *scs.SessionManager, key string) (webauthn.SessionData, bool) {
	v := sm.GetString(ctx, key)
	if v == "" {
		return webauthn.SessionData{}, false
	}
	sm.Remove(ctx, key)
	var sd webauthn.SessionData
	if err := json.Unmarshal([]byte(v), &sd); err != nil {
		return webauthn.SessionData{}, false
	}
	return sd, true
}
