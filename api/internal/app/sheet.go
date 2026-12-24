package app

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// A workspace can be linked to one Google Sheet. The sheet has a script of its own that takes the
// numbers in and sends back what an admin does there. Both sides know the same key.

const (
	googleScripts = "https://script.google.com"
	sheetDays     = 21               // a sample with a sheet stays this long, so it can be shown to others
	sheetTurn     = 58 * time.Second // how long one request may hold the right to send
)

// sheetLink is one turn at sending. What it carries becomes this version.
type sheetLink struct {
	Workspace, Person, Site string
	Script, Key             string
	Version                 int
	Has                     map[string]string // a hash of every part the sheet has
}

type scriptCall struct {
	Do      string         `json:"do"` // connect, write or forget
	Key     string         `json:"key"`
	Site    string         `json:"site,omitempty"`
	Version int            `json:"version"`
	At      float64        `json:"at"`
	Parts   map[string]any `json:"parts,omitempty"`
}

type scriptReply struct {
	OK    bool   `json:"ok"`
	Error string `json:"error"`
	Sheet string `json:"sheet"`
	Title string `json:"title"`
}

var errSignIn = errors.New("google asks for a sign-in")

// scriptClient follows Google from the script to its answer and nowhere else.
func scriptClient() *http.Client {
	return &http.Client{Timeout: 50 * time.Second, CheckRedirect: func(r *http.Request, via []*http.Request) error {
		host := r.URL.Hostname()
		if host == "accounts.google.com" {
			return errSignIn
		}
		if len(via) < 4 && (host == via[0].URL.Hostname() || strings.HasSuffix(host, ".googleusercontent.com")) {
			return nil
		}
		return errors.New("unexpected redirect")
	}}
}

// scriptAddress accepts the link of a deployed script. The other links people meet on the way get
// an answer that says where the right one is.
func scriptAddress(host, link string) (string, error) {
	link, _, _ = strings.Cut(strings.TrimSpace(link), "?")
	deployed := regexp.MustCompile(`^` + regexp.QuoteMeta(host) + `/(macros|a/macros/[\w.-]+|a/[\w.-]+/macros)/s/[\w-]{20,200}/exec$`)
	switch {
	case deployed.MatchString(link):
		return link, nil
	case strings.HasSuffix(link, "/dev"):
		return "", bad("This is the test link. Use the web app link, which ends with /exec.")
	case strings.Contains(link, "docs.google.com"):
		return "", bad("This is the address of the sheet. Paste the web app link you get after Deploy.")
	case strings.Contains(link, "/projects/"):
		return "", bad("This is the address of the script. Paste the web app link you get after Deploy.")
	}
	return "", bad("Paste the web app link. It starts with %s and ends with /exec.", host)
}

