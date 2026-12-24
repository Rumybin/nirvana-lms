package app

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"nirvana/api/internal/sample"
	"nirvana/api/internal/store"
)

const (
	cookieName  = "nirvana"
	sampleDays  = 3
	samplesOpen = 150 // copies alive at once, so the free database never fills up
	samplesHour = 20  // copies one address may open in an hour
	teamSample  = 150
	teamLive    = 1000
)

// viewer is the signed-in person.
type viewer struct {
	ID, Name, Role, Function string
	Workspace, Kind          string
	Settings                 Settings
	Sheet                    bool // a Google Sheet follows this workspace
}

type viewerKey struct{}

func who(r *http.Request) viewer { return r.Context().Value(viewerKey{}).(viewer) }

func hash(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}

func randomCode() string {
	b := make([]byte, 24)
	rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

// joinCode is short enough to read aloud and leaves out letters that look alike.
func joinCode() string {
	const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
	b := make([]byte, 7)
	rand.Read(b)
	for i := range b {
		b[i] = letters[int(b[i])%len(letters)]
	}
	return string(b)
}

func (a *App) signedIn(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie(cookieName)
		if err != nil {
			send(w, http.StatusUnauthorized, map[string]string{"error": "Open the site from its first page to continue."})
			return
		}
		v, err := a.viewer(r.Context(), cookie.Value)
		if errors.Is(err, pgx.ErrNoRows) {
			send(w, http.StatusUnauthorized, map[string]string{"error": "This session has ended. Open the site again."})
			return
		}
		if err != nil {
			a.do(func(http.ResponseWriter, *http.Request) error { return err })(w, r)
			return
		}
		if v.Sheet {
			w.Header().Set("X-Sheet", "1")
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), viewerKey{}, v)))
	})
}

func (a *App) viewer(ctx context.Context, session string) (viewer, error) {
	return scanViewer(a.db.QueryRow(ctx, `
		with s as (
			select p.id, p.name, p.role, p.function_id, p.seen_at, w.id workspace_id, w.kind, w.settings
			from lms.sessions s
			join lms.people p on p.id = s.person_id and p.removed_at is null
			join lms.workspaces w on w.id = s.workspace_id and (w.expires_at is null or w.expires_at > now())
			where s.hash = $1 and s.kind = 'session' and s.expires_at > now()
		), seen as (
			update lms.people p set seen_at = now() from s
			where p.id = s.id and (s.seen_at is null or s.seen_at < now() - interval '5 minutes')
		)
		select id, name, role, coalesce(function_id::text, ''), workspace_id, kind, settings,
			exists (select 1 from lms.sheets x where x.workspace_id = s.workspace_id and x.linked_at is not null) from s`, hash(session)))
}

func scanViewer(row pgx.Row) (viewer, error) {
	v := viewer{Settings: defaults()}
	var settings string
	if err := row.Scan(&v.ID, &v.Name, &v.Role, &v.Function, &v.Workspace, &v.Kind, &settings, &v.Sheet); err != nil {
		return v, err
	}
	return v, json.Unmarshal([]byte(settings), &v.Settings)
}

func staff(next http.Handler) http.Handler {
	return only(next, func(v viewer) bool { return v.Role != "member" })
}

func admins(next http.Handler) http.Handler {
	return only(next, func(v viewer) bool { return v.Role == "admin" })
}

func only(next http.Handler, allowed func(viewer) bool) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !allowed(who(r)) {
			send(w, http.StatusForbidden, map[string]string{"error": forbidden.message})
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (a *App) startSession(ctx context.Context, tx pgx.Tx, w http.ResponseWriter, r *http.Request, workspace, person string, length time.Duration) error {
	session := randomCode()
	expires := time.Now().Add(length)
	if _, err := tx.Exec(ctx, `insert into lms.sessions (hash, workspace_id, person_id, expires_at) values ($1, $2, $3, $4)`,
		hash(session), workspace, person, expires); err != nil {
		return err
	}
	setCookie(w, r, session, expires)
	return nil
}

func setCookie(w http.ResponseWriter, r *http.Request, value string, expires time.Time) {
	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: value, Path: "/", Expires: expires,
		HttpOnly: true, SameSite: http.SameSiteLaxMode,
		Secure: r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https",
	})
}

