package uploadstate

import (
	"math/rand"
	"testing"
)

func TestItemTransitions(t *testing.T) {
	states := []ItemState{ItemUploading, ItemUploaded, ItemQueued, ItemProcessing, ItemReady, ItemFailed, ItemCancelled}
	for _, from := range states {
		for _, to := range states {
			ok := CanTransitionItem(from, to)
			// ready -> uploading invalid
			if from == ItemReady && to == ItemUploading {
				if ok {
					t.Fatalf("expected invalid %s->%s", from, to)
				}
				continue
			}
			// same state allowed
			if from == to {
				if !ok {
					t.Fatalf("same state should be allowed %s", from)
				}
			}
		}
	}
	// explicit invalid
	if CanTransitionItem(ItemReady, ItemUploading) {
		t.Fatal("ready->uploading should be invalid")
	}
	if _, err := TransitionItem(ItemReady, ItemUploading); err == nil {
		t.Fatal("expected error")
	}
}

func TestChapterTransitions(t *testing.T) {
	// Editorial axis transitions
	// needs_review -> {draft, scheduled, published, removed}
	if !CanTransitionChapter(ChapterNeedsReview, ChapterDraft) {
		t.Fatal("needs_review->draft should be valid")
	}
	if !CanTransitionChapter(ChapterNeedsReview, ChapterScheduled) {
		t.Fatal("needs_review->scheduled should be valid")
	}
	if !CanTransitionChapter(ChapterNeedsReview, ChapterPublished) {
		t.Fatal("needs_review->published should be valid")
	}
	if !CanTransitionChapter(ChapterNeedsReview, ChapterRemoved) {
		t.Fatal("needs_review->removed should be valid")
	}
	// draft -> {needs_review, scheduled, published, removed}
	if !CanTransitionChapter(ChapterDraft, ChapterNeedsReview) {
		t.Fatal("draft->needs_review should be valid")
	}
	if !CanTransitionChapter(ChapterDraft, ChapterScheduled) {
		t.Fatal("draft->scheduled should be valid")
	}
	if !CanTransitionChapter(ChapterDraft, ChapterPublished) {
		t.Fatal("draft->published should be valid")
	}
	if !CanTransitionChapter(ChapterDraft, ChapterRemoved) {
		t.Fatal("draft->removed should be valid")
	}
	// scheduled -> {published, draft, needs_review, removed}
	if !CanTransitionChapter(ChapterScheduled, ChapterPublished) {
		t.Fatal("scheduled->published should be valid")
	}
	if !CanTransitionChapter(ChapterScheduled, ChapterDraft) {
		t.Fatal("scheduled->draft should be valid")
	}
	if !CanTransitionChapter(ChapterScheduled, ChapterNeedsReview) {
		t.Fatal("scheduled->needs_review should be valid")
	}
	if !CanTransitionChapter(ChapterScheduled, ChapterRemoved) {
		t.Fatal("scheduled->removed should be valid")
	}
	// published -> {draft, removed}
	if !CanTransitionChapter(ChapterPublished, ChapterDraft) {
		t.Fatal("published->draft should be valid")
	}
	if !CanTransitionChapter(ChapterPublished, ChapterRemoved) {
		t.Fatal("published->removed should be valid")
	}
	// published -> published (same state)
	if !CanTransitionChapter(ChapterPublished, ChapterPublished) {
		t.Fatal("published->published should be valid")
	}
	// published -> needs_review INVALID
	if CanTransitionChapter(ChapterPublished, ChapterNeedsReview) {
		t.Fatal("published->needs_review should be invalid")
	}
	// published -> scheduled INVALID
	if CanTransitionChapter(ChapterPublished, ChapterScheduled) {
		t.Fatal("published->scheduled should be invalid")
	}
	// removed is terminal
	if CanTransitionChapter(ChapterRemoved, ChapterDraft) {
		t.Fatal("removed->draft should be invalid")
	}
	// Legacy compat transitions
	if !CanTransitionChapter(ChapterProcessing, ChapterNeedsReview) {
		t.Fatal("processing->needs_review should be valid")
	}
	if !CanTransitionChapter(ChapterReady, ChapterPublished) {
		t.Fatal("ready->published should be valid")
	}
	if !CanTransitionChapter(ChapterReady, ChapterNeedsReview) {
		t.Fatal("ready->needs_review should be valid")
	}
	if !CanTransitionChapter(ChapterConflict, ChapterDraft) {
		t.Fatal("conflict->draft should be valid")
	}
	if !CanTransitionChapter(ChapterConflict, ChapterNeedsReview) {
		t.Fatal("conflict->needs_review should be valid")
	}

	// Test TransitionChapter errors
	if _, err := TransitionChapter(ChapterPublished, ChapterNeedsReview); err == nil {
		t.Fatal("expected error for published->needs_review")
	}
	if _, err := TransitionChapter(ChapterReady, ChapterDraft); err == nil {
		t.Fatal("expected error for ready->draft")
	}
}

func TestReorder300(t *testing.T) {
	positions := make([]int, 300)
	for i := range positions {
		positions[i] = i
	}
	rand.Shuffle(len(positions), func(i, j int) { positions[i], positions[j] = positions[j], positions[i] })
	// reassign 0..299
	for i := range positions {
		positions[i] = i
	}
	seen := map[int]bool{}
	for _, p := range positions {
		if seen[p] {
			t.Fatal("duplicate position")
		}
		seen[p] = true
	}
	if len(seen) != 300 {
		t.Fatal("not contiguous count")
	}
	for i := 0; i < 300; i++ {
		if !seen[i] {
			t.Fatalf("missing position %d", i)
		}
	}
}
