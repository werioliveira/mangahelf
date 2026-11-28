package httpapi

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/ports"
	"github.com/mangashelf/mangashelf/internal/realtime"
	"github.com/mangashelf/mangashelf/internal/services"
)

type UploadHandler struct {
	svc     *services.UploadService
	authSvc *services.AuthService
	st      ports.MultipartStorage
	db      *sql.DB
	bc      realtime.Broadcaster
}

func NewUploadHandler(svc *services.UploadService, authSvc *services.AuthService, st ports.MultipartStorage, db *sql.DB, bc realtime.Broadcaster) *UploadHandler {
	if bc == nil {
		bc = realtime.NewLocal()
	}
	return &UploadHandler{svc: svc, authSvc: authSvc, st: st, db: db, bc: bc}
}

func (h *UploadHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodPost, "/admin/batches", authz.Require(authz.MediaUpload, authz.GlobalScopeFn()), h.createBatch)
	r.HandlePolicy(http.MethodPost, "/admin/batches/{id}/items", authz.Require(authz.MediaUpload, authz.GlobalScopeFn()), h.addItem)
	r.HandlePolicy(http.MethodPost, "/admin/batches/{id}/items/{item}/parts", authz.Require(authz.MediaUpload, authz.GlobalScopeFn()), h.getPresignedParts)
	r.HandlePolicy(http.MethodGet, "/admin/batches/{id}/items/{item}/parts", authz.Require(authz.MediaManage, authz.GlobalScopeFn()), h.listUploadedParts)
	r.HandlePolicy(http.MethodPost, "/admin/batches/{id}/items/{item}/complete", authz.Require(authz.MediaUpload, authz.GlobalScopeFn()), h.completeItem)
	r.HandlePolicy(http.MethodPost, "/admin/batches/{id}/items/{item}/cancel", authz.Require(authz.MediaUpload, authz.GlobalScopeFn()), h.cancelItem)
	r.HandlePolicy(http.MethodGet, "/admin/batches/{id}", authz.Require(authz.MediaManage, authz.GlobalScopeFn()), h.getBatch)
	r.HandlePolicy(http.MethodGet, "/admin/batches/{id}/events", authz.Require(authz.MediaManage, authz.GlobalScopeFn()), h.events)
}

func (h *UploadHandler) createBatch(w http.ResponseWriter, r *http.Request) {
	var in struct {
		SeriesID string `json:"series_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	userID, ok := h.authSvc.UserIDFromSession(r)
	if !ok {
		http.Error(w, "usuario nao autenticado", http.StatusUnauthorized)
		return
	}
	b, err := h.svc.CreateBatch(r.Context(), in.SeriesID, userID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusCreated, b)
}

func (h *UploadHandler) addItem(w http.ResponseWriter, r *http.Request) {
	batchID := chi.URLParam(r, "id")
	var in struct {
		OriginalName string `json:"original_name"`
		SizeBytes    int64  `json:"size_bytes"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if in.OriginalName == "" {
		http.Error(w, "original_name obrigatorio", http.StatusBadRequest)
		return
	}
	if in.SizeBytes < 0 {
		http.Error(w, "size_bytes invalido", http.StatusBadRequest)
		return
	}

	itemType := itemTypeFromFilename(in.OriginalName)
	it, err := h.svc.AddItem(r.Context(), batchID, in.OriginalName, itemType, in.SizeBytes)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	presignCount := min(10, int(numParts(it.SizeBytes, it.PartSize())))
	urls := make([]string, presignCount)
	for i := 0; i < presignCount; i++ {
		url, err := h.st.PresignPutPart(r.Context(), it.StorageKey, it.UploadID(), int32(i+1), 15*time.Minute)
		if err != nil {
			http.Error(w, fmt.Sprintf("assinar parte %d: %v", i+1, err), http.StatusInternalServerError)
			return
		}
		urls[i] = url
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"item_id":      it.ID,
		"upload_id":    it.UploadID(),
		"part_size":    it.PartSize(),
		"storage_key":  it.StorageKey,
		"presigned_urls": urls,
	})
}

