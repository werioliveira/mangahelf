// Gerador de CBZs sintéticos para o teste de carga da Etapa 10.
//
// Execute somente quando necessario:
//   MANGASHELF_GEN_LOAD=1 go run ./scripts/gen_load_testdata
//
// Gera 100 CBZs (~20 MB cada, 40 paginas, ~2 GB no total) em testdata/load/,
// com 5 CBZs contendo problemas propositais. Nao executar na Etapa 0.
package main

import (
	"archive/zip"
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"os"
	"path/filepath"
	"time"
)

const (
	root  = "testdata/load"
	count = 100
	pages = 40
)

var modDay = time.Date(2026, 1, 15, 0, 0, 0, 0, time.UTC)

func main() {
	if os.Getenv("MANGASHELF_GEN_LOAD") != "1" {
		fmt.Println("Plano: gerar 100 CBZs (~20 MB cada, 40 paginas) em testdata/load/")
		fmt.Println("Executa com: MANGASHELF_GEN_LOAD=1 go run ./scripts/gen_load_testdata")
		fmt.Println("5 CBZs terao problemas propositais (truncado, traversal, imagem falsa, etc.).")
		return
	}
	if err := os.MkdirAll(root, 0o755); err != nil {
		panic(err)
	}
	for i := 1; i <= count; i++ {
		name := filepath.Join(root, fmt.Sprintf("cbz_%03d.cbz", i))
		var entries []entry
		problem := i%20 == 0 // 5 CBZs com problemas
		for p := 1; p <= pages; p++ {
			img := deterministicImage(1600, 2400, p*7+i)
			data, err := encodeJPEG(img, 85)
			if err != nil {
				panic(err)
			}
			if problem && p == pages {
				entries = append(entries, entry{name: fmt.Sprintf("%03d.jpg", p), data: data})
				entries = append(entries, entry{name: "../../escape.jpg", data: data}) // traversal
				continue
			}
			entries = append(entries, entry{name: fmt.Sprintf("%03d.jpg", p), data: data})
		}
		if err := writeZip(name, entries); err != nil {
			panic(err)
		}
		fmt.Println(name)
	}
}

type entry struct {
	name string
	data []byte
}

func deterministicImage(w, h int, variant int) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	base := color.RGBA{
		uint8(40 + variant*31%200),
		uint8(60 + variant*47%180),
		uint8(90 + variant*61%160),
		255,
	}
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			c := base
			if (x/100+y/100)%2 == 0 {
				c.R = uint8(min(255, int(c.R)+30))
			}
			img.SetRGBA(x, y, c)
		}
	}
	return img
}

func encodeJPEG(img image.Image, quality int) ([]byte, error) {
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: quality}); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func writeZip(path string, entries []entry) error {
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	defer f.Close()
	z := zip.NewWriter(f)
	for _, e := range entries {
		header := &zip.FileHeader{Name: e.name, Method: zip.Deflate, Modified: modDay}
		w, err := z.CreateHeader(header)
		if err != nil {
			return err
		}
		if _, err := w.Write(e.data); err != nil {
			return err
		}
	}
	return z.Close()
}
