package httpapi

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/mangashelf/mangashelf/internal/audit"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type SettingsHandler struct {
	settingsSvc *services.SettingService
	authSvc     *services.AuthService
	auditSvc    *audit.Service
}

func NewSettingsHandler(settingsSvc *services.SettingService, authSvc *services.AuthService) *SettingsHandler {
	return &SettingsHandler{
		settingsSvc: settingsSvc,
		authSvc:     authSvc,
	}
}

// SetAuditService injeta o servico de auditoria para registrar alteracoes.
func (h *SettingsHandler) SetAuditService(a *audit.Service) {
	h.auditSvc = a
}

func (h *SettingsHandler) auditActor(r *http.Request) *audit.Actor {
	uid, ok := h.authSvc.UserIDFromSession(r)
	if !ok {
		return nil
	}
	id, err := uuid.Parse(uid)
	if err != nil {
		return nil
	}
	return &audit.Actor{ID: id}
}

func (h *SettingsHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/admin/settings", authz.Require(authz.SettingsView, authz.GlobalScopeFn()), h.listSettings)
	r.HandlePolicy(http.MethodPatch, "/admin/settings/{key}", authz.Require(authz.SettingsManage, authz.GlobalScopeFn()), h.updateSetting)
	r.HandlePolicy(http.MethodPost, "/admin/settings", authz.Require(authz.SettingsManage, authz.GlobalScopeFn()), h.createSetting)
	r.HandlePolicy(http.MethodGet, "/public/settings", authz.Public(), h.getPublicSettings)
}

// publicGroups são os grupos expostos ao frontend sem autenticacao.
// Nao expoe internal (credenciais/cache), email (smtp user) nem security (rate limits).
var publicGroups = []string{"site", "search", "ui", "reading", "vip", "content", "analytics"}

func (h *SettingsHandler) getPublicSettings(w http.ResponseWriter, r *http.Request) {
	var out []services.Setting
	for _, g := range publicGroups {
		gs, err := h.settingsSvc.GetGroup(r.Context(), g)
		if err != nil {
			continue
		}
		out = append(out, gs...)
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"settings": out,
		"total":    len(out),
	})
}

type settingUpdateInput struct {
	Value        interface{} `json:"value"`
	Type         string      `json:"type"`
	SettingGroup string      `json:"setting_group"`
}

func (h *SettingsHandler) listSettings(w http.ResponseWriter, r *http.Request) {
	group := r.URL.Query().Get("group")
	var settings []services.Setting
	var err error
	if group != "" {
		settings, err = h.settingsSvc.GetGroup(r.Context(), group)
	} else {
		for _, g := range []string{"site", "search", "ui", "internal"} {
			gs, err := h.settingsSvc.GetGroup(r.Context(), g)
			if err != nil {
				continue
			}
			settings = append(settings, gs...)
		}
	}
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"settings": settings,
		"total":    len(settings),
	})
}

func (h *SettingsHandler) updateSetting(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "key")
	if key == "" {
		http.Error(w, "chave obrigatoria", http.StatusBadRequest)
		return
	}

	var in settingUpdateInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}

	// Validar tipo
	validTypes := map[string]bool{"string": true, "boolean": true, "color": true, "json": true, "number": true}
	if in.Type != "" && !validTypes[in.Type] {
		http.Error(w, "tipo invalido (string, boolean, color, json)", http.StatusBadRequest)
		return
	}

	// Validar grupo
	validGroups := map[string]bool{"site": true, "search": true, "ui": true, "internal": true}
	if in.SettingGroup != "" && !validGroups[in.SettingGroup] {
		http.Error(w, "grupo invalido (site, search, ui, internal)", http.StatusBadRequest)
		return
	}

	// Buscar a configuracao existente para preservar tipo/grupo se nao fornecidos
	existing, ok, err := h.settingsSvc.Get(r.Context(), key)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if !ok {
		http.Error(w, "configuracao nao encontrada", http.StatusNotFound)
		return
	}

	typ := in.Type
	if typ == "" {
		typ = existing.Type
	}
	group := in.SettingGroup
	if group == "" {
		group = existing.SettingGroup
	}

	if err := h.settingsSvc.Set(r.Context(), key, typ, group, in.Value); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	if h.auditSvc != nil {
		h.auditSvc.Log(r.Context(), "settings.update", h.auditActor(r), audit.Meta{
			"key":    key,
			"before": string(existing.Value),
			"after":  in.Value,
		})
	}

	w.WriteHeader(http.StatusNoContent)
}

