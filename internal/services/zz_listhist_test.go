package services

import (
	"context"
	"database/sql"
	"testing"
)

func TestListHistDebug(t *testing.T) {
	dsn := "postgres://mangashelf:mangashelf@localhost:5432/mangashelf?sslmode=disable"
	db, _ := sql.Open("postgres", dsn)
	defer db.Close()
	svc := NewReadingHistoryService(db)
	items, cur, err := svc.ListHistory(context.Background(), "5306bd22-f430-4ea5-92bb-81e0a6d9d751", "", 20)
	t.Logf("err=%v items=%d cursor=%s", err, len(items), cur)
	for _, it := range items {
		t.Logf("%+v", it)
	}
}
