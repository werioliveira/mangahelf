// Package observability contém helpers de log estruturado com os identificadores
// batch_id, item_id e chapter_id, usados por todo o pipeline de upload.
package observability

import "log/slog"

// AttrBatch devolve o atributo batch_id para logs estruturados.
func AttrBatch(batchID string) slog.Attr {
	return slog.String("batch_id", batchID)
}

// AttrItem devolve o atributo item_id para logs estruturados.
func AttrItem(itemID string) slog.Attr {
	return slog.String("item_id", itemID)
}

// AttrChapter devolve o atributo chapter_id para logs estruturados.
func AttrChapter(chapterID string) slog.Attr {
	return slog.String("chapter_id", chapterID)
}

// AttrAction devolve o atributo action para logs de ações (ex.: reaper).
func AttrAction(action string) slog.Attr {
	return slog.String("action", action)
}

// AttrStage devolve o atributo stage para logs de estágios do pipeline.
func AttrStage(stage string) slog.Attr {
	return slog.String("stage", stage)
}

// LogItemProcessed registra o processamento bem-sucedido de um item.
func LogItemProcessed(logger *slog.Logger, batchID, itemID, chapterID string, pages int) {
	logger.Info("item processado com sucesso",
		AttrBatch(batchID), AttrItem(itemID), AttrChapter(chapterID),
		slog.Int("pages", pages),
	)
}

// WarnDuplicateChapter registra aviso de capítulo idêntico já enviado (checksum).
func WarnDuplicateChapter(logger *slog.Logger, batchID, itemID, chapterID, existingChapterID string) {
	logger.Warn("capítulo duplicado detectado por checksum",
		AttrBatch(batchID), AttrItem(itemID), AttrChapter(chapterID),
		slog.String("existing_chapter_id", existingChapterID),
	)
	IncDuplicateWarning()
}

// LogReaperAction registra uma ação executada pelo reaper.
func LogReaperAction(logger *slog.Logger, batchID, itemID, action, result string) {
	logger.Info("ação do reaper",
		AttrBatch(batchID), AttrItem(itemID), AttrAction(action), slog.String("result", result),
	)
}