type settingCreateInput struct {
	Key         string      `json:"key"`
	Value       interface{} `json:"value"`
	Type        string      `json:"type"`
	SettingGroup string     `json:"setting_group"`
}

func (h *SettingsHandler) createSetting(w http.ResponseWriter, r *http.Request) {
	var in settingCreateInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if in.Key == "" {
		http.Error(w, "chave obrigatoria", http.StatusBadRequest)
		return
	}

	validTypes := map[string]bool{"string": true, "boolean": true, "color": true, "json": true, "number": true}
	if !validTypes[in.Type] {
		http.Error(w, "tipo invalido (string, boolean, color, json, number)", http.StatusBadRequest)
		return
	}

	validGroups := map[string]bool{"site": true, "search": true, "ui": true, "internal": true, "reading": true, "vip": true, "content": true, "email": true, "analytics": true, "security": true}
	if !validGroups[in.SettingGroup] {
		http.Error(w, "grupo invalido", http.StatusBadRequest)
		return
	}

	// Verificar se ja existe
	existing, ok, err := h.settingsSvc.Get(r.Context(), in.Key)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if ok {
		http.Error(w, "configuracao ja existe", http.StatusConflict)
		return
	}
	_ = existing

	if err := h.settingsSvc.Set(r.Context(), in.Key, in.Type, in.SettingGroup, in.Value); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	if h.auditSvc != nil {
		h.auditSvc.Log(r.Context(), "settings.create", h.auditActor(r), audit.Meta{
			"key":   in.Key,
			"after": in.Value,
		})
	}

	w.WriteHeader(http.StatusCreated)
}

// RegistrationMiddleware bloqueia POST /auth/register quando registration_enabled=false.
func RegistrationMiddleware(settingsSvc *services.SettingService) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method == http.MethodPost && r.URL.Path == "/auth/register" {
				setting, ok, err := settingsSvc.Get(r.Context(), "registration_enabled")
				if err == nil && ok {
					var enabled bool
					if err := json.Unmarshal(setting.Value, &enabled); err == nil && !enabled {
						w.Header().Set("Content-Type", "application/json")
						w.WriteHeader(http.StatusForbidden)
						_ = json.NewEncoder(w).Encode(map[string]any{
							"error":   "registro_desabilitado",
							"message": "O registro de novas contas esta temporariamente desabilitado.",
						})
						return
					}
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

// MaintenanceMiddleware bloqueia rotas publicas quando maintenance_mode=true.
// Permite: /admin/*, /api/public/settings, /healthz, /readyz, /api/auth/*, /setup/*.
func MaintenanceMiddleware(settingsSvc *services.SettingService) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			path := r.URL.Path

			// Rotas sempre liberadas mesmo em manutencao
			allowedPrefixes := []string{"/admin/", "/public/settings", "/healthz", "/readyz", "/auth/", "/setup/"}
			for _, p := range allowedPrefixes {
				if strings.HasPrefix(path, p) {
					next.ServeHTTP(w, r)
					return
				}
			}

			setting, ok, err := settingsSvc.Get(r.Context(), "maintenance_mode")
			if err != nil || !ok {
				next.ServeHTTP(w, r)
				return
			}

			var enabled bool
			if err := json.Unmarshal(setting.Value, &enabled); err != nil || !enabled {
				next.ServeHTTP(w, r)
				return
			}

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusServiceUnavailable)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"error":   "em_manutencao",
				"message": "O site esta em modo de manutencao. Tente novamente mais tarde.",
			})
		})
	}
}
