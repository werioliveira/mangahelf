package s3

import (
	"context"
	"os"
	"testing"

	"github.com/mangashelf/mangashelf/internal/ports"
)

func TestIntegrationMultipartGated(t *testing.T) {
	if os.Getenv("MANGASHELF_S3_TEST") != "1" {
		t.Skip("MANGASHELF_S3_TEST not set")
	}
	// placeholder: requires live SeaweedFS
	_ = context.Background()
	_ = ports.CompletedPart{}
}