func address(r *http.Request) string {
	if ip := r.Header.Get("X-Real-Ip"); ip != "" {
		return ip
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// openSample gives each visitor a private copy to break, so a public link stays safe.
func (a *App) openSample(w http.ResponseWriter, r *http.Request) error {
	ctx := r.Context()
	from := hash("sample/" + address(r))
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `delete from lms.workspaces where expires_at < now()`); err != nil {
			return err
		}
		var alive, recent int
		if err := tx.QueryRow(ctx, `
			select count(*) filter (where kind = 'sample'),
				count(*) filter (where opened_from = $1 and created_at > now() - interval '1 hour')
			from lms.workspaces`, from).Scan(&alive, &recent); err != nil {
			return err
		}
		if alive >= samplesOpen || recent >= samplesHour {
			return problem{http.StatusTooManyRequests, "Too many sample workspaces are open right now. Try again in an hour."}
		}
		var id string
		var age float64
		if err := tx.QueryRow(ctx, `
			insert into lms.workspaces (kind, name, join_code, feed_code, opened_from, expires_at, settings)
			select 'sample', name, $1, $2, $3, now() + make_interval(days => $4::int), settings from lms.workspaces where id = $5
			returning id, extract(epoch from now() - (select created_at from lms.workspaces where id = $5))`,
			joinCode(), randomCode(), from, sampleDays, sample.Template).Scan(&id, &age); err != nil {
			return err
		}
		if err := store.Copy(ctx, tx, sample.Template, id, true, time.Duration(age*float64(time.Second))); err != nil {
			return err
		}
		person, err := store.CopiedID(ctx, tx, id, sample.Visitor)
		if err != nil {
			return err
		}
		if err := a.startSession(ctx, tx, w, r, id, person, sampleDays*24*time.Hour); err != nil {
			return err
		}
		return send(w, http.StatusCreated, map[string]string{"workspace_id": id})
	})
}

func (a *App) joinPage(w http.ResponseWriter, r *http.Request) error {
	return a.sendRow(w, r, `
		select jsonb_build_object('name', w.name, 'kind', w.kind, 'functions', (
			select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'code', f.code, 'name', f.name) order by f.position), '[]')
			from lms.functions f where f.workspace_id = w.id and f.removed_at is null))
		from lms.workspaces w
		where w.join_code = $1 and w.kind <> 'template' and (w.expires_at is null or w.expires_at > now())`,
		strings.ToUpper(chi.URLParam(r, "code")))
}

