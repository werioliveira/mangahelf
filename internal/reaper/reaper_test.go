package reaper

import (
	"context"
	"database/sql"
	"errors"
	"io"
	"log/slog"
	"reflect"
	"testing"
	"time"

	"github.com/mangashelf/mangashelf/internal/ports"
)

type fakeStorage struct {
	aborted   []struct{ key, uploadID string }
	deleted   []string
	deletedPF []string
	listed    []ports.ObjectInfo
	listErr   error
	err       error
}

func (f *fakeStorage) Put(ctx context.Context, key string, r io.Reader, size int64) error { return f.err }
func (f *fakeStorage) Get(ctx context.Context, key string) (io.ReadSeekCloser, error)      { return nil, f.err }
func (f *fakeStorage) Delete(ctx context.Context, key string) error {
	f.deleted = append(f.deleted, key)
	return f.err
}
func (f *fakeStorage) Presign(ctx context.Context, key string, op ports.Op, ttl time.Duration) (string, error) {
	return "", f.err
}
func (f *fakeStorage) List(ctx context.Context, prefix string) ([]ports.ObjectInfo, error) {
	return f.listed, f.listErr
}
func (f *fakeStorage) Stat(ctx context.Context, key string) (ports.ObjectInfo, error)   { return ports.ObjectInfo{}, f.err }
func (f *fakeStorage) Head(ctx context.Context, key string) (ports.ObjectInfo, error)   { return ports.ObjectInfo{}, f.err }
func (f *fakeStorage) CreateMultipart(ctx context.Context, key string) (string, error)  { return "", f.err }
func (f *fakeStorage) PresignPutPart(ctx context.Context, key, uploadID string, partNumber int32, ttl time.Duration) (string, error) {
	return "", f.err
}
func (f *fakeStorage) CompleteMultipart(ctx context.Context, key, uploadID string, parts []ports.CompletedPart) error {
	return f.err
}
func (f *fakeStorage) AbortMultipart(ctx context.Context, key, uploadID string) error {
	f.aborted = append(f.aborted, struct{ key, uploadID string }{key, uploadID})
	return f.err
}
func (f *fakeStorage) Copy(ctx context.Context, srcKey, dstKey string) error { return f.err }
func (f *fakeStorage) DeletePrefix(ctx context.Context, prefix string) error {
	f.deletedPF = append(f.deletedPF, prefix)
	return f.err
}

type fakeRows struct {
	cols []string
	vals [][]any
	i    int
	err  error
}

func (f *fakeRows) Next() bool {
	if f.err != nil {
		return false
	}
	f.i++
	return f.i <= len(f.vals)
}
func (f *fakeRows) Scan(dest ...any) error {
	if f.i-1 < 0 || f.i-1 >= len(f.vals) {
		return sql.ErrNoRows
	}
	row := f.vals[f.i-1]
	if len(dest) != len(row) {
		return errors.New("contagem de colunas divergente")
	}
	for i, d := range dest {
		if err := scanCell(d, row[i]); err != nil {
			return err
		}
	}
	return nil
}
func (f *fakeRows) Close() error { return nil }
func (f *fakeRows) Err() error   { return f.err }
func (f *fakeRows) Columns() []string { return f.cols }

func scanCell(dest any, val any) error {
	switch d := dest.(type) {
	case *string:
		*d = asString(val)
	case *[]byte:
		*d = asBytes(val)
	case *sql.NullString:
		d.String = asString(val)
		d.Valid = val != nil
	case *sql.NullInt64:
		switch v := val.(type) {
		case int64:
			d.Int64 = v; d.Valid = true
		case nil:
			d.Valid = false
		default:
			return errors.New("tipo não suportado")
		}
	case *sql.NullBool:
		switch v := val.(type) {
		case bool:
			d.Bool = v; d.Valid = true
		case nil:
			d.Valid = false
		default:
			return errors.New("tipo não suportado")
		}
	case *sql.NullTime:
		switch v := val.(type) {
		case time.Time:
			d.Time = v; d.Valid = true
		case nil:
			d.Valid = false
		default:
			return errors.New("tipo não suportado")
		}
	default:
		return errors.New("tipo de destino não suportado no fake")
	}
	return nil
}

func asString(v any) string {
	if v == nil {
		return ""
	}
	switch s := v.(type) {
	case string:
		return s
	case []byte:
		return string(s)
	}
	return ""
}

func asBytes(v any) []byte {
	if v == nil {
		return nil
	}
	switch b := v.(type) {
	case []byte:
		return b
	case string:
		return []byte(b)
	}
	return nil
}

type fakeResult struct {
	n   int64
	err error
}

