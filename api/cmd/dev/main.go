// Command dev runs the API with a local Postgres, so a new developer needs only Go.
package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"

	"nirvana/api/internal/app"
	"nirvana/api/internal/localdb"
	"nirvana/api/internal/sample"
	"nirvana/api/internal/store"
)

func main() {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM, syscall.SIGHUP)
	defer cancel()

	dir := os.Getenv("DEV_DB")
	if dir == "" {
		dir = "../.local/db"
	}
	url, stop, err := localdb.Start(dir, 0)
	if err != nil {
		log.Fatal(err)
	}
	defer stop()
	db, err := store.Open(ctx, url)
	if err != nil {
		log.Print(err)
		return
	}
	defer db.Close()
	if err := sample.Ensure(ctx, db); err != nil {
		log.Print(err)
		return
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	server := &http.Server{Addr: ":" + port, Handler: app.New(db, app.Options{OwnerCode: "owner", WebDir: os.Getenv("WEB_DIR"), Scripts: os.Getenv("SCRIPT_HOST")}).Handler()}
	go func() {
		<-ctx.Done()
		server.Close()
	}()
	log.Printf("open http://localhost:%s", port)
	if err := server.ListenAndServe(); err != http.ErrServerClosed {
		log.Print(err)
	}
}
