package services

import (
	"context"
	"database/sql"
	"errors"
	"testing"
)

// fakeRow implementa rowScanner para testes de dedup.
type fakeRow struct {
	err        error
	chapterID  string
	title      string
	returnRows bool
}

func (f *fakeRow) Scan(dest ...any) error {
	if f.err != nil {
		return f.err
	}
	if !f.returnRows {
		return sql.ErrNoRows
	}
	strIdx := 0
	for _, d := range dest {
		switch v := d.(type) {
		case *string:
			if strIdx == 0 {
				*v = f.chapterID
			} else {
				*v = f.title
			}
			strIdx++
		default:
			return errors.New("tipo de destino não suportado no fake")
		}
	}
	return nil
}

// fakeQueryRowCtx implementa queryRowCtx com comportamento configurável.
type fakeQueryRowCtx struct {
	mode      string // "found", "notfound", "error"
	queryLast string
}

func (f *fakeQueryRowCtx) QueryRowContext(ctx context.Context, query string, args ...any) rowScanner {
	f.queryLast = query
	switch f.mode {
	case "found":
		return &fakeRow{chapterID: "cap-1", title: "Capítulo 1", returnRows: true}
	case "notfound":
		return &fakeRow{returnRows: false}
	case "error":
		return &fakeRow{err: errors.New("banco indisponível")}
	}
	return &fakeRow{returnRows: false}
}

func TestFindDuplicateByChapterHashFound(t *testing.T) {
	db := &fakeQueryRowCtx{mode: "found"}
	id, title, found, err := FindDuplicateByChapterHash(db, "serie-1", "aaaa")
	if err != nil {
		t.Fatalf("erro inesperado: %v", err)
	}
	if !found || id != "cap-1" || title != "Capítulo 1" {
		t.Fatalf("esperado duplicado encontrado, obteve id=%q title=%q found=%v", id, title, found)
	}
}

func TestFindDuplicateByChapterHashNotFound(t *testing.T) {
	db := &fakeQueryRowCtx{mode: "notfound"}
	id, title, found, err := FindDuplicateByChapterHash(db, "serie-1", "aaaa")
	if err != nil {
		t.Fatalf("erro inesperado: %v", err)
	}
	if found || id != "" || title != "" {
		t.Fatalf("esperado não encontrado, obteve id=%q title=%q found=%v", id, title, found)
	}
}

func TestFindDuplicateByChapterHashError(t *testing.T) {
	db := &fakeQueryRowCtx{mode: "error"}
	_, _, _, err := FindDuplicateByChapterHash(db, "serie-1", "aaaa")
	if err == nil {
		t.Fatal("esperado erro de banco")
	}
}

func TestFindDuplicateByChapterHashEmptyHash(t *testing.T) {
	db := &fakeQueryRowCtx{mode: "found"}
	id, title, found, err := FindDuplicateByChapterHash(db, "serie-1", "")
	if err != nil {
		t.Fatalf("erro inesperado: %v", err)
	}
	if found || id != "" || title != "" {
		t.Fatalf("hash vazio não deve consultar o banco")
	}
	if db.queryLast != "" {
		t.Fatal("nenhuma consulta deveria ser feita para hash vazio")
	}
}
