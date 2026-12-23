package app

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

type kind int

const (
	line    kind = iota // one line of text
	long                // several lines
	whole               // whole number
	number              // any number, or empty
	date                // 2027-01-12, or empty
	ref                 // id of another item, or empty
	refs                // list of ids
	choices             // answer options of a question
	media               // link, or a path on this site
)

type field struct {
	kind  kind
	most  int
	needs bool // cannot be empty
	oneOf []string
}

// item describes one kind of thing an admin can add, change, reorder and remove. Everything on
// the site goes through this table, so no content needs a developer.
type item struct {
	label  string // column shown in the history
	parent string // column that places it under another item
	above  string // kind of that other item
	fields map[string]field
	// function answers which function owns a row, so a lead can edit only their own content.
	function string
	admin    bool
}

const (
	courseOf = `select c.function_id::text from lms.courses c where c.id = $1`
	topicOf  = `select c.function_id::text from lms.topics t join lms.courses c on c.id = t.course_id where t.id = $1`
	lessonOf = `select c.function_id::text from lms.lessons l join lms.topics t on t.id = l.topic_id join lms.courses c on c.id = t.course_id where l.id = $1`
	partOf   = `select c.function_id::text from lms.%s x join lms.lessons l on l.id = x.lesson_id join lms.topics t on t.id = l.topic_id join lms.courses c on c.id = t.course_id where x.id = $1`
)

var items = map[string]item{
	"courses": {label: "title", function: courseOf, fields: map[string]field{
		"title": {line, 80, true, nil}, "summary": {long, 300, false, nil}, "cover": {line, 20, true, []string{"clover", "route", "talk", "numbers"}},
		"function_id": {kind: ref}, "owner": {line, 60, false, nil}, "review_on": {kind: date},
		"status": {line, 20, true, []string{"draft", "published"}},
	}},
	"topics": {label: "title", parent: "course_id", above: "courses", function: topicOf, fields: map[string]field{
		"title": {line, 80, true, nil}, "course_id": {kind: ref, needs: true},
	}},
	"lessons": {label: "title", parent: "topic_id", above: "topics", function: lessonOf, fields: map[string]field{
		"title": {line, 100, true, nil}, "summary": {long, 300, false, nil}, "topic_id": {kind: ref, needs: true},
		"kind": {line, 20, true, []string{"video", "slides", "reading"}}, "status": {line, 20, true, []string{"draft", "published"}},
		"media_url": {kind: media, most: 600}, "poster_url": {kind: media, most: 600}, "captions_url": {kind: media, most: 600},
		"body": {long, 12000, false, nil}, "seconds": {kind: number, most: 14400},
	}},
	"questions": {label: "prompt", parent: "lesson_id", above: "lessons", function: fmt.Sprintf(partOf, "questions"), fields: map[string]field{
		"prompt": {long, 400, true, nil}, "options": {kind: choices, needs: true}, "answer": {line, 1, true, []string{"A", "B", "C", "D", "E", "F"}},
		"explanation": {long, 500, false, nil}, "level": {line, 20, true, []string{"Remember", "Understand", "Apply"}},
		"stop_at": {kind: number, most: 14400}, "skill_id": {kind: ref}, "lesson_id": {kind: ref, needs: true},
	}},
	"cards": {label: "front", parent: "lesson_id", above: "lessons", function: fmt.Sprintf(partOf, "cards"), fields: map[string]field{
		"front": {long, 300, true, nil}, "back": {long, 500, true, nil}, "skill_id": {kind: ref}, "question_id": {kind: ref}, "lesson_id": {kind: ref, needs: true},
	}},
	"tasks": {label: "title", parent: "lesson_id", above: "lessons", function: fmt.Sprintf(partOf, "tasks"), fields: map[string]field{
		"title": {line, 100, true, nil}, "prompt": {long, 600, false, nil}, "proof": {long, 300, false, nil}, "skill_id": {kind: ref}, "lesson_id": {kind: ref, needs: true},
	}},
	"skills": {label: "name", function: `select function_id::text from lms.skills where id = $1`, fields: map[string]field{
		"name": {line, 80, true, nil}, "about": {long, 240, false, nil}, "function_id": {kind: ref}, "stage_id": {kind: ref},
	}},
	"peaks": {label: "title", function: `select function_id::text from lms.peaks where id = $1`, fields: map[string]field{
		"title": {line, 60, true, nil}, "function_id": {kind: ref}, "starts_on": {kind: date, needs: true}, "ends_on": {kind: date, needs: true}, "skill_ids": {kind: refs},
	}},
	"functions": {label: "name", admin: true, fields: map[string]field{
		"code": {line, 12, true, nil}, "name": {line, 80, true, nil},
	}},
	"stages": {label: "name", admin: true, fields: map[string]field{
		"code": {line, 8, true, nil}, "name": {line, 40, true, nil}, "about": {line, 160, false, nil},
	}},
	"people": {label: "name", admin: true, fields: map[string]field{
		"name": {line, 40, true, nil}, "function_id": {kind: ref}, "role": {line, 10, true, []string{"admin", "lead", "member"}},
	}},
}

