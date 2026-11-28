// Gerador versionado de fixtures de teste para o pipeline de upload de capítulos.
//
// Execute: go run ./scripts/gen_testdata
//
// Recria tudo de forma deterministica (seed fixa, datas fixas). Fixtures pequenas sao
// commitadas em testdata/; as grandes (big_300.cbz acima de ~5 MB, large_1gb.bin) sao
// apenas geradas pelo script e nao commitadas.
package main

import (
	"archive/zip"
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"os"
	"path/filepath"
	"time"
)

var (
	root   = "testdata"
	modDay = time.Date(2026, 1, 15, 0, 0, 0, 0, time.UTC)
)

type entry struct {
	name string
	data []byte
	dir  bool
}

// deterministicImage retorna uma RGBA com padrao deterministico (cores solidas +
// faixas), pequena e valida para JPEG/PNG/WebP.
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
			switch (x / 50) % 4 {
			case 0:
				c.R = uint8(int(c.R) * 9 / 10)
			case 1:
				c.G = uint8(int(c.G) * 9 / 10)
			case 2:
				c.B = uint8(int(c.B) * 9 / 10)
			}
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

func encodePNG(img image.Image) ([]byte, error) {
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func writeZip(path string, entries []entry) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	defer f.Close()

	z := zip.NewWriter(f)
	for _, e := range entries {
		header := &zip.FileHeader{
			Name:     e.name,
			Method:   zip.Deflate,
			Modified: modDay,
		}
		if e.dir {
			if _, err := z.CreateHeader(header); err != nil {
				return err
			}
			continue
		}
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

func images(count int, ext string, gen func(int) ([]byte, error)) []entry {
	var out []entry
	for i := 1; i <= count; i++ {
		name := fmt.Sprintf("%s.%s", pad(i), ext)
		data, err := gen(i)
		if err != nil {
			panic(err)
		}
		out = append(out, entry{name: name, data: data})
	}
	return out
}

func pad(n int) string {
	return fmt.Sprintf("%03d", n)
}

func mb(b int64) float64 {
	return float64(b) / 1e6
}

func main() {
	// WebP minimo valido (embutido): o pacote golang.org/x/image/webp v0.48.0
	// disponibiliza apenas decodificador, entao nao ha como gerar WebP com a
	// dependencia do projeto. Usa-se um arquivo WebP real e valido como origem.
	srcWebPBytes := func() []byte {
		data, err := os.ReadFile(filepath.Join(root, "src", "webp-minimal.webp"))
		if err != nil {
			panic(err)
		}
		return data
	}()

	if err := os.RemoveAll(root); err != nil {
		panic(err)
	}
	if err := os.MkdirAll(root, 0o755); err != nil {
		panic(err)
	}
	if err := os.MkdirAll(filepath.Join(root, "src"), 0o755); err != nil {
		panic(err)
	}
	if err := os.WriteFile(filepath.Join(root, "src", "webp-minimal.webp"), srcWebPBytes, 0o644); err != nil {
		panic(err)
	}

	makeJPEG := func(i int) ([]byte, error) { return encodeJPEG(deterministicImage(400, 600, i), 85) }
	makePNG := func(i int) ([]byte, error) { return encodePNG(deterministicImage(400, 600, i)) }

	// ok_small.cbz: 20 JPEGs 001.jpg..020.jpg
	if err := writeZip(filepath.Join(root, "ok_small.cbz"), images(20, ".jpg", makeJPEG)); err != nil {
		panic(err)
	}

	// mixed_names.cbz: nomes mistos para teste de ordenacao natural
	mixed := []entry{
		{name: "001.jpg", data: must(makeJPEG(1))},
		{name: "001_002.jpg", data: must(makeJPEG(2))},
		{name: "002_001.png", data: must(makePNG(3))},
		{name: "010.jpg", data: must(makeJPEG(4))},
		{name: "2.jpg", data: must(makeJPEG(5))},
	}
	if err := writeZip(filepath.Join(root, "mixed_names.cbz"), mixed); err != nil {
		panic(err)
	}

	// junk.cbz: imagens mais lixo de sistema de arquivos
	junk := []entry{
		{name: "001.jpg", data: must(makeJPEG(1))},
		{name: "002.png", data: must(makePNG(2))},
		{name: "__MACOSX/", dir: true},
		{name: "__MACOSX/._001.jpg", data: []byte("metadata do macos")},
		{name: ".DS_Store", data: []byte("DS_Store lixo")},
		{name: "Thumbs.db", data: []byte("Thumbs.db lixo")},
		{name: "leia-me.txt", data: []byte("este nao e uma imagem")},
	}
	if err := writeZip(filepath.Join(root, "junk.cbz"), junk); err != nil {
		panic(err)
	}

	// webp_avif.cbz: WebP validos e um AVIF invalido (erro explicito esperado)
	webpAvif := []entry{
		{name: "001.webp", data: srcWebPBytes},
		{name: "002.webp", data: srcWebPBytes},
		{name: "003.avif", data: []byte("nao e um avif valido - placeholder invalido para erro explicito")},
	}
	if err := writeZip(filepath.Join(root, "webp_avif.cbz"), webpAvif); err != nil {
		panic(err)
	}

	// webtoon.cbz: 3 imagens 800x15000 (cores solidas, PNG comprimido)
	webtoon := []entry{
		{name: "001.png", data: must(encodePNG(deterministicImage(800, 15000, 1)))},
		{name: "002.png", data: must(encodePNG(deterministicImage(800, 15000, 2)))},
		{name: "003.png", data: must(encodePNG(deterministicImage(800, 15000, 3)))},
	}
	if err := writeZip(filepath.Join(root, "webtoon.cbz"), webtoon); err != nil {
		panic(err)
	}

	// big_300.cbz: 300 paginas (gerar; decisao de commit pelo tamanho)
	big300 := images(300, ".jpg", func(i int) ([]byte, error) {
		return encodeJPEG(deterministicImage(300, 400, i), 82)
	})
	if err := writeZip(filepath.Join(root, "big_300.cbz"), big300); err != nil {
		panic(err)
	}

	// corrupt.cbz: zip truncado
	{
		var buf bytes.Buffer
		z := zip.NewWriter(&buf)
		w, err := z.CreateHeader(&zip.FileHeader{Name: "001.jpg", Method: zip.Deflate, Modified: modDay})
		if err != nil {
			panic(err)
		}
		if _, err := w.Write(must(makeJPEG(1))); err != nil {
			panic(err)
		}
		if err := z.Close(); err != nil {
			panic(err)
		}
		full := buf.Bytes()
		keep := len(full) * 60 / 100 // truncamento na metade
		if err := os.WriteFile(filepath.Join(root, "corrupt.cbz"), full[:keep], 0o644); err != nil {
			panic(err)
		}
	}

	// fake_image.cbz: .jpg que e texto
	if err := writeZip(filepath.Join(root, "fake_image.cbz"), []entry{
		{name: "001.jpg", data: []byte("isto nao e uma imagem, e so texto disfarçado")},
	}); err != nil {
		panic(err)
	}

	// zipbomb.cbz: alta razao de compressao (zeros)
	zeros := make([]byte, 10*1024*1024) // 10 MB de zeros -> zip muito menor
	if err := writeZip(filepath.Join(root, "zipbomb.cbz"), []entry{
		{name: "bomb.bin", data: zeros},
	}); err != nil {
		panic(err)
	}

	// slip.cbz: path traversal ../../x.jpg mais uma imagem valida
	if err := writeZip(filepath.Join(root, "slip.cbz"), []entry{
		{name: "../../x.jpg", data: must(makeJPEG(1))},
		{name: "001.jpg", data: must(makeJPEG(2))},
	}); err != nil {
		panic(err)
	}

	// password.cbz: zip com flag de senha (stdlib Go nao criptografa; marca bit 0x1 e documenta)
	{
		var buf bytes.Buffer
		z := zip.NewWriter(&buf)
		header := &zip.FileHeader{
			Name:     "secreto.jpg",
			Method:   zip.Deflate,
			Flags:    0x1, // bit de encriptacao: marca como protegido por senha
			Modified: modDay,
		}
		w, err := z.CreateHeader(header)
		if err != nil {
			panic(err)
		}
		if _, err := w.Write(must(makeJPEG(1))); err != nil {
			panic(err)
		}
		if err := z.Close(); err != nil {
			panic(err)
		}
		if err := os.WriteFile(filepath.Join(root, "password.cbz"), buf.Bytes(), 0o644); err != nil {
			panic(err)
		}
	}

	// dup_number/: dois arquivos "Cap 12" com nomes diferentes
	dupDir := filepath.Join(root, "dup_number")
	if err := os.MkdirAll(dupDir, 0o755); err != nil {
		panic(err)
	}
	if err := writeZip(filepath.Join(dupDir, "Cap 12.zip"), images(3, ".jpg", makeJPEG)); err != nil {
		panic(err)
	}
	if err := writeZip(filepath.Join(dupDir, "Capitulo 12.cbz"), images(3, ".jpg", func(i int) ([]byte, error) {
		return encodeJPEG(deterministicImage(300, 400, 100+i), 82)
	})); err != nil {
		panic(err)
	}

	printSizes()
	fmt.Println("fixtures geradas em", root)
	fmt.Println("large_1gb.bin: NAO gerado (apenas script). Criar sob demanda com fsutil/dd de 1 GB.")
}

func must(b []byte, err error) []byte {
	if err != nil {
		panic(err)
	}
	return b
}

func printSizes() {
	entries, err := os.ReadDir(root)
	if err != nil {
		panic(err)
	}
	total := int64(0)
	fmt.Println("\nTamanhos em testdata/:")
	for _, e := range entries {
		info, err := e.Info()
		if err != nil {
			panic(err)
		}
		size := info.Size()
		total += size
		suffix := ""
		if e.IsDir() {
			suffix = "/"
		}
		fmt.Printf("  %-30s %9.2f MB%s\n", e.Name()+suffix, mb(size), suffix)
	}
	fmt.Printf("%-30s %9.2f MB total\n", "TOTAL", mb(total))
}
