package main

import (
	"os"

	"github.com/mangashelf/mangashelf/internal/cli"
)

func main() {
	os.Exit(cli.Run(os.Args[1:]))
}
