package services

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/mangashelf/mangashelf/internal/adapters/cache/memory"
	"github.com/mangashelf/mangashelf/internal/ports"
	"github.com/mangashelf/mangashelf/internal/uploadstate"
)

type recordingCache struct {
	*memory.Memory
	mu      sync.Mutex
	deleted []string
}

func newRecordingCache() *recordingCache {
	return &recordingCache{Memory: memory.New()}
}

func (c *recordingCache) Delete(ctx context.Context, key string) error {
	c.mu.Lock()
	c.deleted = append(c.deleted, key)
	c.mu.Unlock()
	return c.Memory.Delete(ctx, key)
}

func (c *recordingCache) deletedKeys() []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := make([]string, len(c.deleted))
	copy(out, c.deleted)
	return out
}

var _ ports.Cache = (*recordingCache)(nil)

func requireDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("MANGASHELF_TEST_DATABASE_URL")
	if dsn == "" {
		dsn = os.Getenv("DATABASE_URL")
	}
	if dsn == "" {
		t.Skip("MANGASHELF_TEST_DATABASE_URL ou DATABASE_URL nao definida")
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Skip("nao foi possivel abrir banco de teste: " + err.Error())
	}
	if err := db.PingContext(context.Background()); err != nil {
		t.Skip("banco de teste nao disponivel: " + err.Error())
	}
	t.Cleanup(func() { _ = db.Close() })
	return db
}

func ensureUser(ctx context.Context, db *sql.DB, t *testing.T) string {
	t.Helper()
	email := "test_" + randSuffix() + "@example.com"
	var id string
	err := db.QueryRowContext(ctx, `INSERT INTO users (email, username, name, password_hash, status, email_verified_at) VALUES ($1,$2,$3,'x','active', now()) RETURNING id`, email, email, email).Scan(&id)
	if err != nil {
		t.Fatalf("nao foi possivel inserir usuario: %v", err)
	}
	return id
}

func ensureGroup(ctx context.Context, db *sql.DB, t *testing.T) string {
	t.Helper()
	slug := "grp_" + randSuffix()
	var id string
	err := db.QueryRowContext(ctx, `INSERT INTO groups (name, slug) VALUES ($1,$2) RETURNING id`, "Grupo "+slug, slug).Scan(&id)
	if err != nil {
		t.Fatalf("nao foi possivel inserir grupo: %v", err)
	}
	return id
}

func randSuffix() string {
	return strconv.FormatInt(time.Now().UnixNano(), 36)
}

func insertSeries(ctx context.Context, db *sql.DB, t *testing.T, slug string) string {
	t.Helper()
	groupID := ensureGroup(ctx, db, t)
	var id string
	err := db.QueryRowContext(ctx, `INSERT INTO series (title, slug, type, status, demography, original_language, access, group_id) VALUES ($1,$2,'manga','ongoing','unspecified','ja','public',$3) RETURNING id`, "Serie "+slug, slug, groupID).Scan(&id)
	if err != nil {
		t.Fatalf("nao foi possivel inserir serie: %v", err)
	}
	return id
}

func insertBatch(ctx context.Context, db *sql.DB, t *testing.T, seriesID string) string {
	t.Helper()
	userID := ensureUser(context.Background(), db, t)
	var id string
	err := db.QueryRowContext(ctx, `INSERT INTO upload_batches (series_id, user_id, status) VALUES ($1,$2,'uploading') RETURNING id`, seriesID, userID).Scan(&id)
	if err != nil {
		t.Fatalf("nao foi possivel inserir lote: %v", err)
	}
	return id
}

