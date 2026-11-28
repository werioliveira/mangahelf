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

// ChapterState estados do capítulo.
type ChapterState string

const (
	ChapterDraft      ChapterState = "draft"
	ChapterProcessing ChapterState = "processing"
	ChapterReady      ChapterState = "ready"
	ChapterPublished  ChapterState = "published"
	ChapterRemoved    ChapterState = "removed"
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
	ChapterDraft:      {ChapterProcessing: true, ChapterReady: true, ChapterRemoved: true},
	ChapterProcessing: {ChapterReady: true, ChapterRemoved: true, ChapterConflict: true},
	ChapterReady:      {ChapterPublished: true, ChapterRemoved: true, ChapterConflict: true},
	ChapterPublished:  {ChapterRemoved: true},
	ChapterRemoved:    {},
	ChapterConflict:   {ChapterDraft: true, ChapterReady: true, ChapterRemoved: true},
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