func isDay(value string) bool {
	_, err := time.Parse(time.DateOnly, value)
	return err == nil
}

// check turns one value from the form into one the database accepts.
func (f field) check(name string, raw json.RawMessage) (any, error) {
	label := strings.ReplaceAll(strings.TrimSuffix(strings.TrimSuffix(name, "_id"), "_url"), "_", " ")
	label = strings.ToUpper(label[:1]) + label[1:]
	wrong := bad("%s is not valid.", label)
	empty := string(raw) == "null" || string(raw) == `""`
	if empty && f.needs {
		return nil, bad("%s is empty.", label)
	}
	switch f.kind {
	case line, long, media:
		var text string
		if string(raw) == "null" {
			return "", nil
		}
		if json.Unmarshal(raw, &text) != nil {
			return nil, wrong
		}
		least := 0
		if f.needs {
			least = 1
		}
		text, err := clean(label, text, least, f.most)
		if err != nil {
			return nil, err
		}
		if f.kind == line && strings.ContainsAny(text, "\r\n") {
			return nil, bad("%s has to fit on one line.", label)
		}
		if f.oneOf != nil && !slices.Contains(f.oneOf, text) {
			return nil, wrong
		}
		if f.kind == media && text != "" && !ownPath(text) {
			u, err := url.Parse(text)
			if err != nil || u.Scheme != "https" || u.Host == "" {
				return nil, bad("%s has to be a link that starts with https://.", label)
			}
		}
		return text, nil
	case whole, number:
		if empty {
			return nil, nil
		}
		var n float64
		if json.Unmarshal(raw, &n) != nil || n < 0 || n > float64(f.most) {
			return nil, wrong
		}
		return n, nil
	case date:
		if empty {
			return nil, nil
		}
		var text string
		if json.Unmarshal(raw, &text) != nil || !isDay(text) {
			return nil, wrong
		}
		return text, nil
	case ref:
		if empty {
			return nil, nil
		}
		var text string
		if json.Unmarshal(raw, &text) != nil {
			return nil, wrong
		}
		return text, nil
	case refs:
		list := []string{}
		if !empty && json.Unmarshal(raw, &list) != nil {
			return nil, wrong
		}
		return list, nil
	case choices:
		var list []option
		if json.Unmarshal(raw, &list) != nil {
			return nil, wrong
		}
		return cleanOptions(list)
	}
	return nil, wrong
}

func ownPath(path string) bool {
	return (strings.HasPrefix(path, "/media/") || strings.HasPrefix(path, "/api/files/")) && !strings.Contains(path, "..")
}

type option struct {
	Key  string `json:"key"`
	Text string `json:"text"`
}

func cleanOptions(list []option) (string, error) {
	if len(list) < 2 || len(list) > 6 {
		return "", bad("A question needs between 2 and 6 options.")
	}
	for i := range list {
		text, err := clean("Option "+string(rune('A'+i)), list[i].Text, 1, 240)
		if err != nil {
			return "", err
		}
		list[i] = option{string(rune('A' + i)), text}
	}
	body, err := json.Marshal(list)
	return string(body), err
}

