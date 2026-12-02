package httpapi

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

// ChapterEditHandler expõe edição de páginas e resolução de conflitos (Etapa 3).
type ChapterEditHandler struct {
	svc *services.ChapterService
}

func NewChapterEditHandler(svc *services.ChapterService) *ChapterEditHandler {
	return &ChapterEditHandler{svc: svc}
}

func (h *ChapterEditHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodPost, "/admin/chapters/{id}/resolve-conflict", authz.Require(authz.ChapterManage, authz.GlobalScopeFn()), h.resolveConflict)
	r.HandlePolicy(http.MethodPost, "/admin/chapters/{id}/pages", authz.Require(authz.MediaManage, authz.GlobalScopeFn()), h.addPage)
	r.HandlePolicy(http.MethodPut, "/admin/chapters/{id}/pages/{pageNumber}/content", authz.Require(authz.MediaManage, authz.GlobalScopeFn()), h.replacePage)
	r.HandlePolicy(http.MethodDelete, "/admin/chapters/{id}/pages/{pageNumber}", authz.Require(authz.MediaManage, authz.GlobalScopeFn()), h.deletePage)
	r.HandlePolicy(http.MethodPost, "/admin/chapters/{id}/cover", authz.Require(authz.MediaManage, authz.GlobalScopeFn()), h.setCover)
}

const maxPageEditBytes = 100 * 1024 * 1024 // 100 MB por página em edição

func (h *ChapterEditHandler) resolveConflict(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var in struct {
		Action string `json:"action"`
		Number *float64 `json:"number"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	ch, err := h.svc.ResolveConflict(r.Context(), id, in.Action, in.Number)
	if err != nil {
		status := http.StatusBadRequest
		if err == services.ErrChapterNumberConflict {
			status = http.StatusConflict
		}
		http.Error(w, err.Error(), status)
		return
	}
	writeJSON(w, http.StatusOK, ch)
}

func (h *ChapterEditHandler) addPage(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	data, name, err := readMultipartImage(w, r)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	pageNumber, err := h.svc.AddPage(r.Context(), id, name, data)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"page_number": pageNumber})
}

func (h *ChapterEditHandler) replacePage(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	pageNumber, err := strconv.Atoi(chi.URLParam(r, "pageNumber"))
	if err != nil || pageNumber <= 0 {
		http.Error(w, "page_number invalido", http.StatusBadRequest)
		return
	}
	data, name, err := readMultipartImage(w, r)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if err := h.svc.ReplacePage(r.Context(), id, pageNumber, name, data); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *ChapterEditHandler) deletePage(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	pageNumber, err := strconv.Atoi(chi.URLParam(r, "pageNumber"))
	if err != nil || pageNumber <= 0 {
		http.Error(w, "page_number invalido", http.StatusBadRequest)
		return
	}
	if err := h.svc.DeletePage(r.Context(), id, pageNumber); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *ChapterEditHandler) setCover(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var in struct {
		PageNumber int `json:"page_number"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if in.PageNumber <= 0 {
		http.Error(w, "page_number invalido", http.StatusBadRequest)
		return
	}
	if err := h.svc.SetCover(r.Context(), id, in.PageNumber); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// readMultipartImage lê o campo "file" (ou o único arquivo) de um multipart/form-data.
func readMultipartImage(w http.ResponseWriter, r *http.Request) ([]byte, string, error) {
	r.Body = http.MaxBytesReader(w, r.Body, maxPageEditBytes+1024*1024)
	if err := r.ParseMultipartForm(maxPageEditBytes); err != nil {
		return nil, "", fmt.Errorf("arquivo de imagem invalido ou ausente")
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		return nil, "", fmt.Errorf("arquivo de imagem invalido ou ausente")
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxPageEditBytes+1))
	if err != nil {
		return nil, "", err
	}
	if len(data) > maxPageEditBytes {
		return nil, "", fmt.Errorf("arquivo excede o limite de 100 MB por página")
	}
	return data, header.Filename, nil
}
