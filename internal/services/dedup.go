// Package services - deduplicação de capítulos por checksum (SHA-256).
package services

import (
	"context"
	"database/sql"
	"errors"
)

// queryRowCtx é a interface mínima usada por FindDuplicateByChapterHash.
// *sql.DB a satisfaz; testes podem prover um falso sem banco de dados.
type queryRowCtx interface {
	QueryRowContext(ctx context.Context, query string, args ...any) rowScanner
}

// rowScanner é satisfeito por *sql.Row.
type rowScanner interface {
	Scan(dest ...any) error
}

// FindDuplicateByChapterHash localiza um capítulo existente na série que já
// contenha uma página com o mesmo hash de conteúdo (SHA-256 do arquivo fonte
// enviado). Retorna found=true quando há capítulo idêntico já enviado, para
// que o chamador registre um aviso em vez de processar novamente.
func FindDuplicateByChapterHash(db queryRowCtx, seriesID, contentHash string) (chapterID, title string, found bool, err error) {
	if contentHash == "" {
		return "", "", false, nil
	}
	ctx := context.Background()
	row := db.QueryRowContext(ctx,
		`SELECT c.id, c.title
		 FROM chapters c
		 JOIN chapter_pages cp ON cp.chapter_id = c.id
		 WHERE c.series_id = $1 AND cp.content_hash = $2
		 LIMIT 1`,
		seriesID, contentHash,
	)
	if err := row.Scan(&chapterID, &title); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return "", "", false, nil
		}
		return "", "", false, err
	}
	return chapterID, title, true, nil
}