func itemKind(r *http.Request) (string, item, error) {
	name := chi.URLParam(r, "kind")
	it, ok := items[name]
	if !ok {
		return "", it, missing
	}
	if it.admin && who(r).Role != "admin" {
		return "", it, forbidden
	}
	return name, it, nil
}

func (it item) values(r *http.Request, w http.ResponseWriter) (map[string]any, error) {
	var form map[string]json.RawMessage
	if err := read(w, r, &form); err != nil {
		return nil, err
	}
	values := map[string]any{}
	for name, raw := range form {
		f, ok := it.fields[name]
		if !ok {
			return nil, bad("There is no field called %q.", name)
		}
		value, err := f.check(name, raw)
		if err != nil {
			return nil, err
		}
		values[name] = value
	}
	return values, nil
}

// mayEdit lets a lead work only inside content that belongs to their function.
func mayEdit(ctx context.Context, tx pgx.Tx, v viewer, it item, id string) error {
	if v.Role == "admin" {
		return nil
	}
	var function *string
	if err := tx.QueryRow(ctx, it.function, id).Scan(&function); err != nil {
		return err
	}
	if function == nil || *function != v.Function || v.Function == "" {
		return problem{http.StatusForbidden, "This belongs to another function. Ask an admin to change it."}
	}
	return nil
}

// mayPlace checks where a new or moved row is going.
func mayPlace(ctx context.Context, tx pgx.Tx, v viewer, it item, values map[string]any, creating bool) error {
	if v.Role == "admin" {
		return nil
	}
	if parent, ok := values[it.parent]; ok {
		return mayEdit(ctx, tx, v, items[it.above], fmt.Sprint(parent))
	}
	_, owned := it.fields["function_id"]
	function, given := values["function_id"]
	if owned && (creating || given) && function != any(v.Function) {
		return problem{http.StatusForbidden, "Choose your own function for this."}
	}
	return nil
}

// ready refuses a question without its answer and a published lesson with nothing to show.
func ready(ctx context.Context, tx pgx.Tx, name, id string) error {
	var fine bool
	switch name {
	case "questions":
		if err := tx.QueryRow(ctx, `select exists (select 1 from lms.questions q, jsonb_array_elements(q.options) o where q.id = $1 and o->>'key' = q.answer)`, id).Scan(&fine); err != nil {
			return err
		}
		if !fine {
			return bad("Choose the right answer from the options.")
		}
	case "lessons":
		if err := tx.QueryRow(ctx, `select status = 'draft' or (kind = 'reading' and body <> '') or (kind <> 'reading' and media_url <> '') from lms.lessons where id = $1`, id).Scan(&fine); err != nil {
			return err
		}
		if !fine {
			return bad("Add a video, slides or text before you publish this lesson.")
		}
	case "peaks":
		if err := tx.QueryRow(ctx, `select ends_on >= starts_on from lms.peaks where id = $1`, id).Scan(&fine); err != nil {
			return err
		}
		if !fine {
			return bad("The end date is before the start date.")
		}
	}
	return nil
}

// remember writes a change down and tells the browser its number, so the next click can undo it.
func remember(ctx context.Context, tx pgx.Tx, w http.ResponseWriter, v viewer, entity, id, action, label string, before, after any) error {
	var change string
	err := tx.QueryRow(ctx, `insert into lms.changes (workspace_id, person_id, entity, entity_id, action, label, before, after)
		values ($1, $2, $3, $4, $5, left($6, 120), $7, $8) returning id::text`, v.Workspace, v.ID, entity, id, action, label, before, after).Scan(&change)
	w.Header().Set("X-Change", change)
	return err
}

func (a *App) create(w http.ResponseWriter, r *http.Request) error {
	name, it, err := itemKind(r)
	if err != nil {
		return err
	}
	values, err := it.values(r, w)
	if err != nil {
		return err
	}
	for field, rule := range it.fields {
		if _, ok := values[field]; rule.needs && rule.oneOf == nil && !ok {
			return bad("%s is empty.", strings.ReplaceAll(strings.TrimSuffix(field, "_id"), "_", " "))
		}
	}
	v := who(r)
	ctx := r.Context()
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if err := mayPlace(ctx, tx, v, it, values, true); err != nil {
			return err
		}
		row, id, err := insertItem(ctx, tx, v, name, it, values)
		if err != nil {
			return err
		}
		if err := ready(ctx, tx, name, id); err != nil {
			return err
		}
		if err := remember(ctx, tx, w, v, name, id, "create", fmt.Sprint(values[it.label]), nil, row); err != nil {
			return err
		}
		return send(w, http.StatusCreated, json.RawMessage(row))
	})
}

