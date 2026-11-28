// Package jobs define os argumentos dos jobs de processamento compartilhados
// entre a API (que enfileira) e o worker (que consome).
package jobs

// IngestItemArgs processa um item de upload: extrai imagens, valida, converte e
// grava o capitulo e suas paginas.
type IngestItemArgs struct {
	ItemID string `json:"item_id"`
}

func (IngestItemArgs) Kind() string { return "ingest_item" }