func (a *App) callScript(ctx context.Context, script string, call scriptCall) (scriptReply, error) {
	var reply scriptReply
	call.At = serial(time.Now())
	body, err := json.Marshal(call)
	if err != nil {
		return reply, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, script, bytes.NewReader(body))
	if err != nil {
		return reply, err
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := a.scripts.Do(req)
	if err != nil {
		if errors.Is(err, errSignIn) {
			return reply, signInNeeded
		}
		return reply, problem{http.StatusBadGateway, "Google did not answer. Try again in a moment."}
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden {
		return reply, signInNeeded
	}
	text, err := io.ReadAll(io.LimitReader(res.Body, 1<<16))
	if err != nil || json.Unmarshal(text, &reply) != nil {
		return reply, problem{http.StatusBadGateway, "This link works, but the script behind it is not ours. Copy the whole script and deploy a new version."}
	}
	if !reply.OK {
		return reply, problem{http.StatusConflict, reply.Error}
	}
	return reply, nil
}

var signInNeeded = problem{http.StatusBadGateway, "Google asks for a sign-in on this link. Deploy again and give access to Anyone."}

// sheet tells the admin page whether a sheet is linked and how it is doing.
func (a *App) sheet(w http.ResponseWriter, r *http.Request) error {
	return a.sendRow(w, r, `
		select coalesce((select jsonb_build_object('linked', true, 'title', title, 'sheet_url', sheet_url, 'error', error, 'sent_at', sent_at)
			from lms.sheets where workspace_id = $1 and linked_at is not null), '{"linked": false}')`, who(r).Workspace)
}

func (a *App) connectSheet(w http.ResponseWriter, r *http.Request) error {
	var form struct {
		URL string `json:"url"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	script, err := scriptAddress(a.options.Scripts, form.URL)
	if err != nil {
		return err
	}
	return a.linkSheet(w, r, script)
}

// resendSheet links the same script once more. The sheet gets every number again, and the site
// learns the name of the sheet, which may have changed.
func (a *App) resendSheet(w http.ResponseWriter, r *http.Request) error {
	var script string
	if err := a.db.QueryRow(r.Context(), `select script_url from lms.sheets where workspace_id = $1 and linked_at is not null`, who(r).Workspace).
		Scan(&script); err != nil {
		return err
	}
	return a.linkSheet(w, r, script)
}

func (a *App) linkSheet(w http.ResponseWriter, r *http.Request, script string) error {
	v := who(r)
	if !a.limits.allow("sheet/"+v.Workspace, 30, time.Hour) {
		return problem{http.StatusTooManyRequests, "Too many tries. Wait an hour."}
	}
	// The script may already be writing when the browser gives up, so this runs to its end.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), sheetTurn)
	defer cancel()

	// The key is saved before the script hears it, so the next try still fits when an answer gets lost.
	site := r.Header.Get("Origin")
	var key, oldScript, oldSheet string
	var version int
	if err := a.db.QueryRow(ctx, `
		insert into lms.sheets (workspace_id, person_id, site, script_url, key) values ($1, $2, $3, $4, $5)
		on conflict (workspace_id) do update set asked = lms.sheets.asked + 1
		returning key, asked, script_url, sheet_url`, v.Workspace, v.ID, site, script, randomCode()).
		Scan(&key, &version, &oldScript, &oldSheet); err != nil {
		return err
	}
	parts, err := a.sheetParts(ctx, v, site)
	if err != nil {
		return err
	}
	reply, err := a.callScript(ctx, script, scriptCall{Do: "connect", Key: key, Site: site, Version: version, Parts: parts})
	if err != nil {
		return err
	}
	if !strings.HasPrefix(reply.Sheet, "https://docs.google.com/spreadsheets/") {
		reply.Sheet = ""
	}
	if oldScript != script && oldSheet != reply.Sheet {
		// Another sheet followed this workspace until now. It may be gone, then there is nobody to tell.
		a.callScript(ctx, oldScript, scriptCall{Do: "forget", Key: key})
	}
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			update lms.sheets set person_id = $2, site = $3, script_url = $4, sheet_url = $5, title = $6, sent = $7, parts = $8::jsonb,
				busy_until = null, error = '', linked_at = now(), sent_at = now() where workspace_id = $1`,
			v.Workspace, v.ID, site, script, reply.Sheet, reply.Title, version, hashesText(parts)); err != nil {
			return err
		}
		if v.Kind == "sample" {
			until := time.Now().AddDate(0, 0, sheetDays)
			if _, err := tx.Exec(ctx, `update lms.workspaces set expires_at = greatest(expires_at, $2) where id = $1`, v.Workspace, until); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `update lms.sessions set expires_at = greatest(expires_at, $2) where workspace_id = $1 and kind = 'session'`,
				v.Workspace, until); err != nil {
				return err
			}
			if cookie, err := r.Cookie(cookieName); err == nil {
				setCookie(w, r, cookie.Value, until)
			}
		}
		return send(w, http.StatusOK, map[string]any{"linked": true, "title": reply.Title, "sheet_url": reply.Sheet, "error": "", "sent_at": time.Now()})
	})
}

func hashes(parts map[string]any) map[string]string {
	out := map[string]string{}
	for name, part := range parts {
		body, _ := json.Marshal(part)
		out[name] = hash(string(body))[:16]
	}
	return out
}

func hashesText(parts map[string]any) string {
	body, _ := json.Marshal(hashes(parts))
	return string(body)
}