func insertReadyChapters(ctx context.Context, db *sql.DB, t *testing.T, batchID, seriesID string, count int, offStates map[int]string, conflictFlags map[int][2]bool) []string {
	t.Helper()
	ids := make([]string, 0, count)
	for i := 1; i <= count; i++ {
		var itemID string
		err := db.QueryRowContext(ctx, `INSERT INTO upload_items (batch_id, original_name, item_type, status) VALUES ($1,$2,'archive','ready') RETURNING id`, batchID, fmt.Sprintf("cap%d.cbz", i)).Scan(&itemID)
		if err != nil {
			t.Fatalf("nao foi possivel inserir item: %v", err)
		}
		state := "needs_review"
		if s, ok := offStates[i]; ok {
			state = s
		}
		hasConflict := false
		numberAmbiguous := false
		if flags, ok := conflictFlags[i]; ok {
			hasConflict = flags[0]
			numberAmbiguous = flags[1]
		}
		var chID string
		err = db.QueryRowContext(ctx, `INSERT INTO chapters (series_id, number, title, state, access, upload_item_id, has_conflict, number_ambiguous) VALUES ($1,$2,$3,$4,'public',$5,$6,$7) RETURNING id`, seriesID, i, "Capitulo "+strconv.Itoa(i), state, itemID, hasConflict, numberAmbiguous).Scan(&chID)
		if err != nil {
			t.Fatalf("nao foi possivel inserir capitulo: %v", err)
		}
		ids = append(ids, chID)
	}
	return ids
}

func countPublished(ctx context.Context, db *sql.DB, t *testing.T, batchID string) int {
	t.Helper()
	var n int
	err := db.QueryRowContext(ctx, `SELECT count(*) FROM chapters c JOIN upload_items ui ON ui.id = c.upload_item_id WHERE ui.batch_id=$1 AND c.state='published'`, batchID).Scan(&n)
	if err != nil {
		t.Fatalf("nao foi possivel contar publicados: %v", err)
	}
	return n
}

func countByState(ctx context.Context, db *sql.DB, t *testing.T, batchID, state string) int {
	t.Helper()
	var n int
	err := db.QueryRowContext(ctx, `SELECT count(*) FROM chapters c JOIN upload_items ui ON ui.id = c.upload_item_id WHERE ui.batch_id=$1 AND c.state=$2`, batchID, state).Scan(&n)
	if err != nil {
		t.Fatalf("nao foi possivel contar capitulos: %v", err)
	}
	return n
}

func TestChapterTransitionsViaUploadState(t *testing.T) {
	// Editorial axis
	if !uploadstate.CanTransitionChapter(uploadstate.ChapterNeedsReview, uploadstate.ChapterPublished) {
		t.Fatal("needs_review->published deveria ser valido")
	}
	if !uploadstate.CanTransitionChapter(uploadstate.ChapterDraft, uploadstate.ChapterPublished) {
		t.Fatal("draft->published deveria ser valido")
	}
	if !uploadstate.CanTransitionChapter(uploadstate.ChapterScheduled, uploadstate.ChapterPublished) {
		t.Fatal("scheduled->published deveria ser valido")
	}
	// Unpublish: published -> draft
	if !uploadstate.CanTransitionChapter(uploadstate.ChapterPublished, uploadstate.ChapterDraft) {
		t.Fatal("published->draft deveria ser valido")
	}
	// Legacy compat
	if !uploadstate.CanTransitionChapter(uploadstate.ChapterReady, uploadstate.ChapterPublished) {
		t.Fatal("ready->published deveria ser valido (compat)")
	}
	if _, err := uploadstate.TransitionChapter(uploadstate.ChapterReady, uploadstate.ChapterPublished); err != nil {
		t.Fatalf("transition ready->published: %v", err)
	}
	if uploadstate.CanTransitionChapter(uploadstate.ChapterReady, uploadstate.ChapterDraft) {
		t.Fatal("ready->draft deveria ser invalido")
	}
	if _, err := uploadstate.TransitionChapter(uploadstate.ChapterReady, uploadstate.ChapterDraft); err == nil {
		t.Fatal("transition ready->draft deveria falhar")
	}
	if !uploadstate.CanTransitionChapter(uploadstate.ChapterPublished, uploadstate.ChapterRemoved) {
		t.Fatal("published->removed deveria ser valido")
	}
}

