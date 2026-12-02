package services

import (
	"context"
	"testing"

	"github.com/google/uuid"
	_ "github.com/lib/pq"
)

func newUniqueSlug(prefix string) string {
	return prefix + "-" + uuid.New().String()
}

func TestRatingServiceRateAndAggregate(t *testing.T) {
	db := requireDB(t)
	ctx := context.Background()

	userID := ensureUser(ctx, db, t)
	seriesID := insertSeries(ctx, db, t, newUniqueSlug("rating-agg"))

	svc := NewRatingService(db)

	avg, count, err := svc.GetAggregate(ctx, seriesID)
	if err != nil {
		t.Fatalf("GetAggregate nao deve falhar: %v", err)
	}
	if avg != 0 || count != 0 {
		t.Fatalf("agregacao vazia esperada 0/0, obteve avg=%v count=%v", avg, count)
	}

	if ur, err := svc.GetRating(ctx, userID, seriesID); err != nil {
		t.Fatalf("GetRating nao deve falhar: %v", err)
	} else if ur != nil {
		t.Fatalf("esperado nil, obteve %v", *ur)
	}

	if err := svc.Rate(ctx, userID, seriesID, 5); err != nil {
		t.Fatalf("Rate falhou: %v", err)
	}
	avg, count, err = svc.GetAggregate(ctx, seriesID)
	if err != nil {
		t.Fatalf("GetAggregate falhou: %v", err)
	}
	if avg != 5 || count != 1 {
		t.Fatalf("esperado avg=5 count=1, obteve avg=%v count=%v", avg, count)
	}
	if ur, err := svc.GetRating(ctx, userID, seriesID); err != nil || ur == nil || *ur != 5 {
		t.Fatalf("esperado user rating 5, obteve %v err=%v", ur, err)
	}

	userID2 := ensureUser(ctx, db, t)
	if err := svc.Rate(ctx, userID2, seriesID, 3); err != nil {
		t.Fatalf("Rate usuario 2 falhou: %v", err)
	}
	avg, count, err = svc.GetAggregate(ctx, seriesID)
	if err != nil {
		t.Fatalf("GetAggregate falhou: %v", err)
	}
	if avg != 4 || count != 2 {
		t.Fatalf("esperado avg=4 count=2, obteve avg=%v count=%v", avg, count)
	}

	if err := svc.Rate(ctx, userID, seriesID, 2); err != nil {
		t.Fatalf("Rate alteracao falhou: %v", err)
	}
	avg, count, err = svc.GetAggregate(ctx, seriesID)
	if err != nil {
		t.Fatalf("GetAggregate falhou: %v", err)
	}
	if avg != 2.5 || count != 2 {
		t.Fatalf("esperado avg=2.5 count=2, obteve avg=%v count=%v", avg, count)
	}
	if ur, err := svc.GetRating(ctx, userID, seriesID); err != nil || ur == nil || *ur != 2 {
		t.Fatalf("esperado user rating 2 apos upsert, obteve %v err=%v", ur, err)
	}
}

func TestRatingServiceValidacoes(t *testing.T) {
	db := requireDB(t)
	ctx := context.Background()

	userID := ensureUser(ctx, db, t)
	seriesID := insertSeries(ctx, db, t, newUniqueSlug("rating-val"))
	svc := NewRatingService(db)

	for _, rating := range []int{0, 6, -1, 10} {
		if err := svc.Rate(ctx, userID, seriesID, rating); err == nil {
			t.Fatalf("rating %d deveria ser invalido", rating)
		}
	}

	if err := svc.Rate(ctx, "usuario-inexistente", seriesID, 3); err == nil {
		t.Fatal("usuario inexistente deveria falhar")
	}
	if err := svc.Rate(ctx, userID, "serie-inexistente", 3); err == nil {
		t.Fatal("serie inexistente deveria falhar")
	}

	if ur, err := svc.GetRating(ctx, userID, seriesID); err != nil {
		t.Fatalf("GetRating nao deve falhar: %v", err)
	} else if ur != nil {
		t.Fatalf("esperado nil sem avaliacao, obteve %v", *ur)
	}

	if _, _, err := svc.GetAggregate(ctx, "00000000-0000-0000-0000-000000000000"); err != nil {
		t.Fatalf("GetAggregate nao deve falhar para serie sem avaliacoes: %v", err)
	}
}