func (f fakeResult) LastInsertId() (int64, error) { return 0, errors.New("not supported") }
func (f fakeResult) RowsAffected() (int64, error)   { return f.n, f.err }

type fakeDB struct {
	queryFunc func(ctx context.Context, query string, args ...any) (*fakeRows, error)
	execFunc  func(ctx context.Context, query string, args ...any) (fakeResult, error)
}

func (f *fakeDB) QueryContext(ctx context.Context, query string, args ...any) (queryRows, error) {
	return f.queryFunc(ctx, query, args)
}

func (f *fakeDB) ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error) {
	return f.execFunc(ctx, query, args...)
}

// fakeQueryRows devolve *fakeRows vazios para não depender de *sql.Rows.
func emptyRows() *fakeRows { return &fakeRows{} }

func TestReaperAbortsAbandonedMultipartWithUploadID(t *testing.T) {
	var cancelled []string

	db := &fakeDB{
		queryFunc: func(ctx context.Context, query string, args ...any) (*fakeRows, error) {
			if stringsContains(query, "status=$1") {
				return &fakeRows{
					cols: []string{"id", "batch_id", "storage_key", "warning"},
					vals: [][]any{
						{"item-1", "batch-1", "staging/b1/i1/cbz.cbz", `{"upload_id":"upp-1","part_size":8388608}`},
					},
				}, nil
			}
			return emptyRows(), nil
		},
		execFunc: func(ctx context.Context, query string, args ...any) (fakeResult, error) {
			if stringsContains(query, "UPDATE upload_items SET status='cancelled'") {
				cancelled = append(cancelled, asString(args[1]))
				return fakeResult{n: 1}, nil
			}
			return fakeResult{n: 1}, nil
		},
	}
	st := &fakeStorage{
		aborted:  nil,
		deletedPF: nil,
	}
	_ = st

	// Captura chamadas via closures
	storage := &fakeStorage{}
	db.queryFunc = func(ctx context.Context, query string, args ...any) (*fakeRows, error) {
		if stringsContains(query, "status=$1") {
			return &fakeRows{
				cols: []string{"id", "batch_id", "storage_key", "warning"},
				vals: [][]any{
					{"item-1", "batch-1", "staging/b1/i1/cbz.cbz", `{"upload_id":"upp-1","part_size":8388608}`},
				},
			}, nil
		}
		return emptyRows(), nil
	}
	db.execFunc = func(ctx context.Context, query string, args ...any) (fakeResult, error) {
		if stringsContains(query, "UPDATE upload_items SET status='cancelled'") {
			cancelled = append(cancelled, asString(args[1]))
			return fakeResult{n: 1}, nil
		}
		return fakeResult{n: 1}, nil
	}
	storage.aborted = nil
	storage.deletedPF = nil

	r := New(db, storage, slogTest(), Options{AbandonedHours: 1 * time.Hour})
	if err := r.RunOnce(context.Background()); err != nil {
		t.Fatalf("RunOnce falhou: %v", err)
	}

	if len(storage.aborted) != 1 || storage.aborted[0].uploadID != "upp-1" || storage.aborted[0].key != "staging/b1/i1/cbz.cbz" {
		t.Fatalf("esperado abortar multipart upp-1, obteve %+v", storage.aborted)
	}
	if len(storage.deletedPF) != 1 || storage.deletedPF[0] != "staging/b1/i1/" {
		t.Fatalf("esperado deletar prefixo staging/b1/i1/, obteve %+v", storage.deletedPF)
	}
	if len(cancelled) != 1 || cancelled[0] != "item-1" {
		t.Fatalf("esperado item-1 cancelado, obteve %v", cancelled)
	}
}

func TestReaperItemWithoutUploadIDStillCleaned(t *testing.T) {
	var cancelled []string
	storage := &fakeStorage{}
	db := &fakeDB{
		queryFunc: func(ctx context.Context, query string, args ...any) (*fakeRows, error) {
			if stringsContains(query, "status=$1") {
				return &fakeRows{
					cols: []string{"id", "batch_id", "storage_key", "warning"},
					vals: [][]any{
						{"item-2", "batch-2", "staging/b2/i2/cbz.cbz", `{}`},
					},
				}, nil
			}
			return emptyRows(), nil
		},
		execFunc: func(ctx context.Context, query string, args ...any) (fakeResult, error) {
			if stringsContains(query, "UPDATE upload_items SET status='cancelled'") {
				cancelled = append(cancelled, asString(args[1]))
				return fakeResult{n: 1}, nil
			}
			return fakeResult{n: 1}, nil
		},
	}
	r := New(db, storage, slogTest(), Options{AbandonedHours: 1 * time.Hour})
	if err := r.RunOnce(context.Background()); err != nil {
		t.Fatalf("RunOnce falhou: %v", err)
	}
	if len(storage.aborted) != 0 {
		t.Fatalf("não deveria abortar multipart sem upload_id, obteve %+v", storage.aborted)
	}
	if len(storage.deletedPF) != 1 || storage.deletedPF[0] != "staging/b2/i2/" {
		t.Fatalf("esperado limpar prefixo mesmo sem upload_id, obteve %+v", storage.deletedPF)
	}
	if len(cancelled) != 1 || cancelled[0] != "item-2" {
		t.Fatalf("esperado item-2 cancelado, obteve %v", cancelled)
	}
}

