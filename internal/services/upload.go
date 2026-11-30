package services

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/mangashelf/mangashelf/internal/jobs"
	"github.com/mangashelf/mangashelf/internal/ports"
	"github.com/mangashelf/mangashelf/internal/uploadstate"
)

const (
	maxFileSize      = 2 * 1024 * 1024 * 1024 // 2 GB
	maxItemsPerBatch = 100
	defaultPartSize  = 8 * 1024 * 1024 // 8 MB
)

var allowedExtensions = map[string]bool{
	".zip":  true,
	".cbz":  true,
	".jpg":  true,
	".jpeg": true,
	".png":  true,
	".webp": true,
	".avif": true,
	".gif":  true,
	".bmp":  true,
	".tiff": true,
	".tif":  true,
}

type UploadBatch struct {
	ID        string `json:"id"`
	SeriesID  string `json:"series_id"`
	UserID    string `json:"user_id"`
	Status    string `json:"status"`
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

type MultipartMetadata struct {
	UploadID   string  `json:"upload_id,omitempty"`
	PartSize   int64   `json:"part_size,omitempty"`
	Confirmed  []int32 `json:"confirmed_parts,omitempty"`
	StorageKey string  `json:"storage_key,omitempty"`
}

type UploadItem struct {
	ID            string `json:"id"`
	BatchID       string `json:"batch_id"`
	OriginalName  string `json:"original_name"`
	ItemType      string `json:"item_type"`
	StorageKey    string `json:"storage_key,omitempty"`
	SizeBytes     int64  `json:"size_bytes,omitempty"`
	UploadedBytes int64  `json:"uploaded_bytes"`
	Status        string `json:"status"`
	ErrorCode     string `json:"error_code,omitempty"`
	ErrorMessage  string `json:"error_message,omitempty"`
	Warning       string `json:"warning,omitempty"`
	ChapterID     string `json:"chapter_id,omitempty"`
	PagesTotal    int    `json:"pages_total"`
	PagesDone     int    `json:"pages_done"`
	HeartbeatAt   string `json:"heartbeat_at,omitempty"`
	CreatedAt     string `json:"created_at"`
	UpdatedAt     string `json:"updated_at"`

	uploadID string
	partSize int64
}

func (it *UploadItem) UploadID() string { return it.uploadID }
func (it *UploadItem) PartSize() int64  { return it.partSize }

type UploadService struct {
	db       sqlDB
	st       ports.MultipartStorage
	enqueuer Enqueuer
}

type Enqueuer interface {
	Enqueue(ctx context.Context, queue string, args any) error
}

type noopEnqueuer struct{}

func (noopEnqueuer) Enqueue(ctx context.Context, queue string, args any) error {
	slog.Info("enqueue (noop)", "queue", queue, "args", args)
	return nil
}

func NewUploadService(db sqlDB, st ports.MultipartStorage) *UploadService {
	return &UploadService{
		db:       db,
		st:       st,
		enqueuer: noopEnqueuer{},
	}
}

func (s *UploadService) SetEnqueuer(e Enqueuer) {
	if e != nil {
		s.enqueuer = e
	}
}

func (s *UploadService) CreateBatch(ctx context.Context, seriesID, userID string) (UploadBatch, error) {
	id := uuid.NewString()
	now := time.Now().UTC()
	_, err := s.db.ExecContext(ctx, `INSERT INTO upload_batches (id, series_id, user_id, status, created_at, updated_at) VALUES ($1,$2,$3,'uploading',$4,$4)`, id, seriesID, userID, now)
	if err != nil {
		return UploadBatch{}, err
	}
	return UploadBatch{ID: id, SeriesID: seriesID, UserID: userID, Status: "uploading", CreatedAt: now.Format(time.RFC3339), UpdatedAt: now.Format(time.RFC3339)}, nil
}

func (s *UploadService) AddItem(ctx context.Context, batchID, name, itemType string, size int64) (UploadItem, error) {
	if size < 0 || size > maxFileSize {
		return UploadItem{}, fmt.Errorf("tamanho de arquivo inválido: máximo %d bytes", maxFileSize)
	}
	if !isAllowedExtension(name) {
		return UploadItem{}, fmt.Errorf("extensão não permitida: use .zip, .cbz ou formatos de imagem (jpg, png, webp, avif, gif, bmp, tiff)")
	}

	var count int
	err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM upload_items WHERE batch_id=$1`, batchID).Scan(&count)
	if err != nil {
		return UploadItem{}, fmt.Errorf("contar itens do lote: %w", err)
	}
	if count >= maxItemsPerBatch {
		return UploadItem{}, fmt.Errorf("limite de %d itens por lote excedido", maxItemsPerBatch)
	}

	itemID := uuid.NewString()
	storageKey := fmt.Sprintf("staging/%s/%s/%s", batchID, itemID, filepath.Base(name))
	now := time.Now().UTC()

	uploadID, err := s.st.CreateMultipart(ctx, storageKey)
	if err != nil {
		return UploadItem{}, fmt.Errorf("iniciar multipart: %w", err)
	}

	partSize := calculatePartSize(size)

	meta := MultipartMetadata{
		UploadID:   uploadID,
		PartSize:   partSize,
		StorageKey: storageKey,
		Confirmed:  []int32{},
	}
	metaJSON, _ := json.Marshal(meta)

	_, err = s.db.ExecContext(ctx, `INSERT INTO upload_items (id, batch_id, original_name, item_type, storage_key, size_bytes, status, warning, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,'uploading',$7,$8,$8)`, itemID, batchID, name, itemType, storageKey, size, string(metaJSON), now)
	if err != nil {
		_ = s.st.AbortMultipart(ctx, storageKey, uploadID)
		return UploadItem{}, err
	}

	presignCount := min(10, int(numParts(size, partSize)))
	urls := make([]string, presignCount)
	for i := 0; i < presignCount; i++ {
		url, err := s.st.PresignPutPart(ctx, storageKey, uploadID, int32(i+1), 15*time.Minute)
		if err != nil {
			return UploadItem{}, fmt.Errorf("assinar parte %d: %w", i+1, err)
		}
		urls[i] = url
	}

	return UploadItem{
		ID:           itemID,
		BatchID:      batchID,
		OriginalName: name,
		ItemType:     itemType,
		StorageKey:   storageKey,
		SizeBytes:    size,
		Status:       "uploading",
		CreatedAt:    now.Format(time.RFC3339),
		UpdatedAt:    now.Format(time.RFC3339),
		uploadID:     uploadID,
		partSize:     partSize,
	}, nil
}

func (s *UploadService) GetItem(ctx context.Context, itemID string) (UploadItem, error) {
	var it UploadItem
	var c, u time.Time
	var warning sql.NullString
	err := s.db.QueryRowContext(ctx, `SELECT id, batch_id, original_name, item_type, COALESCE(storage_key,''), COALESCE(size_bytes,0), COALESCE(uploaded_bytes,0), status, COALESCE(error_code,''), COALESCE(error_message,''), COALESCE(warning,''), COALESCE(chapter_id::text,''), COALESCE(pages_total,0), COALESCE(pages_done,0), COALESCE(heartbeat_at::text,''), created_at, updated_at FROM upload_items WHERE id=$1`, itemID).Scan(&it.ID, &it.BatchID, &it.OriginalName, &it.ItemType, &it.StorageKey, &it.SizeBytes, &it.UploadedBytes, &it.Status, &it.ErrorCode, &it.ErrorMessage, &warning, &it.ChapterID, &it.PagesTotal, &it.PagesDone, &it.HeartbeatAt, &c, &u)
	if err != nil {
		return UploadItem{}, err
	}
	it.CreatedAt = c.Format(time.RFC3339)
	it.UpdatedAt = u.Format(time.RFC3339)
	if warning.Valid {
		it.Warning = warning.String
		var meta MultipartMetadata
		if err := json.Unmarshal([]byte(warning.String), &meta); err == nil {
			it.uploadID = meta.UploadID
			it.partSize = meta.PartSize
		}
	}
	return it, nil
}

func (s *UploadService) GetPresignedParts(ctx context.Context, itemID string, partNumbers []int32) (map[int32]string, error) {
	it, err := s.GetItem(ctx, itemID)
	if err != nil {
		return nil, err
	}
	if !uploadstate.CanTransitionItem(uploadstate.ItemState(it.Status), uploadstate.ItemUploading) && it.Status != "uploading" {
		return nil, fmt.Errorf("item não está em estado de upload: %s", it.Status)
	}
	if it.uploadID == "" {
		return nil, errors.New("upload_id não encontrado; item pode não ter sido iniciado como multipart")
	}

	urls := make(map[int32]string, len(partNumbers))
	for _, pn := range partNumbers {
		if pn <= 0 || pn > int32(numParts(it.SizeBytes, it.partSize)) {
			return nil, fmt.Errorf("número de parte inválido: %d", pn)
		}
		url, err := s.st.PresignPutPart(ctx, it.StorageKey, it.uploadID, pn, 15*time.Minute)
		if err != nil {
			return nil, fmt.Errorf("assinar parte %d: %w", pn, err)
		}
		urls[pn] = url
	}
	return urls, nil
}

func (s *UploadService) ListUploadedParts(ctx context.Context, itemID string) ([]int32, error) {
	it, err := s.GetItem(ctx, itemID)
	if err != nil {
		return nil, err
	}
	var meta MultipartMetadata
	if it.Warning != "" {
		_ = json.Unmarshal([]byte(it.Warning), &meta)
	}
	return meta.Confirmed, nil
}

func (s *UploadService) CompleteItem(ctx context.Context, itemID string, parts []ports.CompletedPart) error {
	it, err := s.GetItem(ctx, itemID)
	if err != nil {
		return err
	}
	if it.Status == "ready" || it.Status == "queued" || it.Status == "processing" {
		return nil
	}
	if !uploadstate.CanTransitionItem(uploadstate.ItemState(it.Status), uploadstate.ItemUploaded) {
		return fmt.Errorf("transição inválida de %s para uploaded", it.Status)
	}
	if it.uploadID == "" {
		return errors.New("upload_id não encontrado")
	}

	if err := s.st.CompleteMultipart(ctx, it.StorageKey, it.uploadID, parts); err != nil {
		return fmt.Errorf("completar multipart: %w", err)
	}

	info, err := s.st.Head(ctx, it.StorageKey)
	if err != nil {
		return fmt.Errorf("verificar tamanho final: %w", err)
	}
	if info.Size != it.SizeBytes {
		return fmt.Errorf("tamanho divergente: esperado %d, recebido %d", it.SizeBytes, info.Size)
	}

	var meta MultipartMetadata
	if it.Warning != "" {
		_ = json.Unmarshal([]byte(it.Warning), &meta)
	}
	for _, p := range parts {
		meta.Confirmed = append(meta.Confirmed, p.PartNumber)
	}
	metaJSON, _ := json.Marshal(meta)

	now := time.Now().UTC()
	_, err = s.db.ExecContext(ctx, `UPDATE upload_items SET status='uploaded', warning=$1, updated_at=$2 WHERE id=$3`, string(metaJSON), now, itemID)
	if err != nil {
		return fmt.Errorf("atualizar status: %w", err)
	}

	if err := s.enqueuer.Enqueue(ctx, "ingest", jobs.IngestItemArgs{ItemID: itemID}); err != nil {
		slog.Error("falha ao enfileirar job de ingestão", "item", itemID, "err", err)
		return fmt.Errorf("enfileirar job: %w", err)
	}

	_, _ = s.db.ExecContext(ctx, `UPDATE upload_items SET status='queued', updated_at=now() WHERE id=$1`, itemID)
	return nil
}

func (s *UploadService) CancelItem(ctx context.Context, itemID string) error {
	it, err := s.GetItem(ctx, itemID)
	if err != nil {
		return err
	}
	if it.Status == "cancelled" {
		return nil
	}
	if !uploadstate.CanTransitionItem(uploadstate.ItemState(it.Status), uploadstate.ItemCancelled) {
		return fmt.Errorf("transição inválida de %s para cancelled", it.Status)
	}
	if it.uploadID != "" {
		_ = s.st.AbortMultipart(ctx, it.StorageKey, it.uploadID)
	}
	if it.StorageKey != "" {
		prefix := filepath.Dir(it.StorageKey) + "/"
		_ = s.st.DeletePrefix(ctx, prefix)
	}
	now := time.Now().UTC()
	_, err = s.db.ExecContext(ctx, `UPDATE upload_items SET status='cancelled', updated_at=$1 WHERE id=$2`, now, itemID)
	return err
}

func (s *UploadService) GetBatch(ctx context.Context, batchID string) (UploadBatch, []UploadItem, error) {
	var b UploadBatch
	var created, updated time.Time
	err := s.db.QueryRowContext(ctx, `SELECT id, series_id, user_id, status, created_at, updated_at FROM upload_batches WHERE id=$1`, batchID).Scan(&b.ID, &b.SeriesID, &b.UserID, &b.Status, &created, &updated)
	if err != nil {
		return UploadBatch{}, nil, err
	}
	b.CreatedAt = created.Format(time.RFC3339)
	b.UpdatedAt = updated.Format(time.RFC3339)
	rows, err := s.db.QueryContext(ctx, `SELECT id, batch_id, original_name, item_type, COALESCE(storage_key,''), COALESCE(size_bytes,0), COALESCE(uploaded_bytes,0), status, COALESCE(error_code,''), COALESCE(error_message,''), COALESCE(warning,''), COALESCE(chapter_id::text,''), COALESCE(pages_total,0), COALESCE(pages_done,0), COALESCE(heartbeat_at::text,''), created_at, updated_at FROM upload_items WHERE batch_id=$1 ORDER BY created_at`, batchID)
	if err != nil {
		return b, nil, err
	}
	defer rows.Close()
	var items []UploadItem
	for rows.Next() {
		var it UploadItem
		var c, u time.Time
		var warning sql.NullString
		if err := rows.Scan(&it.ID, &it.BatchID, &it.OriginalName, &it.ItemType, &it.StorageKey, &it.SizeBytes, &it.UploadedBytes, &it.Status, &it.ErrorCode, &it.ErrorMessage, &warning, &it.ChapterID, &it.PagesTotal, &it.PagesDone, &it.HeartbeatAt, &c, &u); err != nil {
			return b, nil, err
		}
		it.CreatedAt = c.Format(time.RFC3339)
		it.UpdatedAt = u.Format(time.RFC3339)
		if warning.Valid {
			it.Warning = warning.String
			var meta MultipartMetadata
			if err := json.Unmarshal([]byte(warning.String), &meta); err == nil {
				it.uploadID = meta.UploadID
				it.partSize = meta.PartSize
			}
		}
		items = append(items, it)
	}
	return b, items, nil
}

// GetActiveBatchesForSeries lista os lotes de uma série que ainda não chegaram
// a um estado terminal (review/published). Usado pela revisão para reconectar
// ao lote ativo após refresh ou em outra aba.
func (s *UploadService) GetActiveBatchesForSeries(ctx context.Context, seriesID string) ([]UploadBatch, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, series_id, user_id, status, created_at, updated_at FROM upload_batches WHERE series_id=$1 AND status NOT IN ('review','published') ORDER BY created_at DESC`, seriesID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []UploadBatch
	for rows.Next() {
		var b UploadBatch
		var c, u time.Time
		if err := rows.Scan(&b.ID, &b.SeriesID, &b.UserID, &b.Status, &c, &u); err != nil {
			return nil, err
		}
		b.CreatedAt = c.Format(time.RFC3339)
		b.UpdatedAt = u.Format(time.RFC3339)
		out = append(out, b)
	}
	return out, nil
}

// RetryItem reabre um item que falhou: valida a transição failed->queued,
// limpa o erro e reenfileira o job de ingestão (o arquivo continua no staging).
func (s *UploadService) RetryItem(ctx context.Context, itemID string) (UploadItem, error) {
	it, err := s.GetItem(ctx, itemID)
	if err != nil {
		return UploadItem{}, err
	}
	if it.Status != "failed" {
		return UploadItem{}, fmt.Errorf("só é possível reprocessar itens que falharam (estado atual: %s)", it.Status)
	}
	if !uploadstate.CanTransitionItem(uploadstate.ItemState(it.Status), uploadstate.ItemQueued) {
		return UploadItem{}, fmt.Errorf("transição inválida de %s para queued", it.Status)
	}
	now := time.Now().UTC()
	if _, err := s.db.ExecContext(ctx, `UPDATE upload_items SET status='queued', error_code='', error_message='', uploaded_bytes=0, pages_done=0, updated_at=$1 WHERE id=$2`, now, itemID); err != nil {
		return UploadItem{}, err
	}
	if err := s.enqueuer.Enqueue(ctx, "ingest", jobs.IngestItemArgs{ItemID: itemID}); err != nil {
		slog.Error("falha ao reenfileirar job de ingestão", "item", itemID, "err", err)
		return UploadItem{}, fmt.Errorf("enfileirar job: %w", err)
	}
	return s.GetItem(ctx, itemID)
}

func isAllowedExtension(name string) bool {
	ext := strings.ToLower(filepath.Ext(name))
	return allowedExtensions[ext]
}

func calculatePartSize(size int64) int64 {
	if size <= 0 {
		return defaultPartSize
	}
	parts := (size + defaultPartSize - 1) / defaultPartSize
	if parts > 10000 {
		return (size + parts - 1) / parts
	}
	return defaultPartSize
}

func numParts(size, partSize int64) int64 {
	if size <= 0 || partSize <= 0 {
		return 0
	}
	return (size + partSize - 1) / partSize
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}
