// Package app is the HTTP API of the learning site.
package app

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type App struct {
	db      *pgxpool.Pool
	options Options
	limits  limiter
	scripts *http.Client
}

type Options struct {
	// OwnerCode turns a sample workspace into a real one. Empty means nobody can.
	OwnerCode string
	// WebDir serves the built site from the same process. Empty when another host serves it.
	WebDir string
	// Scripts is where the script of a linked sheet runs. Empty means Google. Tests bring their own.
	Scripts string
}

func New(db *pgxpool.Pool, options Options) *App {
	options.Scripts = cmp.Or(options.Scripts, googleScripts)
	return &App{db: db, options: options, scripts: scriptClient()}
}

// Days follow Surabaya, not the server.
var local = time.FixedZone("WIB", 7*60*60)

const todaySQL = `(now() at time zone 'Asia/Jakarta')::date`

func (a *App) Handler() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.Recoverer, middleware.Compress(5), headers)
	r.Use(http.NewCrossOriginProtection().Handler)

	r.Route("/api", func(r chi.Router) {
		r.NotFound(a.do(func(http.ResponseWriter, *http.Request) error { return missing }))
		r.Get("/health", a.do(a.health))
		r.Post("/sample", a.do(a.openSample))
		r.Get("/join/{code}", a.do(a.joinPage))
		r.Post("/join/{code}", a.do(a.join))
		r.Post("/enter", a.do(a.enter))
		r.Get("/feed/{code}/{name}.csv", a.do(a.feed))
		r.Post("/sheet", a.do(a.sheetSays))

		r.Group(func(r chi.Router) {
			r.Use(a.signedIn)
			r.Get("/me", a.do(a.me))
			r.Post("/me/link", a.do(a.ownLink))
			r.Get("/me/progress.csv", a.do(a.ownProgress))
			r.Post("/leave", a.do(a.leave))
			r.Get("/learn", a.do(a.learn))
			r.Get("/lessons/{id}", a.do(a.lesson))
			r.Post("/lessons/{id}/progress", a.do(a.saveProgress))
			r.Post("/lessons/{id}/voices", a.do(a.sendVoice))
			r.Post("/questions/{id}/answers", a.do(a.answer))
			r.Get("/cards", a.do(a.cards))
			r.Post("/reviews", a.do(a.review))
			r.Post("/tasks/{id}/check", a.do(a.sendProof))
			r.Get("/files/{id}", a.do(a.file))
			r.Post("/sheet/push", a.do(a.pushSheet))
		})

		r.Route("/admin", func(r chi.Router) {
			r.Use(a.signedIn, staff)
			r.Get("/pulse", a.do(a.pulse))
			r.Get("/insight", a.do(a.insight))
			r.Get("/skills/{skill}/functions/{function}", a.do(a.cell))
			r.Get("/content", a.do(a.content))
			r.Get("/lessons/{id}", a.do(a.lessonEditor))
			r.Get("/checks", a.do(a.checks))
			r.Post("/checks/{id}", a.do(a.answerCheck))
			r.Get("/voices", a.do(a.voices))
			r.Post("/voices/{id}", a.do(a.answerVoice))
			r.Get("/people", a.do(a.people))
			r.Post("/decisions", a.do(a.decide))
			r.Post("/decisions/{id}/close", a.do(a.closeDecision))

			r.Post("/lessons/{id}/import", a.do(a.importRows))
			r.Post("/files", a.do(a.upload))
			r.Post("/items/{kind}", a.do(a.create))
			r.Patch("/items/{kind}/{id}", a.do(a.update))
			r.Delete("/items/{kind}/{id}", a.do(a.remove))
			r.Post("/items/{kind}/order", a.do(a.reorder))
			r.Post("/changes/{id}/undo", a.do(a.undo))

			r.Group(func(r chi.Router) {
				r.Use(admins)
				r.Post("/courses/{id}/copy", a.do(a.copyCourse))
				r.Get("/changes", a.do(a.changes))
				r.Get("/results", a.do(a.results))
				r.Put("/results", a.do(a.saveResults))
				r.Patch("/settings", a.do(a.saveSettings))
				r.Post("/people/{id}/link", a.do(a.personLink))
				r.Post("/codes/{name}", a.do(a.newCode))
				r.Get("/export/{name}.csv", a.do(a.export))
				r.Get("/backup.json", a.do(a.backup))
				r.Post("/keep", a.do(a.keep))
				r.Get("/sheet", a.do(a.sheet))
				r.Post("/sheet", a.do(a.connectSheet))
				r.Delete("/sheet", a.do(a.disconnectSheet))
				r.Post("/sheet/resend", a.do(a.resendSheet))
			})
		})
	})
	if a.options.WebDir != "" {
		r.NotFound(site(a.options.WebDir))
	}
	return r
}

