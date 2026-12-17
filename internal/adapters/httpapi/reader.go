package httpapi

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/ports"
	"github.com/mangashelf/mangashelf/internal/services"
)

type PageResponse struct {
	Number     int    `json:"number"`
	URL        string `json:"url"`
	Width      int    `json:"width"`
	Height     int    `json:"height"`
	StorageKey string `json:"storage_key,omitempty"`
}

type ReaderHandler struct {
	pageSvc    *services.PageService
	imageSvc   *services.ImageURLBuilder
	authSvc    *services.AuthService
	accessSvc  *services.AccessResolver
	st         ports.Storage
	rankingSvc *services.RankingService
}

func NewReaderHandler(pageSvc *services.PageService, imageSvc *services.ImageURLBuilder, authSvc *services.AuthService, accessSvc *services.AccessResolver, st ports.Storage, rankingSvc *services.RankingService) *ReaderHandler {
	return &ReaderHandler{pageSvc: pageSvc, imageSvc: imageSvc, authSvc: authSvc, accessSvc: accessSvc, st: st, rankingSvc: rankingSvc}
}

func (h *ReaderHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/chapters/{id}/pages", authz.Public(), h.pages)
	r.HandlePolicy(http.MethodGet, "/api/pages", authz.Public(), h.servePageImage)
	r.HandlePolicy(http.MethodGet, "/api/covers", authz.Public(), h.serveCover)
}

func (h *ReaderHandler) scopeChapter() authz.ScopeFn {
	return func(r *http.Request) (authz.Scope, error) {
		id := chi.URLParam(r, "id")
		if id == "" {
			return authz.Scope{}, errors.New("missing chapter id")
		}
		ch, err := h.accessSvc.ChapterInfo(r.Context(), id)
		if err != nil {
			return authz.Scope{}, err
		}
		gid, err := uuid.Parse(ch.GroupID)
		if err != nil {
			return authz.Scope{}, errors.New("invalid group id")
		}
		return authz.GroupScope(gid), nil
	}
}

func (h *ReaderHandler) requireAuth(w http.ResponseWriter, r *http.Request) (string, bool) {
	userID, ok := h.authSvc.UserIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return "", false
	}
	return userID, true
}

