package main

import (
	"cmp"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"nirvana/api/internal/app"
	"nirvana/api/internal/sample"
	"nirvana/api/internal/store"
)

func main() {
	if err := run(); err != nil {
		slog.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	owner := os.Getenv("OWNER_CODE")
	if owner != "" && len(owner) < 20 {
		return errors.New("OWNER_CODE needs at least 20 characters")
	}
	db, err := store.Open(ctx, cmp.Or(os.Getenv("DATABASE_URL"), os.Getenv("POSTGRES_URL")))
	if err != nil {
		return err
	}
	defer db.Close()
	if err := sample.Ensure(ctx, db); err != nil {
		return err
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	server := &http.Server{
		Addr:              ":" + port,
		Handler:           app.New(db, app.Options{OwnerCode: owner, WebDir: os.Getenv("WEB_DIR")}).Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() {
		<-ctx.Done()
		closing, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		server.Shutdown(closing)
	}()
	slog.Info("listening", "port", port)
	if err := server.ListenAndServe(); err != http.ErrServerClosed {
		return err
	}
	return nil
}
