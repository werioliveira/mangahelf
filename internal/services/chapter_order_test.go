package services

import (
	"testing"
	"time"

	"github.com/mangashelf/mangashelf/internal/uploadstate"
)

// TestValidatePageOrder300 cobre o cálculo/validação de ordem com 300 páginas:
// uma ordem válida (permutação 1..300) passa; duplicatas e posições inválidas falham.
func TestValidatePageOrder300(t *testing.T) {
	const n = 300
	valid := make(map[string]struct{}, n)
	for i := 1; i <= n; i++ {
		valid[pageID(i)] = struct{}{}
	}

	// Permutação válida: embaralha deterministicamente e reatribui posições 1..n.
	order := make([]PageOrder, n)
	for i := 0; i < n; i++ {
		order[i] = PageOrder{PageID: pageID((i*37)%n + 1), Position: i + 1}
	}
	// garante que é uma permutação (ids únicos)
	seen := map[string]bool{}
	for _, o := range order {
		if seen[o.PageID] {
			t.Fatalf("id repetido na permutação: %s", o.PageID)
		}
		seen[o.PageID] = true
	}
	if err := validatePageOrder(order, valid); err != nil {
		t.Fatalf("ordem válida de 300 páginas rejeitada: %v", err)
	}

	// Posição duplicada -> erro.
	dup := make([]PageOrder, n)
	copy(dup, order)
	dup[1].Position = dup[0].Position
	if err := validatePageOrder(dup, valid); err == nil {
		t.Fatal("esperava erro para posição duplicada")
	}

	// Posição <= 0 -> erro.
	zero := make([]PageOrder, n)
	copy(zero, order)
	zero[0].Position = 0
	if err := validatePageOrder(zero, valid); err == nil {
		t.Fatal("esperava erro para position 0")
	}

	// page_id inexistente -> erro.
	unknown := make([]PageOrder, n)
	copy(unknown, order)
	unknown[0].PageID = "nao-existe"
	if err := validatePageOrder(unknown, valid); err == nil {
		t.Fatal("esperava erro para page_id desconhecido")
	}

	// page_id duplicado -> erro.
	dupID := make([]PageOrder, n)
	copy(dupID, order)
	dupID[1].PageID = dupID[0].PageID
	if err := validatePageOrder(dupID, valid); err == nil {
		t.Fatal("esperava erro para page_id duplicado")
	}
}

// TestValidatePageOrderSubset garante que remover páginas (subconjunto) é válido.
func TestValidatePageOrderSubset(t *testing.T) {
	valid := map[string]struct{}{"a": {}, "b": {}, "c": {}}
	order := []PageOrder{{PageID: "c", Position: 1}, {PageID: "a", Position: 2}}
	if err := validatePageOrder(order, valid); err != nil {
		t.Fatalf("subconjunto deveria ser válido: %v", err)
	}
	// lista vazia (remove todas) é aceita.
	if err := validatePageOrder(nil, valid); err != nil {
		t.Fatalf("lista vazia deveria ser válida: %v", err)
	}
}

// TestVersionMatches cobre o conflito de versão (lock otimista via updated_at).
func TestVersionMatches(t *testing.T) {
	now := time.Now().UTC().Truncate(time.Millisecond)

	if !versionMatches("", now) {
		t.Fatal("versão vazia deve desativar o lock (true)")
	}
	if !versionMatches(now.Format(time.RFC3339Nano), now) {
		t.Fatal("versão igual deve casar")
	}
	if versionMatches(now.Add(-time.Second).Format(time.RFC3339Nano), now) {
		t.Fatal("versão diferente deve gerar conflito")
	}
	if versionMatches("nao-e-uma-data", now) {
		t.Fatal("versão inválida deve gerar conflito")
	}
}

// TestChapterStateTransitionsValidaUsaUploadState garante que as transições de
// capítulo usadas pela revisão/publicação são as do uploadstate.
func TestChapterStateTransitionsValidaUsaUploadState(t *testing.T) {
	valid := []struct {
		from, to uploadstate.ChapterState
	}{
		// Editorial axis
		{uploadstate.ChapterNeedsReview, uploadstate.ChapterDraft},
		{uploadstate.ChapterNeedsReview, uploadstate.ChapterScheduled},
		{uploadstate.ChapterNeedsReview, uploadstate.ChapterPublished},
		{uploadstate.ChapterDraft, uploadstate.ChapterNeedsReview},
		{uploadstate.ChapterDraft, uploadstate.ChapterScheduled},
		{uploadstate.ChapterDraft, uploadstate.ChapterPublished},
		{uploadstate.ChapterScheduled, uploadstate.ChapterPublished},
		{uploadstate.ChapterScheduled, uploadstate.ChapterDraft},
		{uploadstate.ChapterScheduled, uploadstate.ChapterNeedsReview},
		{uploadstate.ChapterPublished, uploadstate.ChapterDraft},
		{uploadstate.ChapterPublished, uploadstate.ChapterRemoved},
		// Legacy compat
		{uploadstate.ChapterProcessing, uploadstate.ChapterNeedsReview},
		{uploadstate.ChapterReady, uploadstate.ChapterPublished},
		{uploadstate.ChapterReady, uploadstate.ChapterNeedsReview},
		{uploadstate.ChapterConflict, uploadstate.ChapterDraft},
		{uploadstate.ChapterConflict, uploadstate.ChapterNeedsReview},
	}
	for _, tt := range valid {
		if !uploadstate.CanTransitionChapter(tt.from, tt.to) {
			t.Errorf("transição válida rejeitada: %s -> %s", tt.from, tt.to)
		}
		if _, err := uploadstate.TransitionChapter(tt.from, tt.to); err != nil {
			t.Errorf("TransitionChapter(%s,%s) erro: %v", tt.from, tt.to, err)
		}
	}

	invalid := []struct {
		from, to uploadstate.ChapterState
	}{
		{uploadstate.ChapterPublished, uploadstate.ChapterNeedsReview},
		{uploadstate.ChapterPublished, uploadstate.ChapterScheduled},
		{uploadstate.ChapterPublished, uploadstate.ChapterReady},
		{uploadstate.ChapterRemoved, uploadstate.ChapterNeedsReview},
		{uploadstate.ChapterRemoved, uploadstate.ChapterDraft},
		{uploadstate.ChapterRemoved, uploadstate.ChapterPublished},
	}
	for _, tt := range invalid {
		if uploadstate.CanTransitionChapter(tt.from, tt.to) {
			t.Errorf("transição inválida aceita: %s -> %s", tt.from, tt.to)
		}
	}
}

func pageID(i int) string {
	// id determinístico legível para os testes.
	const digits = "0123456789"
	b := make([]byte, 0, 8)
	x := i
	for x > 0 {
		b = append([]byte{digits[x%10]}, b...)
		x /= 10
	}
	return "page-" + string(b)
}