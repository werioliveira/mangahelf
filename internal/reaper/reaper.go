// Package reaper implementa o processo de limpeza: aborta multiparts
// abandonados, marca lotes parados e remove objetos órfãos do storage.
package reaper

import (
	"context"
	"database/sql"
	"encoding/json"
	"io"
	"log/slog"
	"strings"
	"time"

	"github.com/mangashelf/mangashelf/internal/observability"
	"github.com/mangashelf/mangashelf/internal/ports"
)

// multipartMetadata é a cópia do metadata persistido em upload_items.warning.
type multipartMetadata struct {
	UploadID   string  `json:"upload_id"`
	PartSize   int64   `json:"part_size"`
	StorageKey string  `json:"storage_key"`
	Confirmed  []int32 `json:"confirmed_parts"`
}

type queryRows interface {
	Next() bool
	Scan(dest ...any) error
	Close() error
	Err() error
}

type queryer interface {
	QueryContext(ctx context.Context, query string, args ...any) (queryRows, error)
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

// SQLQueryer adapta *sql.DB para a interface queryer do reaper.
type SQLQueryer struct{ db *sql.DB }

// NewSQLQueryer cria um SQLQueryer a partir de um *sql.DB.
func NewSQLQueryer(db *sql.DB) SQLQueryer { return SQLQueryer{db: db} }

func (s SQLQueryer) QueryContext(ctx context.Context, query string, args ...any) (queryRows, error) {
	return s.db.QueryContext(ctx, query, args...)
}
func (s SQLQueryer) ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error) {
	return s.db.ExecContext(ctx, query, args...)
}

type Options struct {
	StaleBatchHours  time.Duration
	AbandonedHours   time.Duration
	OrphanPrefix     string
	OrphanMaxKeysPerRun int
}

func defaultOptions() Options {
	return Options{
		StaleBatchHours:    24 * time.Hour,
		AbandonedHours:     1 * time.Hour,
		OrphanPrefix:       "staging/",
		OrphanMaxKeysPerRun: 10000,
	}
}

type Reaper struct {
	db  queryer
	st  ports.MultipartStorage
	log *slog.Logger
	opt Options
}

func New(db queryer, st ports.MultipartStorage, log *slog.Logger, opt Options) *Reaper {
	if log == nil {
		log = slog.New(slog.NewTextHandler(io.Discard, nil))
	}
	if opt.StaleBatchHours == 0 {
		opt.StaleBatchHours = defaultOptions().StaleBatchHours
	}
	if opt.AbandonedHours == 0 {
		opt.AbandonedHours = defaultOptions().AbandonedHours
	}
	if opt.OrphanPrefix == "" {
		opt.OrphanPrefix = defaultOptions().OrphanPrefix
	}
	return &Reaper{db: db, st: st, log: log, opt: opt}
}

// RunOnce executa uma varredura de limpeza completa.
func (r *Reaper) RunOnce(ctx context.Context) error {
	if err := r.abortAbandonedMultiparts(ctx); err != nil {
		r.log.Error("reaper: falha ao abortar multiparts abandonados", "err", err)
	}
	if err := r.markStaleBatches(ctx); err != nil {
		r.log.Error("reaper: falha ao marcar lotes parados", "err", err)
	}
	if err := r.deleteOrphanObjects(ctx); err != nil {
		r.log.Error("reaper: falha ao remover objetos órfãos", "err", err)
	}
	return nil
}

func dirOfKey(key string) string {
	if i := strings.LastIndex(key, "/"); i >= 0 {
		return key[:i+1]
	}
	return ""
}