func (a *App) join(w http.ResponseWriter, r *http.Request) error {
	var form struct {
		Name       string `json:"name"`
		FunctionID string `json:"function_id"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	name, err := clean("Your name", form.Name, 1, 40)
	if err != nil {
		return err
	}
	if !a.limits.allow("join/"+address(r), 200, time.Hour) {
		return problem{http.StatusTooManyRequests, "Too many people joined from this network. Try again later."}
	}
	ctx := r.Context()
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		var workspace, kind, person string
		var people int
		var sheet bool
		if err := tx.QueryRow(ctx, `
			select id, kind, (select count(*) from lms.people p where p.workspace_id = w.id),
				exists (select from lms.sheets s where s.workspace_id = w.id and s.linked_at is not null)
			from lms.workspaces w
			where join_code = $1 and kind <> 'template' and (expires_at is null or expires_at > now())`,
			strings.ToUpper(chi.URLParam(r, "code"))).Scan(&workspace, &kind, &people, &sheet); err != nil {
			return err
		}
		if (kind == "live" && people >= teamLive) || (kind == "sample" && people >= teamSample) {
			return problem{http.StatusConflict, "This team is full. Ask an admin to make room."}
		}
		if err := tx.QueryRow(ctx, `
			insert into lms.people (workspace_id, name, function_id, seen_at)
			select $1, $2, id, now() from lms.functions where id = $3 and workspace_id = $1 and removed_at is null
			returning id`, workspace, name, form.FunctionID).Scan(&person); err != nil {
			return err
		}
		length := 180 * 24 * time.Hour
		if kind == "sample" {
			length = sampleDays * 24 * time.Hour
		}
		if err := a.startSession(ctx, tx, w, r, workspace, person, length); err != nil {
			return err
		}
		if sheet {
			w.Header().Set("X-Sheet", "1")
		}
		return send(w, http.StatusCreated, map[string]string{"workspace_id": workspace})
	})
}

// makeLink creates a one-time way in for a person, for a new phone or a lost session.
func (a *App) makeLink(w http.ResponseWriter, r *http.Request, person string, length time.Duration) error {
	code := randomCode()
	done, err := a.db.Exec(r.Context(), `
		insert into lms.sessions (hash, workspace_id, person_id, kind, expires_at)
		select $1, workspace_id, id, 'link', $4 from lms.people where id = $2 and workspace_id = $3 and removed_at is null`,
		hash(code), person, who(r).Workspace, time.Now().Add(length))
	if err != nil {
		return err
	}
	if done.RowsAffected() == 0 {
		return missing
	}
	return send(w, http.StatusCreated, map[string]string{"path": "/enter/" + code})
}

func (a *App) ownLink(w http.ResponseWriter, r *http.Request) error {
	return a.makeLink(w, r, who(r).ID, 10*time.Minute)
}

func (a *App) personLink(w http.ResponseWriter, r *http.Request) error {
	return a.makeLink(w, r, chi.URLParam(r, "id"), 24*time.Hour)
}

func (a *App) enter(w http.ResponseWriter, r *http.Request) error {
	var form struct {
		Code string `json:"code"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	ctx := r.Context()
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		var workspace, person, kind string
		err := tx.QueryRow(ctx, `
			delete from lms.sessions s using lms.workspaces w
			where s.hash = $1 and s.kind = 'link' and s.expires_at > now() and w.id = s.workspace_id
			returning s.workspace_id, s.person_id, w.kind`, hash(form.Code)).Scan(&workspace, &person, &kind)
		if errors.Is(err, pgx.ErrNoRows) {
			return problem{http.StatusGone, "This link was already used or has expired. Ask for a new one."}
		}
		if err != nil {
			return err
		}
		length := 180 * 24 * time.Hour
		if kind == "sample" {
			length = sampleDays * 24 * time.Hour
		}
		if err := a.startSession(ctx, tx, w, r, workspace, person, length); err != nil {
			return err
		}
		return send(w, http.StatusOK, map[string]string{"workspace_id": workspace})
	})
}

func (a *App) leave(w http.ResponseWriter, r *http.Request) error {
	cookie, _ := r.Cookie(cookieName)
	if _, err := a.db.Exec(r.Context(), `delete from lms.sessions where hash = $1`, hash(cookie.Value)); err != nil {
		return err
	}
	setCookie(w, r, "", time.Unix(0, 0))
	return send(w, http.StatusOK, map[string]bool{"left": true})
}

func (a *App) me(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	var rest string
	err := a.db.QueryRow(r.Context(), `
		select jsonb_build_object(
			'workspace', jsonb_build_object('name', w.name, 'kind', w.kind, 'expires_at', w.expires_at,
				'join_code', case when $2 <> 'member' then w.join_code end,
				'feed_code', case when $2 = 'admin' then w.feed_code end),
			'functions', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', code, 'name', name) order by position), '[]')
				from lms.functions where workspace_id = w.id and removed_at is null),
			'stages', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', code, 'name', name, 'about', about) order by position), '[]')
				from lms.stages where workspace_id = w.id and removed_at is null))
		from lms.workspaces w where w.id = $1`, v.Workspace, v.Role).Scan(&rest)
	if err != nil {
		return err
	}
	body := map[string]any{}
	if err := json.Unmarshal([]byte(rest), &body); err != nil {
		return err
	}
	body["person"] = map[string]string{"id": v.ID, "name": v.Name, "role": v.Role, "function_id": v.Function}
	body["settings"] = v.Settings
	return send(w, http.StatusOK, body)
}

// limiter counts recent uses of a key in this process. It slows abuse down and is not a lock.
type limiter struct {
	mu   sync.Mutex
	seen map[string][]time.Time
}

func (l *limiter) allow(key string, most int, window time.Duration) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.seen == nil || len(l.seen) > 5000 {
		l.seen = map[string][]time.Time{}
	}
	now := time.Now()
	recent := l.seen[key][:0]
	for _, t := range l.seen[key] {
		if now.Sub(t) < window {
			recent = append(recent, t)
		}
	}
	if len(recent) >= most {
		l.seen[key] = recent
		return false
	}
	l.seen[key] = append(recent, now)
	return true
}