// insertItem adds a row after its siblings.
func insertItem(ctx context.Context, tx pgx.Tx, v viewer, name string, it item, values map[string]any) (row, id string, err error) {
	columns, marks, args := []string{"workspace_id"}, []string{"$1"}, []any{v.Workspace}
	for field, value := range values {
		args = append(args, value)
		columns, marks = append(columns, field), append(marks, fmt.Sprintf("$%d", len(args)))
	}
	if name != "people" {
		sibling := "true"
		if it.parent != "" {
			args = append(args, values[it.parent])
			sibling = fmt.Sprintf("%s = $%d", it.parent, len(args))
		}
		columns = append(columns, "position")
		marks = append(marks, fmt.Sprintf(`(select coalesce(max(position), -1) + 1 from lms.%s where workspace_id = $1 and %s)`, name, sibling))
	}
	err = tx.QueryRow(ctx, fmt.Sprintf(`insert into lms.%s as x (%s) values (%s) returning to_jsonb(x)::text, x.id::text`,
		name, strings.Join(columns, ", "), strings.Join(marks, ", ")), args...).Scan(&row, &id)
	return row, id, err
}

func (a *App) update(w http.ResponseWriter, r *http.Request) error {
	name, it, err := itemKind(r)
	if err != nil {
		return err
	}
	values, err := it.values(r, w)
	if err != nil {
		return err
	}
	if len(values) == 0 {
		return bad("Nothing was changed.")
	}
	v, id := who(r), chi.URLParam(r, "id")
	if name == "people" && id == v.ID && values["role"] != nil && values["role"] != "admin" {
		return bad("You cannot remove your own admin role.")
	}
	ctx := r.Context()
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		var before, after string
		if err := tx.QueryRow(ctx, fmt.Sprintf(`select to_jsonb(x)::text from lms.%s x where workspace_id = $1 and id = $2 and removed_at is null for update`, name),
			v.Workspace, id).Scan(&before); err != nil {
			return err
		}
		if err := mayEdit(ctx, tx, v, it, id); err != nil {
			return err
		}
		if err := mayPlace(ctx, tx, v, it, values, false); err != nil {
			return err
		}
		sets, args := []string{}, []any{v.Workspace, id}
		for field, value := range values {
			args = append(args, value)
			sets = append(sets, fmt.Sprintf("%s = $%d", field, len(args)))
		}
		if name == "courses" || name == "lessons" {
			sets = append(sets, "updated_at = now()")
		}
		if err := tx.QueryRow(ctx, fmt.Sprintf(`update lms.%s x set %s where workspace_id = $1 and id = $2 returning to_jsonb(x)::text`,
			name, strings.Join(sets, ", ")), args...).Scan(&after); err != nil {
			return err
		}
		if err := ready(ctx, tx, name, id); err != nil {
			return err
		}
		var row map[string]any
		if err := json.Unmarshal([]byte(after), &row); err != nil {
			return err
		}
		if err := remember(ctx, tx, w, v, name, id, "update", fmt.Sprint(row[it.label]), before, after); err != nil {
			return err
		}
		return send(w, http.StatusOK, json.RawMessage(after))
	})
}