func (h *ReaderHandler) pages(w http.ResponseWriter, r *http.Request) {
	userID, _ := h.authSvc.UserIDFromSession(r) // anonymous allowed for public content
	chapterID := chi.URLParam(r, "id")
	if chapterID == "" {
		http.Error(w, "chapter_id invalido", http.StatusBadRequest)
		return
	}
	slog.Info("pages endpoint chamado", "chapterId", chapterID, "userID", userID)

	variant := r.URL.Query().Get("variant")
	if variant == "" {
		variant = "full"
	}

	// Dica de tamanho do cliente (mobile): ?w=<largura>&format=webp.
	// `w` tem precedência sobre `variant` e é alinhado a um preset no builder.
	width := 0
	if ws := r.URL.Query().Get("w"); ws != "" {
		parsedW, err := strconv.Atoi(ws)
		if err != nil || parsedW <= 0 {
			http.Error(w, "w invalido", http.StatusBadRequest)
			return
		}
		width = parsedW
	}
	format := r.URL.Query().Get("format")
	if format != "" && format != "webp" {
		http.Error(w, "format nao suportado", http.StatusBadRequest)
		return
	}

	// Resolver único de acesso (proteção VIP/early/vip_only)
	can, err := h.accessSvc.CanRead(r.Context(), userID, chapterID)
	if err != nil {
		slog.Error("pages CanRead erro", "chapterId", chapterID, "userID", userID, "err", err)
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if !can {
		slog.Warn("pages acesso negado", "chapterId", chapterID, "userID", userID)
		http.Error(w, "acesso negado a este capitulo", http.StatusForbidden)
		return
	}

	// Registra view (leitura) da serie para o ranking.
	if h.rankingSvc != nil {
		chInfo, err := h.accessSvc.ChapterInfo(r.Context(), chapterID)
		if err == nil && chInfo != nil {
			if err := h.rankingSvc.RecordView(r.Context(), chInfo.SeriesID, userID, r.RemoteAddr, r.UserAgent()); err != nil {
				slog.Warn("falha ao registrar view", "chapterId", chapterID, "seriesId", chInfo.SeriesID, "err", err)
			}
		}
	}

	pages, err := h.pageSvc.List(r.Context(), chapterID)
	if err != nil {
		slog.Error("pages List erro", "chapterId", chapterID, "err", err)
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	slog.Info("pages retornadas", "chapterId", chapterID, "count", len(pages))

	out := make([]PageResponse, len(pages))
	for i, p := range pages {
		pp := ports.Page{
			StorageKey: p.StorageKey,
			Width:      p.Width,
			Height:     p.Height,
			Variant:    variant,
			Access:     "public",
		}
		var u string
		var err error
		if width > 0 || format != "" {
			u, err = h.imageSvc.BuildSized(r.Context(), pp, width, format)
		} else {
			u, err = h.imageSvc.Build(r.Context(), pp, variant)
		}
		if err != nil {
			slog.Warn("pages Build URL erro", "chapterId", chapterID, "pageNumber", p.Number, "err", err)
			u = ""
		}
		out[i] = PageResponse{
			Number:     p.Number,
			URL:        u,
			Width:      p.Width,
			Height:     p.Height,
			StorageKey: p.StorageKey,
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *ReaderHandler) servePageImage(w http.ResponseWriter, r *http.Request) {
	storageKey := r.URL.Query().Get("key")
	slog.Info("servePageImage chamada", "path", r.URL.Path, "key", storageKey, "rawQuery", r.URL.RawQuery)
	if storageKey == "" {
		http.Error(w, "key invalido", http.StatusBadRequest)
		return
	}

	rc, err := h.st.Get(r.Context(), storageKey)
	if err != nil {
		slog.Error("erro ao buscar imagem no storage", "storageKey", storageKey, "err", err)
		http.Error(w, "imagem nao encontrada", http.StatusNotFound)
		return
	}
	defer rc.Close()

	contentType := mime.TypeByExtension("." + filepathExt(storageKey))
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	if _, err := io.Copy(w, rc); err != nil {
		slog.Error("erro ao streamar imagem", "storageKey", storageKey, "err", err)
	}
}

// serveCover gera a URL da capa conforme o pipeline configurado (imgproxy/direct/static)
// e faz redirect para essa URL. O cliente (Next.js Image) seguirá o redirect.
func (h *ReaderHandler) serveCover(w http.ResponseWriter, r *http.Request) {
	storageKey := r.URL.Query().Get("key")
	if storageKey == "" {
		http.Error(w, "key invalido", http.StatusBadRequest)
		return
	}

	// Usa o ImageURLBuilder para gerar a URL correta baseada na config do banco
	// Variante "medium" (480px) é adequada para thumbnails de capa
	pp := ports.Page{
		StorageKey: storageKey,
		Width:      0,
		Height:     0,
		Variant:    "medium",
		Access:     "public",
	}
	coverURL, err := h.imageSvc.Build(r.Context(), pp, "medium")
	if err != nil {
		slog.Error("erro ao gerar URL da capa", "storageKey", storageKey, "err", err)
		http.Error(w, "erro ao gerar URL da capa", http.StatusInternalServerError)
		return
	}

	// Redirect para a URL gerada (imgproxy assinado ou backend proxy direto)
	http.Redirect(w, r, coverURL, http.StatusFound)
}

func filepathExt(path string) string {
	for i := len(path) - 1; i >= 0; i-- {
		if path[i] == '.' {
			return path[i+1:]
		}
		if path[i] == '/' {
			break
		}
	}
	return ""
}

var _ = context.Background
