package uploadstate

import "fmt"

// ItemState estados do upload_item.
type ItemState string

const (
	ItemUploading   ItemState = "uploading"
	ItemUploaded    ItemState = "uploaded"
	ItemQueued      ItemState = "queued"
	ItemProcessing  ItemState = "processing"
	ItemReady       ItemState = "ready"
	ItemFailed      ItemState = "failed"
	ItemCancelled   ItemState = "cancelled"
)

// ChapterState estados do capítulo (eixo editorial).
type ChapterState string

const (
	ChapterNeedsReview ChapterState = "needs_review"
	ChapterDraft       ChapterState = "draft"
	ChapterScheduled   ChapterState = "scheduled"
	ChapterPublished   ChapterState = "published"
	ChapterRemoved     ChapterState = "removed"

	// Estados legados do pipeline de upload (compatibilidade)
	ChapterProcessing ChapterState = "processing"
	ChapterReady      ChapterState = "ready"
	ChapterConflict   ChapterState = "conflict"
)

var itemTransitions = map[ItemState]map[ItemState]bool{
	ItemUploading:  {ItemUploaded: true, ItemFailed: true, ItemCancelled: true},
	ItemUploaded:   {ItemQueued: true, ItemFailed: true, ItemCancelled: true},
	ItemQueued:     {ItemProcessing: true, ItemFailed: true, ItemCancelled: true},
	ItemProcessing: {ItemReady: true, ItemFailed: true, ItemCancelled: true},
	ItemReady:      {},

	ItemFailed:     {ItemQueued: true},
	ItemCancelled:  {},
}

// CanTransitionItem reports whether item can move from->to.
func CanTransitionItem(from, to ItemState) bool {
	if from == to {
		return true
	}
	if m, ok := itemTransitions[from]; ok {
		return m[to]
	}
	return false
}

func TransitionItem(from, to ItemState) (ItemState, error) {
	if !CanTransitionItem(from, to) {
		return from, fmt.Errorf("invalid item transition %s -> %s", from, to)
	}
	return to, nil
}

var chapterTransitions = map[ChapterState]map[ChapterState]bool{
	// Eixo editorial principal
	ChapterNeedsReview: {ChapterDraft: true, ChapterScheduled: true, ChapterPublished: true, ChapterRemoved: true},
	ChapterDraft:       {ChapterNeedsReview: true, ChapterScheduled: true, ChapterPublished: true, ChapterRemoved: true},
	ChapterScheduled:   {ChapterPublished: true, ChapterDraft: true, ChapterNeedsReview: true, ChapterRemoved: true},
	ChapterPublished:   {ChapterDraft: true, ChapterRemoved: true},
	ChapterRemoved:     {},

	// Estados legados (compatibilidade) - transições para o novo eixo
	ChapterProcessing: {ChapterNeedsReview: true, ChapterReady: true, ChapterRemoved: true, ChapterConflict: true},
	ChapterReady:      {ChapterNeedsReview: true, ChapterPublished: true, ChapterRemoved: true, ChapterConflict: true},
	ChapterConflict:   {ChapterNeedsReview: true, ChapterDraft: true, ChapterReady: true, ChapterRemoved: true},
}

func CanTransitionChapter(from, to ChapterState) bool {
	if from == to {
		return true
	}
	if m, ok := chapterTransitions[from]; ok {
		return m[to]
	}
	return false
}

func TransitionChapter(from, to ChapterState) (ChapterState, error) {
	if !CanTransitionChapter(from, to) {
		return from, fmt.Errorf("invalid chapter transition %s -> %s", from, to)
	}
	return to, nil
}
