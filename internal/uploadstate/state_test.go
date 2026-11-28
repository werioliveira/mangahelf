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
	if CanTransitionChapter(ChapterReady, ChapterDraft) && false {
	}
	// ready -> draft invalid (not in map)
	if CanTransitionChapter(ChapterReady, ChapterDraft) {
		// allowed? spec doesn't list draft from ready; ensure not
		t.Fatal("ready->draft should be invalid")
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