func TestPublishRejectsNonReady(t *testing.T) {
	db := requireDB(t)
	ctx := context.Background()
	seriesID := insertSeries(ctx, db, t, "nao-pronto")
	var chID string
	err := db.QueryRowContext(ctx, `INSERT INTO chapters (series_id, number, title, state, access) VALUES ($1,1,'Cap','draft','public') RETURNING id`, seriesID).Scan(&chID)
	if err != nil {
		t.Fatalf("inserir capitulo: %v", err)
	}
	svc := &ChapterService{db: db}
	if _, err := svc.Publish(ctx, chID); err == nil {
		t.Fatal("publicar capitulo draft deveria falhar")
	} else {
		t.Logf("erro esperado: %v", err)
	}
	var state string
	db.QueryRowContext(ctx, `SELECT state FROM chapters WHERE id=$1`, chID).Scan(&state)
	if state != "draft" {
		t.Fatalf("capitulo deveria continuar draft, esta %s", state)
	}
}

func TestPublishRejectsHasConflict(t *testing.T) {
	db := requireDB(t)
	ctx := context.Background()
	seriesID := insertSeries(ctx, db, t, "conflito")
	var chID string
	err := db.QueryRowContext(ctx, `INSERT INTO chapters (series_id, number, title, state, access, has_conflict) VALUES ($1,1,'Cap','needs_review','public',true) RETURNING id`, seriesID).Scan(&chID)
	if err != nil {
		t.Fatalf("inserir capitulo: %v", err)
	}
	svc := &ChapterService{db: db}
	_, err = svc.Publish(ctx, chID)
	if err == nil {
		t.Fatal("publicar capitulo com has_conflict=true deveria falhar")
	}
	t.Logf("erro esperado: %v", err)
	var state string
	db.QueryRowContext(ctx, `SELECT state FROM chapters WHERE id=$1`, chID).Scan(&state)
	if state != "needs_review" {
		t.Fatalf("capitulo deveria continuar needs_review, esta %s", state)
	}
}

func TestPublishRejectsNumberAmbiguous(t *testing.T) {
	db := requireDB(t)
	ctx := context.Background()
	seriesID := insertSeries(ctx, db, t, "ambiguo")
	var chID string
	err := db.QueryRowContext(ctx, `INSERT INTO chapters (series_id, number, title, state, access, number_ambiguous) VALUES ($1,1,'Cap','needs_review','public',true) RETURNING id`, seriesID).Scan(&chID)
	if err != nil {
		t.Fatalf("inserir capitulo: %v", err)
	}
	svc := &ChapterService{db: db}
	_, err = svc.Publish(ctx, chID)
	if err == nil {
		t.Fatal("publicar capitulo com number_ambiguous=true deveria falhar")
	}
	t.Logf("erro esperado: %v", err)
	var state string
	db.QueryRowContext(ctx, `SELECT state FROM chapters WHERE id=$1`, chID).Scan(&state)
	if state != "needs_review" {
		t.Fatalf("capitulo deveria continuar needs_review, esta %s", state)
	}
}

