package observability

import (
	"testing"
	"time"

	"github.com/prometheus/client_golang/prometheus/testutil"
)

func TestMetricsRecordAndCollect(t *testing.T) {
	Init()

	RecordItem("processing", "ok")
	RecordItem("processing", "failed")
	ObserveItemDuration("processing", 2500*time.Millisecond)
	SetQueueSize(7)
	IncFailures("processing")
	IncReaperAction("delete_orphan_prefix", "ok")
	IncRateLimitRejection("user-1")
	IncDuplicateWarning()

	families, err := Gather()
	if err != nil {
		t.Fatalf("gather falhou: %v", err)
	}
	names := map[string]bool{}
	for _, f := range families {
		names[f.GetName()] = true
	}
	expected := []string{
		"mangashelf_upload_items_total",
		"mangashelf_upload_item_duration_seconds",
		"mangashelf_upload_queue_size",
		"mangashelf_upload_failures_total",
		"mangashelf_reaper_actions_total",
		"mangashelf_rate_limit_rejections_total",
		"mangashelf_duplicate_chapter_warnings_total",
	}
	for _, name := range expected {
		if !names[name] {
			t.Fatalf("métrica %s não exposta", name)
		}
	}

	// Contadores devem ser incrementáveis sem panico.
	if n := testutil.ToFloat64(duplicateChapterWarningsTotal); n < 1 {
		t.Fatalf("duplicate_chapter_warnings_total inesperado: %v", n)
	}
}