func (h *UploadHandler) getPresignedParts(w http.ResponseWriter, r *http.Request) {
	itemID := chi.URLParam(r, "item")
	var in struct {
		Parts []int32 `json:"parts"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if len(in.Parts) == 0 {
		http.Error(w, "lista de partes vazia", http.StatusBadRequest)
		return
	}

	urls, err := h.svc.GetPresignedParts(r.Context(), itemID, in.Parts)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"urls": urls})
}

func (h *UploadHandler) listUploadedParts(w http.ResponseWriter, r *http.Request) {
	itemID := chi.URLParam(r, "item")
	parts, err := h.svc.ListUploadedParts(r.Context(), itemID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"parts": parts})
}

func (h *UploadHandler) completeItem(w http.ResponseWriter, r *http.Request) {
	itemID := chi.URLParam(r, "item")
	var in struct {
		Parts []struct {
			PartNumber int32  `json:"part_number"`
			ETag       string `json:"etag"`
		} `json:"parts"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if len(in.Parts) == 0 {
		http.Error(w, "lista de partes vazia", http.StatusBadRequest)
		return
	}

	parts := make([]ports.CompletedPart, len(in.Parts))
	for i, p := range in.Parts {
		parts[i] = ports.CompletedPart{PartNumber: p.PartNumber, ETag: p.ETag}
	}

	if err := h.svc.CompleteItem(r.Context(), itemID, parts); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	var batchID string
	_ = h.db.QueryRowContext(r.Context(), `SELECT batch_id FROM upload_items WHERE id=$1`, itemID).Scan(&batchID)
	if batchID != "" {
		_ = h.bc.Publish(r.Context(), realtime.ChannelForBatch(batchID), realtime.Event{Item: map[string]any{"id": itemID, "status": "queued"}})
	}
	w.WriteHeader(http.StatusAccepted)
}

func (h *UploadHandler) cancelItem(w http.ResponseWriter, r *http.Request) {
	itemID := chi.URLParam(r, "item")
	if err := h.svc.CancelItem(r.Context(), itemID); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	var batchID string
	_ = h.db.QueryRowContext(r.Context(), `SELECT batch_id FROM upload_items WHERE id=$1`, itemID).Scan(&batchID)
	if batchID != "" {
		_ = h.bc.Publish(r.Context(), realtime.ChannelForBatch(batchID), realtime.Event{Item: map[string]any{"id": itemID, "status": "cancelled"}})
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *UploadHandler) getBatch(w http.ResponseWriter, r *http.Request) {
	batchID := chi.URLParam(r, "id")
	b, items, err := h.svc.GetBatch(r.Context(), batchID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"batch": b, "items": items})
}

func (h *UploadHandler) events(w http.ResponseWriter, r *http.Request) {
	batchID := chi.URLParam(r, "id")
	if _, err := uuid.Parse(batchID); err != nil {
		http.Error(w, "batch_id invalido", http.StatusBadRequest)
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	fl, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming not supported", http.StatusInternalServerError)
		return
	}

	emit := func(event, data string) {
		fmt.Fprintf(w, "event: %s\ndata: %s\n\n", event, data)
		fl.Flush()
	}

	snapshot := func() {
		rows, _ := h.db.QueryContext(r.Context(), `SELECT id, status, error_message FROM upload_items WHERE batch_id=$1 ORDER BY created_at`, batchID)
		type itemStatus struct {
			id           string
			status       string
			errorMessage string
		}
		var items []itemStatus
		if rows != nil {
			for rows.Next() {
				var it itemStatus
				if err := rows.Scan(&it.id, &it.status, &it.errorMessage); err == nil {
					items = append(items, it)
				}
			}
			rows.Close()
		}
		for _, it := range items {
			payload, _ := json.Marshal(map[string]any{"id": it.id, "status": it.status, "error_message": it.errorMessage})
			emit("item", string(payload))
		}
		var batchStatus string
		_ = h.db.QueryRowContext(r.Context(), `SELECT status FROM upload_batches WHERE id=$1`, batchID).Scan(&batchStatus)
		emit("batch", `{"status":"`+batchStatus+`"}`)
	}

	// Last-Event-ID: sempre reenvia snapshot.
	_ = r.Header.Get("Last-Event-ID")
	snapshot()

	ch, cancel, err := h.bc.Subscribe(r.Context(), realtime.ChannelForBatch(batchID))
	if err != nil {
		// fallback polling
		ticker := time.NewTicker(time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-r.Context().Done():
				return
			case <-ticker.C:
				snapshot()
			}
		}
	}
	defer cancel()

	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case ev := <-ch:
			if ev.Item != nil {
				b, _ := json.Marshal(ev.Item)
				emit("item", string(b))
			}
			if ev.Batch != nil {
				b, _ := json.Marshal(ev.Batch)
				emit("batch", string(b))
			}
		case <-ticker.C:
			// fallback polling to cover worker updates
			snapshot()
		}
	}
}

func itemTypeFromFilename(filename string) string {
	ext := strings.ToLower(filepath.Ext(filename))
	switch ext {
	case ".zip", ".cbz":
		return "archive"
	case ".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".bmp", ".tiff", ".tif":
		return "image"
	default:
		return "archive"
	}
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func numParts(size, partSize int64) int64 {
	if size <= 0 || partSize <= 0 {
		return 0
	}
	return (size + partSize - 1) / partSize
}