func (a *App) disconnectSheet(w http.ResponseWriter, r *http.Request) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 20*time.Second)
	defer cancel()
	var script, key string
	if err := a.db.QueryRow(ctx, `delete from lms.sheets where workspace_id = $1 returning script_url, key`, who(r).Workspace).Scan(&script, &key); err != nil {
		return err
	}
	a.callScript(ctx, script, scriptCall{Do: "forget", Key: key})
	return send(w, http.StatusOK, map[string]bool{"linked": false})
}

// pushSheet is what a browser calls after it changed something. The person has their answer by
// then, so nobody waits for Google.
func (a *App) pushSheet(w http.ResponseWriter, r *http.Request) error {
	if err := a.updateSheet(r.Context(), who(r).Workspace); err != nil {
		return err
	}
	return send(w, http.StatusOK, map[string]bool{"sent": true})
}

// updateSheet marks that there is news and sends it. One request sends at a time. The others only
// leave their mark, and the one that is sending goes again when it finds a new mark.
func (a *App) updateSheet(from context.Context, workspace string) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(from), sheetTurn)
	defer cancel()
	if _, err := a.db.Exec(ctx, `update lms.sheets set asked = asked + 1 where workspace_id = $1 and linked_at is not null`, workspace); err != nil {
		return err
	}
	for start := time.Now(); time.Since(start) < sheetTurn/2; {
		link := sheetLink{Workspace: workspace}
		var has string
		err := a.db.QueryRow(ctx, `
			update lms.sheets set busy_until = now() + make_interval(secs => $2)
			where workspace_id = $1 and linked_at is not null and sent < asked and (busy_until is null or busy_until < now())
			returning person_id, site, script_url, key, asked, parts`, workspace, sheetTurn.Seconds()).
			Scan(&link.Person, &link.Site, &link.Script, &link.Key, &link.Version, &has)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if err := json.Unmarshal([]byte(has), &link.Has); err != nil {
			return err
		}
		if err := a.fillSheet(ctx, link); err != nil {
			return err
		}
	}
	return nil
}

func (a *App) fillSheet(ctx context.Context, link sheetLink) error {
	has, err := a.sendParts(ctx, link)
	if err == nil {
		// Something done in the sheet itself may have carried a newer version there already.
		_, err = a.db.Exec(ctx, `update lms.sheets set busy_until = null, error = '', sent_at = now(),
			parts = case when sent < $2 then $3::jsonb else parts end, sent = greatest(sent, $2) where workspace_id = $1`,
			link.Workspace, link.Version, has)
		return err
	}
	message := "Something went wrong on our side. Try again in a moment."
	var p problem
	if errors.As(err, &p) {
		message = p.message
	}
	if _, failed := a.db.Exec(ctx, `update lms.sheets set busy_until = null, error = $2, parts = '{}' where workspace_id = $1`, link.Workspace, message); failed != nil {
		return failed
	}
	return err
}

// sendParts sends only what changed since the last time and returns what the sheet has now.
func (a *App) sendParts(ctx context.Context, link sheetLink) (string, error) {
	v, err := a.linkedAdmin(ctx, link.Person)
	if err != nil {
		return "", err
	}
	parts, err := a.sheetParts(ctx, v, link.Site)
	if err != nil {
		return "", err
	}
	has := hashesText(parts)
	for name, now := range hashes(parts) {
		if link.Has[name] == now {
			delete(parts, name)
		}
	}
	if len(parts) == 0 {
		return has, nil
	}
	_, err = a.callScript(ctx, link.Script, scriptCall{Do: "write", Key: link.Key, Version: link.Version, Parts: parts})
	return has, err
}

// linkedAdmin is the person whose name stands behind everything done in the sheet.
func (a *App) linkedAdmin(ctx context.Context, person string) (viewer, error) {
	v, err := scanViewer(a.db.QueryRow(ctx, `
		select p.id, p.name, p.role, coalesce(p.function_id::text, ''), w.id, w.kind, w.settings, true
		from lms.people p join lms.workspaces w on w.id = p.workspace_id and (w.expires_at is null or w.expires_at > now())
		where p.id = $1 and p.removed_at is null and p.role = 'admin'`, person))
	if errors.Is(err, pgx.ErrNoRows) {
		return v, problem{http.StatusForbidden, "The person who connected this sheet is not an admin anymore. Connect it again."}
	}
	return v, err
}