func headers(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		if strings.HasPrefix(r.URL.Path, "/api/") {
			h.Set("Cache-Control", "no-store")
		}
		next.ServeHTTP(w, r)
	})
}

// site serves the built pages and lets the browser router handle unknown paths.
func site(dir string) http.HandlerFunc {
	files := http.FileServer(http.Dir(dir))
	return func(w http.ResponseWriter, r *http.Request) {
		name := filepath.Join(dir, filepath.Clean("/"+r.URL.Path))
		if info, err := os.Stat(name); err != nil || info.IsDir() {
			w.Header().Set("Cache-Control", "no-cache")
			http.ServeFile(w, r, filepath.Join(dir, "index.html"))
			return
		}
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		files.ServeHTTP(w, r)
	}
}

// problem is an error the reader can act on.
type problem struct {
	status  int
	message string
}

func (p problem) Error() string { return p.message }

func bad(format string, args ...any) error {
	return problem{http.StatusUnprocessableEntity, fmt.Sprintf(format, args...)}
}

var (
	missing   = problem{http.StatusNotFound, "This item does not exist, or it was removed."}
	forbidden = problem{http.StatusForbidden, "Your role cannot do this."}
)

func (a *App) do(h func(http.ResponseWriter, *http.Request) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		err := h(w, r)
		if err == nil {
			return
		}
		var p problem
		var pg *pgconn.PgError
		switch {
		case errors.As(err, &p):
		case errors.Is(err, pgx.ErrNoRows):
			p = missing
		case errors.As(err, &pg) && (pg.Code == "23503" || pg.Code == "22P02"):
			p = missing
		case errors.As(err, &pg) && pg.Code == "23505":
			p = problem{http.StatusConflict, "This already exists."}
		case errors.Is(err, context.Canceled):
			return
		default:
			slog.Error("request failed", "path", r.URL.Path, "error", err)
			p = problem{http.StatusInternalServerError, "Something went wrong on our side. Try again in a moment."}
		}
		send(w, p.status, map[string]string{"error": p.message})
	}
}

func send(w http.ResponseWriter, status int, body any) error {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	return json.NewEncoder(w).Encode(body)
}

// sendRow answers with the single JSON value a query returns.
func (a *App) sendRow(w http.ResponseWriter, r *http.Request, query string, args ...any) error {
	var body string
	if err := a.db.QueryRow(r.Context(), query, args...).Scan(&body); err != nil {
		return err
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, err := io.WriteString(w, body)
	return err
}

// load reads the single JSON value a query returns into a Go value.
func (a *App) load(ctx context.Context, into any, query string, args ...any) error {
	var body string
	if err := a.db.QueryRow(ctx, query, args...).Scan(&body); err != nil {
		return err
	}
	return json.Unmarshal([]byte(body), into)
}

func read(w http.ResponseWriter, r *http.Request, into any) error {
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
		return problem{http.StatusUnsupportedMediaType, "Send this as JSON."}
	}
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	d.DisallowUnknownFields()
	if err := d.Decode(into); err != nil {
		return problem{http.StatusBadRequest, "The form could not be read. Reload the page and try again."}
	}
	return nil
}

func (a *App) health(w http.ResponseWriter, r *http.Request) error {
	var one int
	if err := a.db.QueryRow(r.Context(), `select 1`).Scan(&one); err != nil {
		return err
	}
	return send(w, http.StatusOK, map[string]string{"status": "ok"})
}

// clean trims a line of text and checks its length.
func clean(label, value string, least, most int) (string, error) {
	value = strings.TrimSpace(value)
	length := len([]rune(value))
	if length < least {
		return "", bad("%s is empty.", label)
	}
	if length > most {
		return "", bad("%s is longer than %d characters.", label, most)
	}
	return value, nil
}