func (r *Reaper) abortAbandonedMultiparts(ctx context.Context) error {
	since := time.Now().UTC().Add(-r.opt.AbandonedHours)
	rows, err := r.db.QueryContext(ctx,
		`SELECT id, batch_id, storage_key, warning FROM upload_items
		 WHERE status=$1 AND updated_at < $2`,
		"uploading", since,
	)
	if err != nil {
		return err
	}
	defer rows.Close()

	for rows.Next() {
		var id, batchID, storageKey, warning string
		if err := rows.Scan(&id, &batchID, &storageKey, &warning); err != nil {
			return err
		}

		uploadID := parseMultipartMetadata(warning).UploadID
		result := "ok"

		if uploadID == "" {
			// Dívida (Etapa 3): upload_id não persistido no item. Não é possível
			// abortar o multipart no storage; apenas limpamos o prefixo e
			// marcamos o item. Documentado no RUNBOOK.
			result = "upload_id_nao_persistido"
			r.log.Warn("reaper: item sem upload_id persistido; não foi possível abortar multipart",
				observability.AttrBatch(batchID), observability.AttrItem(id),
				slog.String("storage_key", storageKey),
			)
		} else if err := r.st.AbortMultipart(ctx, storageKey, uploadID); err != nil {
			result = "abort_falhou"
			r.log.Warn("reaper: falha ao abortar multipart",
				observability.AttrBatch(batchID), observability.AttrItem(id),
				slog.String("upload_id", uploadID), slog.String("err", err.Error()),
			)
		} else {
			r.log.Info("reaper: multipart abandonado abortado",
				observability.AttrBatch(batchID), observability.AttrItem(id),
				slog.String("upload_id", uploadID),
			)
		}

		prefix := dirOfKey(storageKey)
		if err := r.st.DeletePrefix(ctx, prefix); err != nil {
			r.log.Warn("reaper: falha ao limpar prefixo do item",
				observability.AttrBatch(batchID), observability.AttrItem(id),
				slog.String("prefix", prefix), slog.String("err", err.Error()),
			)
		}

		if _, err := r.db.ExecContext(ctx,
			`UPDATE upload_items SET status='cancelled', error_message=$1, updated_at=now() WHERE id=$2`,
			"multipart abandonado abortado pelo reaper", id,
		); err != nil {
			return err
		}

		observability.LogReaperAction(r.log, batchID, id, "abort_multipart", result)
		observability.IncReaperAction("abort_multipart", result)
	}
	return rows.Err()
}

func (r *Reaper) markStaleBatches(ctx context.Context) error {
	since := time.Now().UTC().Add(-r.opt.StaleBatchHours)
	result, err := r.db.ExecContext(ctx,
		`UPDATE upload_batches SET status='failed', updated_at=now()
		 WHERE status='uploading' AND updated_at < $1`,
		since,
	)
	if err != nil {
		return err
	}
	n, _ := result.RowsAffected()
	r.log.Info("reaper: lotes parados marcados como failed", slog.Int64("lotes", n))
	observability.IncReaperAction("mark_stale_batch", "ok")
	return nil
}

func (r *Reaper) deleteOrphanObjects(ctx context.Context) error {
	rows, err := r.db.QueryContext(ctx,
		`SELECT id, storage_key FROM upload_items WHERE storage_key IS NOT NULL`,
	)
	if err != nil {
		return err
	}
	defer rows.Close()

	referenced := map[string]bool{}
	for rows.Next() {
		var id, storageKey string
		if err := rows.Scan(&id, &storageKey); err != nil {
			return err
		}
		if storageKey != "" {
			referenced[dirOfKey(storageKey)] = true
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}

	objs, err := r.st.List(ctx, r.opt.OrphanPrefix)
	if err != nil {
		return err
	}

	byDir := map[string][]string{}
	var loose []string
	for _, obj := range objs {
		key := obj.Key
		if !strings.HasPrefix(key, r.opt.OrphanPrefix) {
			continue
		}
		dir := dirOfKey(key)
		if dir != "" && strings.HasPrefix(dir, r.opt.OrphanPrefix) && dir != r.opt.OrphanPrefix {
			byDir[dir] = append(byDir[dir], key)
		} else {
			loose = append(loose, key)
		}
	}

	deleted := 0
	for dir, keys := range byDir {
		if referenced[dir] {
			continue // item ainda existe no banco; mantém o prefixo
		}
		if err := r.st.DeletePrefix(ctx, dir); err != nil {
			r.log.Warn("reaper: falha ao remover prefixo órfão",
				slog.String("prefix", dir), slog.String("err", err.Error()),
			)
			observability.IncReaperAction("delete_orphan_prefix", "falhou")
			continue
		}
		deleted += len(keys)
		r.log.Info("reaper: prefixo órfão removido", slog.String("prefix", dir), slog.Int("objetos", len(keys)))
		observability.LogReaperAction(r.log, "", "", "delete_orphan_prefix", "ok")
		observability.IncReaperAction("delete_orphan_prefix", "ok")
	}

	for _, key := range loose {
		if err := r.st.Delete(ctx, key); err != nil {
			r.log.Warn("reaper: falha ao remover objeto órfão solto", slog.String("key", key), slog.String("err", err.Error()))
			observability.IncReaperAction("delete_orphan_object", "falhou")
			continue
		}
		deleted++
		observability.IncReaperAction("delete_orphan_object", "ok")
	}

	r.log.Info("reaper: objetos órfãos removidos", slog.Int("total", deleted))
	return nil
}

func parseMultipartMetadata(warning string) multipartMetadata {
	var meta multipartMetadata
	if warning == "" {
		return meta
	}
	if err := json.Unmarshal([]byte(warning), &meta); err != nil {
		return meta
	}
	return meta
}