func TestPublishUnpublishFlow(t *testing.T) {
	db := requireDB(t)
	ctx := context.Background()
	cache := newRecordingCache()
	st := newMockMultipartStorage()
	svc := &ChapterService{db: db, cache: cache, st: st}

	seriesID := insertSeries(ctx, db, t, "fluxo")
	// atualiza updated_at para um valor antigo para verificar a atualizacao
	if _, err := db.ExecContext(ctx, `UPDATE series SET updated_at = '2020-01-01T00:00:00Z' WHERE id=$1`, seriesID); err != nil {
		t.Fatalf("atualizar updated_at: %v", err)
	}
	var chID string
	err := db.QueryRowContext(ctx, `INSERT INTO chapters (series_id, number, title, state, access) VALUES ($1,1,'Cap','needs_review','public') RETURNING id`, seriesID).Scan(&chID)
	if err != nil {
		t.Fatalf("inserir capitulo: %v", err)
	}

	ch, err := svc.Publish(ctx, chID)
	if err != nil {
		t.Fatalf("publicar: %v", err)
	}
	if ch.State != "published" {
		t.Fatalf("estado esperado published, obteve %s", ch.State)
	}
	if ch.PublicAt == nil {
		t.Fatal("public_at deveria ser preenchido")
	}

	var updatedAt time.Time
	db.QueryRowContext(ctx, `SELECT updated_at FROM series WHERE id=$1`, seriesID).Scan(&updatedAt)
	if !updatedAt.After(time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)) {
		t.Fatalf("updated_at da serie nao foi atualizado: %v", updatedAt)
	}

	// cache invalido
	keys := cache.deletedKeys()
	found := false
	for _, k := range keys {
		if k == "series:detail:"+seriesID || k == "chapter:"+chID {
			found = true
		}
	}
	if !found {
		t.Fatalf("cache nao foi invalido, chaves=%v", keys)
	}

	ch2, err := svc.Unpublish(ctx, chID)
	if err != nil {
		t.Fatalf("despublicar: %v", err)
	}
	if ch2.State != "draft" {
		t.Fatalf("estado esperado draft, obteve %s", ch2.State)
	}
	var state string
	db.QueryRowContext(ctx, `SELECT state FROM chapters WHERE id=$1`, chID).Scan(&state)
	if state != "draft" {
		t.Fatalf("capitulo deveria voltar para draft, esta %s", state)
	}
}

func TestPublishBatchAtomicSuccess(t *testing.T) {
	db := requireDB(t)
	ctx := context.Background()
	cache := newRecordingCache()
	st := newMockMultipartStorage()
	svc := &ChapterService{db: db, cache: cache, st: st}

	seriesID := insertSeries(ctx, db, t, "lote-sucesso")
	batchID := insertBatch(ctx, db, t, seriesID)
	insertReadyChapters(ctx, db, t, batchID, seriesID, 20, nil, nil)

	published, skipped, err := svc.PublishBatch(ctx, batchID)
	if err != nil {
		t.Fatalf("publicar lote: %v", err)
	}
	if len(published) != 20 {
		t.Fatalf("esperado 20 publicados, obteve %d", len(published))
	}
	if len(skipped) != 0 {
		t.Fatalf("esperado 0 pulados, obteve %d", len(skipped))
	}
	if n := countPublished(ctx, db, t, batchID); n != 20 {
		t.Fatalf("esperado 20 publicados no banco, obteve %d", n)
	}
}

func TestPublishBatchSkipsConflicts(t *testing.T) {
	db := requireDB(t)
	ctx := context.Background()
	cache := newRecordingCache()
	st := newMockMultipartStorage()
	svc := &ChapterService{db: db, cache: cache, st: st}

	seriesID := insertSeries(ctx, db, t, "lote-conflito")
	batchID := insertBatch(ctx, db, t, seriesID)
	// 20 capítulos: 2 com has_conflict, 1 com number_ambiguous
	conflictFlags := map[int][2]bool{
		5:  {true, false},  // has_conflict
		10: {false, true},  // number_ambiguous
		15: {true, true},   // both
	}
	insertReadyChapters(ctx, db, t, batchID, seriesID, 20, nil, conflictFlags)

	published, skipped, err := svc.PublishBatch(ctx, batchID)
	if err != nil {
		t.Fatalf("publicar lote: %v", err)
	}
	if len(published) != 17 {
		t.Fatalf("esperado 17 publicados, obteve %d", len(published))
	}
	if len(skipped) != 3 {
		t.Fatalf("esperado 3 pulados, obteve %d", len(skipped))
	}
	// Verificar se os pulados são os corretos
	skippedIDs := make(map[string]bool)
	for _, ch := range skipped {
		skippedIDs[ch.ID] = true
		if !ch.HasConflict && !ch.NumberAmbiguous {
			t.Fatalf("capitulo pulado deveria ter conflito ou ambiguidade: %+v", ch)
		}
	}
	if n := countPublished(ctx, db, t, batchID); n != 17 {
		t.Fatalf("esperado 17 publicados no banco, obteve %d", n)
	}
	if n := countByState(ctx, db, t, batchID, "needs_review"); n != 3 {
		t.Fatalf("esperado 3 needs_review no banco, obteve %d", n)
	}
}