// sheetSays is the way back: what an admin ticked or typed in the sheet. The answer brings the new
// numbers along, so the sheet is right again in the same moment.
func (a *App) sheetSays(w http.ResponseWriter, r *http.Request) error {
	key, _ := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	ctx := r.Context()
	link := sheetLink{Key: key}
	err := a.db.QueryRow(ctx, `
		update lms.sheets set asked = asked + 1 where key = $1 and linked_at is not null returning workspace_id, person_id, site, asked`, key).
		Scan(&link.Workspace, &link.Person, &link.Site, &link.Version)
	if errors.Is(err, pgx.ErrNoRows) {
		return problem{http.StatusUnauthorized, "This sheet is not connected anymore. Connect it again from the site."}
	}
	if err != nil {
		return err
	}
	var form sheetForm
	if err := read(w, r, &form); err != nil {
		return err
	}
	if form.Do == "forget" {
		if _, err := a.db.Exec(ctx, `delete from lms.sheets where key = $1`, key); err != nil {
			return err
		}
		return send(w, http.StatusOK, map[string]any{"ok": true, "message": "Disconnected"})
	}
	if !a.limits.allow("sheet-says/"+link.Workspace, 1200, time.Hour) {
		return problem{http.StatusTooManyRequests, "Too many changes at once. Wait a moment."}
	}
	v, err := a.linkedAdmin(ctx, link.Person)
	if err != nil {
		return err
	}
	// A refused change is still an answer: the sheet shows why, and the row as it really is.
	message, err := a.obey(ctx, v, form)
	var refused problem
	if err != nil && !errors.As(err, &refused) {
		return err
	}
	if err != nil {
		message = refused.message
	}
	parts, failed := a.sheetParts(ctx, v, link.Site)
	if failed != nil {
		return failed
	}
	if _, failed := a.db.Exec(ctx, `update lms.sheets set error = '', sent_at = now(), parts = case when sent < $2 then $3::jsonb else parts end,
		sent = greatest(sent, $2) where workspace_id = $1`, link.Workspace, link.Version, hashesText(parts)); failed != nil {
		return failed
	}
	return send(w, http.StatusOK, map[string]any{"ok": err == nil, "message": message, "version": link.Version, "at": serial(time.Now()), "parts": parts})
}

type sheetForm struct {
	Do       string        `json:"do"`
	ID       string        `json:"id"`
	Confirm  bool          `json:"confirm"`
	Reply    string        `json:"reply"`
	Month    string        `json:"month"`
	Rows     []resultFacts `json:"rows"`
	Decision string        `json:"decision"`
	Owner    string        `json:"owner"`
	Until    string        `json:"until"`
}

func (a *App) obey(ctx context.Context, v viewer, form sheetForm) (message string, err error) {
	switch form.Do {
	case "refresh":
		return "Up to date", nil
	case "proof":
		status, err := a.checkProof(ctx, v, form.ID, form.Confirm, form.Reply)
		if status == "returned" {
			return "Sent back with your reply", err
		}
		return "Confirmed", err
	case "note":
		return "Answered", a.answerNote(ctx, v, form.ID, form.Reply)
	case "results":
		return "Results saved", a.storeResults(ctx, v, form.Month, form.Rows)
	case "decide":
		return "Assigned to " + form.Owner, a.decideFromSheet(ctx, v, form)
	}
	return "", bad("The sheet asked for something this site does not know. Copy the script again.")
}

func (a *App) decideFromSheet(ctx context.Context, v viewer, form sheetForm) error {
	o, err := a.loadOverview(ctx, v, "")
	if err != nil {
		return err
	}
	finding := o.next()
	if finding == nil || findingName(*finding) != form.Decision {
		return problem{http.StatusConflict, "This decision changed a moment ago. Read it again before you assign it."}
	}
	decision := decisionForm{
		SkillID: finding.SkillID, Cause: string(finding.Cause), Leaf: finding.Leaf,
		Problem: finding.Title, Action: finding.Action, Owner: form.Owner, DueOn: form.Until,
	}
	if finding.FunctionID != "" {
		decision.FunctionID = &finding.FunctionID
	}
	_, _, err = a.saveDecision(ctx, v, o, decision)
	return err
}