// remove hides a row and keeps it, so undo can bring it back with its history.
func (a *App) remove(w http.ResponseWriter, r *http.Request) error {
	name, it, err := itemKind(r)
	if err != nil {
		return err
	}
	v, id := who(r), chi.URLParam(r, "id")
	if name == "people" && id == v.ID {
		return bad("You cannot remove yourself.")
	}
	ctx := r.Context()
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if err := mayEdit(ctx, tx, v, it, id); err != nil {
			return err
		}
		var before, label string
		if err := tx.QueryRow(ctx, fmt.Sprintf(`update lms.%s x set removed_at = now() where workspace_id = $1 and id = $2 and removed_at is null
			returning (to_jsonb(x) - 'removed_at')::text, x.%s`, name, it.label), v.Workspace, id).Scan(&before, &label); err != nil {
			return err
		}
		if err := remember(ctx, tx, w, v, name, id, "remove", label, before, nil); err != nil {
			return err
		}
		return send(w, http.StatusOK, map[string]bool{"removed": true})
	})
}

func (a *App) reorder(w http.ResponseWriter, r *http.Request) error {
	name, it, err := itemKind(r)
	if err != nil {
		return err
	}
	var form struct {
		IDs []string `json:"ids"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	if name == "people" || len(form.IDs) == 0 || len(form.IDs) > 500 {
		return bad("There is nothing to reorder.")
	}
	v := who(r)
	ctx := r.Context()
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if v.Role != "admin" {
			for _, id := range form.IDs {
				if err := mayEdit(ctx, tx, v, it, id); err != nil {
					return err
				}
			}
		}
		if _, err := tx.Exec(ctx, fmt.Sprintf(`update lms.%s x set position = o.place from unnest($2::uuid[]) with ordinality o(id, place)
			where x.workspace_id = $1 and x.id = o.id`, name), v.Workspace, form.IDs); err != nil {
			return err
		}
		return send(w, http.StatusOK, map[string]bool{"saved": true})
	})
}

func (a *App) changes(w http.ResponseWriter, r *http.Request) error {
	return a.sendRow(w, r, `
		select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'entity', c.entity, 'entity_id', c.entity_id, 'action', c.action, 'label', c.label,
			'who', p.name, 'created_at', c.created_at, 'undone_at', c.undone_at) order by c.created_at desc), '[]')
		from (select * from lms.changes where workspace_id = $1 order by created_at desc limit 60) c
		left join lms.people p on p.id = c.person_id`, who(r).Workspace)
}

// undo puts one change back. It only touches the fields that change had set.
func (a *App) undo(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	ctx := r.Context()
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		var entity, id, action string
		var before, after *string
		if err := tx.QueryRow(ctx, `update lms.changes set undone_at = now() where workspace_id = $1 and id = $2 and undone_at is null
			and ($3 = 'admin' or person_id = $4)
			returning entity, entity_id::text, action, before::text, after::text`, v.Workspace, chi.URLParam(r, "id"), v.Role, v.ID).Scan(&entity, &id, &action, &before, &after); err != nil {
			return err
		}
		it, known := items[entity]
		switch {
		case entity == "settings":
			if _, err := tx.Exec(ctx, `update lms.workspaces set settings = $2 where id = $1`, v.Workspace, before); err != nil {
				return err
			}
		case !known:
			return missing
		case action == "create":
			if _, err := tx.Exec(ctx, fmt.Sprintf(`update lms.%s set removed_at = now() where workspace_id = $1 and id = $2`, entity), v.Workspace, id); err != nil {
				return err
			}
		case action == "remove":
			if _, err := tx.Exec(ctx, fmt.Sprintf(`update lms.%s set removed_at = null where workspace_id = $1 and id = $2`, entity), v.Workspace, id); err != nil {
				return err
			}
		default:
			var was, is map[string]json.RawMessage
			if json.Unmarshal([]byte(*before), &was) != nil || json.Unmarshal([]byte(*after), &is) != nil {
				return missing
			}
			sets := []string{}
			for name := range it.fields {
				if string(was[name]) != string(is[name]) {
					sets = append(sets, fmt.Sprintf("%s = old.%s", name, name))
				}
			}
			if len(sets) == 0 {
				break
			}
			if _, err := tx.Exec(ctx, fmt.Sprintf(`update lms.%s x set %s from jsonb_populate_record(null::lms.%s, $3::jsonb) old
				where x.workspace_id = $1 and x.id = $2`, entity, strings.Join(sets, ", "), entity), v.Workspace, id, *before); err != nil {
				return err
			}
		}
		return send(w, http.StatusOK, map[string]string{"entity": entity})
	})
}