func TestPublishBatchAtomicRollback(t *testing.T) {
	db := requireDB(t)
	ctx := context.Background()
	cache := newRecordingCache()
	st := newMockMultipartStorage()
	svc := &ChapterService{db: db, cache: cache, st: st}

	seriesID := insertSeries(ctx, db, t, "lote-rollback")
	batchID := insertBatch(ctx, db, t, seriesID)
	// um capitulo no meio nao esta pronto -> simulacao de falha
	offStates := map[int]string{10: "draft"}
	insertReadyChapters(ctx, db, t, batchID, seriesID, 20, offStates, nil)

	_, _, err := svc.PublishBatch(ctx, batchID)
	if err == nil {
		t.Fatal("publicacao com capitulo nao pronto deveria falhar")
	} else {
		t.Logf("erro esperado: %v", err)
	}
	if n := countPublished(ctx, db, t, batchID); n != 0 {
		t.Fatalf("rollback falhou: %d capitulos publicados, esperado 0", n)
	}
	if n := countByState(ctx, db, t, batchID, "needs_review"); n != 19 {
		t.Fatalf("esperado 19 needs_review, obteve %d", n)
	}
	if n := countByState(ctx, db, t, batchID, "draft"); n != 1 {
		t.Fatalf("esperado 1 draft, obteve %d", n)
	}
}

func TestDeleteChapterRemovesStorageObjects(t *testing.T) {
	db := requireDB(t)
	ctx := context.Background()
	cache := newRecordingCache()
	st := newMockMultipartStorage()
	svc := &ChapterService{db: db, cache: cache, st: st}

	seriesID := insertSeries(ctx, db, t, "delete-cap")
	var chID string
	err := db.QueryRowContext(ctx, `INSERT INTO chapters (series_id, number, title, state, access) VALUES ($1,1,'Cap','needs_review','public') RETURNING id`, seriesID).Scan(&chID)
	if err != nil {
		t.Fatalf("inserir capitulo: %v", err)
	}
	prefix := "series/" + seriesID + "/chapters/" + chID + "/"

	if err := svc.Delete(ctx, chID); err != nil {
		t.Fatalf("excluir capitulo: %v", err)
	}
	called := false
	for _, p := range st.deletedKeys {
		if p == prefix {
			called = true
		}
	}
	if !called {
		t.Fatalf("DeletePrefix nao chamado com o prefixo do capitulo, chamadas=%v", st.deletedKeys)
	}
	var exists bool
	db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM chapters WHERE id=$1)`, chID).Scan(&exists)
	if exists {
		t.Fatal("capitulo deveria ter sido excluido do banco")
	}
}

func TestDeleteSeriesRemovesStorageObjects(t *testing.T) {
	db := requireDB(t)
	ctx := context.Background()
	cache := newRecordingCache()
	st := newMockMultipartStorage()
	seriesSvc := &SeriesService{db: db, cache: cache, st: st}

	seriesID := insertSeries(ctx, db, t, "delete-serie")
	var chID string
	db.QueryRowContext(ctx, `INSERT INTO chapters (series_id, number, title, state, access) VALUES ($1,1,'Cap','needs_review','public') RETURNING id`, seriesID).Scan(&chID)
	_ = chID
	prefix := "series/" + seriesID + "/"

	if err := seriesSvc.Delete(ctx, seriesID); err != nil {
		t.Fatalf("excluir serie: %v", err)
	}
	called := false
	for _, p := range st.deletedKeys {
		if p == prefix {
			called = true
		}
	}
	if !called {
		t.Fatalf("DeletePrefix nao chamado com o prefixo da serie, chamadas=%v", st.deletedKeys)
	}
	var exists bool
	db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM series WHERE id=$1)`, seriesID).Scan(&exists)
	if exists {
		t.Fatal("serie deveria ter sido excluida do banco")
	}
}