func TestReaperMarksStaleBatches(t *testing.T) {
	var marked []string
	db := &fakeDB{
		queryFunc: func(ctx context.Context, query string, args ...any) (*fakeRows, error) {
			return emptyRows(), nil
		},
		execFunc: func(ctx context.Context, query string, args ...any) (fakeResult, error) {
			if stringsContains(query, "UPDATE upload_batches SET status='failed'") {
				marked = append(marked, asString(args[0]))
				return fakeResult{n: 2}, nil
			}
			return fakeResult{n: 0}, nil
		},
	}
	r := New(db, &fakeStorage{}, slogTest(), Options{StaleBatchHours: 24 * time.Hour})
	if err := r.RunOnce(context.Background()); err != nil {
		t.Fatalf("RunOnce falhou: %v", err)
	}
	if len(marked) != 1 {
		t.Fatalf("esperado 1 execução de marcação de lotes, obteve %d", len(marked))
	}
}

func TestReaperDeletesOrphanPrefixes(t *testing.T) {
	storage := &fakeStorage{}
	db := &fakeDB{
		queryFunc: func(ctx context.Context, query string, args ...any) (*fakeRows, error) {
			if stringsContains(query, "storage_key IS NOT NULL") {
				return &fakeRows{
					cols: []string{"id", "storage_key"},
					vals: [][]any{
						{"item-1", "staging/b1/i1/cbz.cbz"}, // referenciado -> mantém
					},
				}, nil
			}
			return emptyRows(), nil
		},
		execFunc: func(ctx context.Context, query string, args ...any) (fakeResult, error) {
			return fakeResult{n: 0}, nil
		},
	}
	storage.listed = []ports.ObjectInfo{
		{Key: "staging/b1/i1/cbz.cbz"},
		{Key: "staging/b9/orphan/cbz.cbz"},
		{Key: "staging/loose.txt"},
	}
	storage.deletedPF = nil

	r := New(db, storage, slogTest(), Options{OrphanPrefix: "staging/"})
	if err := r.RunOnce(context.Background()); err != nil {
		t.Fatalf("RunOnce falhou: %v", err)
	}

	if len(storage.deletedPF) != 1 || storage.deletedPF[0] != "staging/b9/orphan/" {
		t.Fatalf("esperado deletar prefixo órfão staging/b9/orphan/, obteve %+v", storage.deletedPF)
	}
	if len(storage.deleted) != 1 || storage.deleted[0] != "staging/loose.txt" {
		t.Fatalf("esperado deletar arquivo solto staging/loose.txt, obteve %+v", storage.deleted)
	}
}

func TestReaperKeepsReferencedPrefix(t *testing.T) {
	storage := &fakeStorage{
		listed: []ports.ObjectInfo{{Key: "staging/b1/i1/cbz.cbz"}},
	}
	db := &fakeDB{
		queryFunc: func(ctx context.Context, query string, args ...any) (*fakeRows, error) {
			if stringsContains(query, "storage_key IS NOT NULL") {
				return &fakeRows{
					cols: []string{"id", "storage_key"},
					vals: [][]any{{"item-1", "staging/b1/i1/cbz.cbz"}},
				}, nil
			}
			return emptyRows(), nil
		},
		execFunc: func(ctx context.Context, query string, args ...any) (fakeResult, error) {
			return fakeResult{n: 0}, nil
		},
	}
	r := New(db, storage, slogTest(), Options{OrphanPrefix: "staging/"})
	if err := r.RunOnce(context.Background()); err != nil {
		t.Fatalf("RunOnce falhou: %v", err)
	}
	if len(storage.deletedPF) != 0 {
		t.Fatalf("prefixo referenciado não deveria ser removido, obteve %+v", storage.deletedPF)
	}
}

func slogTest() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func stringsContains(s, sub string) bool { return reflect.ValueOf(s).String() != "" && len(s) >= len(sub) && (len(sub) == 0 || stringsIndex(s, sub) >= 0) }

func stringsIndex(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}
