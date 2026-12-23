package app

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

// content is the whole library, drafts included, with how each lesson is doing.
func (a *App) content(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	return a.sendRow(w, r, `
		with firsts as (
			select q.lesson_id, count(*) answers, count(*) filter (where a.correct) "right"
			from lms.answers a join lms.questions q on q.id = a.question_id and q.removed_at is null
			where a.workspace_id = $1 and a.attempt = 1 group by 1
		), lesson_rows as (
			select l.topic_id, jsonb_agg(jsonb_build_object(
				'id', l.id, 'title', l.title, 'kind', l.kind, 'status', l.status, 'seconds', l.seconds, 'poster_url', l.poster_url, 'has_media', l.media_url <> '' or l.body <> '',
				'questions', (select count(*) from lms.questions q where q.lesson_id = l.id and q.removed_at is null),
				'cards', (select count(*) from lms.cards c where c.lesson_id = l.id and c.removed_at is null),
				'tasks', (select count(*) from lms.tasks t where t.lesson_id = l.id and t.removed_at is null),
				'finished', (select count(*) from lms.progress p where p.lesson_id = l.id and p.finished_at is not null),
				'voices', (select count(*) from lms.voices o where o.lesson_id = l.id and o.answered_at is null),
				'answers', coalesce(f.answers, 0), 'right', coalesce(f."right", 0)) order by l.position) lessons
			from lms.lessons l left join firsts f on f.lesson_id = l.id
			where l.workspace_id = $1 and l.removed_at is null group by 1
		), topic_rows as (
			select t.course_id, jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'lessons', coalesce(l.lessons, '[]')) order by t.position) topics
			from lms.topics t left join lesson_rows l on l.topic_id = t.id
			where t.workspace_id = $1 and t.removed_at is null group by 1
		)
		select jsonb_build_object(
			'courses', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'summary', c.summary, 'cover', c.cover, 'function_id', c.function_id,
					'owner', c.owner, 'review_on', c.review_on, 'overdue', coalesce(c.review_on < `+todaySQL+`, false), 'status', c.status, 'sample', c.sample, 'updated_at', c.updated_at,
					'topics', coalesce(t.topics, '[]')) order by c.position), '[]')
				from lms.courses c left join topic_rows t on t.course_id = c.id where c.workspace_id = $1 and c.removed_at is null),
			'skills', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'about', s.about, 'function_id', s.function_id, 'stage_id', s.stage_id,
					'questions', (select count(*) from lms.questions q where q.skill_id = s.id and q.removed_at is null),
					'cards', (select count(*) from lms.cards c where c.skill_id = s.id and c.removed_at is null),
					'tasks', (select count(*) from lms.tasks t where t.skill_id = s.id and t.removed_at is null)) order by s.position), '[]')
				from lms.skills s where s.workspace_id = $1 and s.removed_at is null))`, v.Workspace)
}

func (a *App) lessonEditor(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	return a.sendRow(w, r, `
		with firsts as (
			select a.question_id, a.choice, a.correct, a.sure from lms.answers a
			join lms.questions q on q.id = a.question_id and q.lesson_id = $2 where a.workspace_id = $1 and a.attempt = 1
		)
		select to_jsonb(l) - 'workspace_id' || jsonb_build_object(
			'topic', t.title, 'course', jsonb_build_object('id', c.id, 'title', c.title, 'function_id', c.function_id, 'status', c.status, 'sample', c.sample),
			'questions', (select coalesce(jsonb_agg((to_jsonb(q) - 'workspace_id') || jsonb_build_object(
					'people', (select count(*) from firsts f where f.question_id = q.id),
					'right', (select count(*) from firsts f where f.question_id = q.id and f.correct),
					'sure_right', (select count(*) from firsts f where f.question_id = q.id and f.correct and f.sure),
					'sure_wrong', (select count(*) from firsts f where f.question_id = q.id and f.sure and not f.correct),
					'choices', (select coalesce(jsonb_object_agg(x.choice, x.n), '{}') from (select choice, count(*) n from firsts f where f.question_id = q.id group by 1) x))
					order by q.position), '[]')
				from lms.questions q where q.lesson_id = l.id and q.removed_at is null),
			'cards', (select coalesce(jsonb_agg(to_jsonb(k) - 'workspace_id' order by k.position), '[]') from lms.cards k where k.lesson_id = l.id and k.removed_at is null),
			'tasks', (select coalesce(jsonb_agg(to_jsonb(k) - 'workspace_id' order by k.position), '[]') from lms.tasks k where k.lesson_id = l.id and k.removed_at is null),
			'voices', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'second', o.second, 'kind', o.kind, 'body', o.body, 'reply', o.reply, 'function_id', o.function_id, 'created_at', o.created_at) order by o.second), '[]')
				from lms.voices o where o.lesson_id = l.id))
		from lms.lessons l join lms.topics t on t.id = l.topic_id join lms.courses c on c.id = t.course_id
		where l.workspace_id = $1 and l.id = $2 and l.removed_at is null`, v.Workspace, chi.URLParam(r, "id"))
}

// importRows takes a whole sheet of questions and cards. One bad row stops all of it, and the
// answer names every row that needs fixing.
func (a *App) importRows(w http.ResponseWriter, r *http.Request) error {
	type questionRow struct {
		Ref         string   `json:"ref"`
		Prompt      string   `json:"prompt"`
		Options     []option `json:"options"`
		Answer      string   `json:"answer"`
		Explanation string   `json:"explanation"`
		Level       string   `json:"level"`
		StopAt      *float64 `json:"stop_at"`
		SkillID     *string  `json:"skill_id"`
	}
	type cardRow struct {
		Front   string  `json:"front"`
		Back    string  `json:"back"`
		Ref     string  `json:"ref"`
		SkillID *string `json:"skill_id"`
	}
	var form struct {
		Questions []questionRow `json:"questions"`
		Cards     []cardRow     `json:"cards"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	if len(form.Questions)+len(form.Cards) == 0 {
		return bad("The sheet has no questions and no cards.")
	}
	if len(form.Questions) > 200 || len(form.Cards) > 400 {
		return bad("Import at most 200 questions and 400 cards at a time.")
	}
	type rowProblem struct {
		Sheet   string `json:"sheet"`
		Row     int    `json:"row"`
		Message string `json:"message"`
	}
	var problems []rowProblem
	note := func(sheet string, i int, err error) {
		problems = append(problems, rowProblem{sheet, i + 1, err.Error()})
	}
	for i := range form.Questions {
		q := &form.Questions[i]
		var err error
		if q.Prompt, err = clean("The question", q.Prompt, 1, 400); err != nil {
			note("questions", i, err)
		}
		if q.Explanation, err = clean("The explanation", q.Explanation, 0, 500); err != nil {
			note("questions", i, err)
		}
		if _, err = cleanOptions(q.Options); err != nil {
			note("questions", i, err)
			continue
		}
		q.Answer = strings.ToUpper(strings.TrimSpace(q.Answer))
		if len(q.Answer) != 1 || q.Answer[0] < 'A' || int(q.Answer[0]-'A') >= len(q.Options) {
			note("questions", i, bad("The correct option %q is not one of the options.", q.Answer))
		}
		if q.Level != "Remember" && q.Level != "Apply" {
			q.Level = "Understand"
		}
		if q.StopAt != nil && (*q.StopAt < 0 || *q.StopAt > 14400) {
			note("questions", i, bad("The stop time is not valid."))
		}
	}
	for i := range form.Cards {
		c := &form.Cards[i]
		var err error
		if c.Front, err = clean("The front", c.Front, 1, 300); err != nil {
			note("cards", i, err)
		}
		if c.Back, err = clean("The back", c.Back, 1, 500); err != nil {
			note("cards", i, err)
		}
	}
	if problems != nil {
		return send(w, http.StatusUnprocessableEntity, map[string]any{"error": "Some rows need fixing. Nothing was imported.", "rows": problems})
	}
	v, lesson := who(r), chi.URLParam(r, "id")
	ctx := r.Context()
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if err := mayEdit(ctx, tx, v, items["lessons"], lesson); err != nil {
			return err
		}
		refs, skills := map[string]string{}, map[string]*string{}
		for _, q := range form.Questions {
			options, _ := cleanOptions(q.Options)
			row, id, err := insertItem(ctx, tx, v, "questions", items["questions"], map[string]any{
				"lesson_id": lesson, "prompt": q.Prompt, "options": options, "answer": q.Answer, "explanation": q.Explanation,
				"level": q.Level, "stop_at": orNull(q.StopAt), "skill_id": orNull(q.SkillID),
			})
			if err != nil {
				return err
			}
			if err := remember(ctx, tx, w, v, "questions", id, "create", q.Prompt, nil, row); err != nil {
				return err
			}
			if q.Ref != "" {
				refs[q.Ref], skills[q.Ref] = id, q.SkillID
			}
		}
		for _, c := range form.Cards {
			var question any
			if id, ok := refs[c.Ref]; ok {
				question = id
				if c.SkillID == nil {
					c.SkillID = skills[c.Ref]
				}
			}
			row, id, err := insertItem(ctx, tx, v, "cards", items["cards"], map[string]any{
				"lesson_id": lesson, "front": c.Front, "back": c.Back, "skill_id": orNull(c.SkillID), "question_id": question,
			})
			if err != nil {
				return err
			}
			if err := remember(ctx, tx, w, v, "cards", id, "create", c.Front, nil, row); err != nil {
				return err
			}
		}
		return send(w, http.StatusCreated, map[string]int{"questions": len(form.Questions), "cards": len(form.Cards)})
	})
}

func orNull[T any](p *T) any {
	if p == nil {
		return nil
	}
	return *p
}

// copyCourse duplicates a course with its lessons, questions, cards and tasks as a draft.
func (a *App) copyCourse(w http.ResponseWriter, r *http.Request) error {
	v, id, salt := who(r), chi.URLParam(r, "id"), randomCode()
	ctx := r.Context()
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		var copied, title string
		if err := tx.QueryRow(ctx, `
			insert into lms.courses (id, workspace_id, title, summary, cover, function_id, owner, review_on, status, sample, position)
			select md5($3 || id::text)::uuid, workspace_id, left(title || ' (copy)', 80), summary, cover, function_id, owner, review_on, 'draft', sample,
				(select max(position) + 1 from lms.courses where workspace_id = $1)
			from lms.courses where workspace_id = $1 and id = $2 and removed_at is null returning id::text, title`, v.Workspace, id, salt).Scan(&copied, &title); err != nil {
			return err
		}
		in := `(select t.id from lms.topics t where t.workspace_id = $1 and t.course_id = $2 and t.removed_at is null)`
		lessons := `(select l.id from lms.lessons l where l.removed_at is null and l.topic_id in ` + in + `)`
		for _, query := range []string{
			`insert into lms.topics (id, workspace_id, course_id, title, position)
				select md5($3 || id::text)::uuid, workspace_id, md5($3 || course_id::text)::uuid, title, position from lms.topics where id in ` + in,
			`insert into lms.lessons (id, workspace_id, topic_id, title, summary, kind, media_url, poster_url, captions_url, body, seconds, status, position)
				select md5($3 || id::text)::uuid, workspace_id, md5($3 || topic_id::text)::uuid, title, summary, kind, media_url, poster_url, captions_url, body, seconds, status, position
				from lms.lessons where id in ` + lessons,
			`insert into lms.questions (id, workspace_id, lesson_id, skill_id, prompt, options, answer, explanation, level, stop_at, position)
				select md5($3 || id::text)::uuid, workspace_id, md5($3 || lesson_id::text)::uuid, skill_id, prompt, options, answer, explanation, level, stop_at, position
				from lms.questions where removed_at is null and lesson_id in ` + lessons,
			`insert into lms.cards (id, workspace_id, lesson_id, skill_id, question_id, front, back, position)
				select md5($3 || c.id::text)::uuid, c.workspace_id, md5($3 || c.lesson_id::text)::uuid, c.skill_id,
					case when q.id is not null then md5($3 || q.id::text)::uuid end, c.front, c.back, c.position
				from lms.cards c left join lms.questions q on q.id = c.question_id and q.removed_at is null
				where c.removed_at is null and c.lesson_id in ` + lessons,
			`insert into lms.tasks (id, workspace_id, lesson_id, skill_id, title, prompt, proof, position)
				select md5($3 || id::text)::uuid, workspace_id, md5($3 || lesson_id::text)::uuid, skill_id, title, prompt, proof, position
				from lms.tasks where removed_at is null and lesson_id in ` + lessons,
		} {
			if _, err := tx.Exec(ctx, query, v.Workspace, id, salt); err != nil {
				return err
			}
		}
		if err := remember(ctx, tx, w, v, "courses", copied, "create", title, nil, nil); err != nil {
			return err
		}
		return send(w, http.StatusCreated, map[string]string{"id": copied})
	})
}

const (
	fileMost     = 4 << 20  // what a free serverless request can carry
	filesSample  = 12 << 20 // all files of one sample workspace
	filesOurOwn  = 200 << 20
	longestInMin = 5
)

var fileTypes = map[string]bool{
	"image/png": true, "image/jpeg": true, "image/webp": true, "video/mp4": true, "video/webm": true, "text/vtt": true,
}

func (a *App) upload(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, fileMost))
	if err != nil {
		return problem{http.StatusRequestEntityTooLarge, "This file is larger than 4 MB. Put longer videos on YouTube as Unlisted and paste the link."}
	}
	mime, _, _ := strings.Cut(http.DetectContentType(body), ";")
	if bytes.HasPrefix(bytes.TrimPrefix(body, []byte("\xef\xbb\xbf")), []byte("WEBVTT")) {
		mime = "text/vtt"
	}
	if !fileTypes[mime] {
		return bad("Upload a PNG, JPG, WebP, MP4, WebM or VTT file.")
	}
	name, err := clean("The file name", r.URL.Query().Get("name"), 1, 120)
	if err != nil {
		return err
	}
	most := filesOurOwn
	if v.Kind == "sample" {
		most = filesSample
	}
	var id string
	err = a.db.QueryRow(r.Context(), `
		insert into lms.files (workspace_id, name, mime, size, body)
		select $1, $2, $3, $4, $5 where (select coalesce(sum(size), 0) from lms.files where workspace_id = $1) + $4::int <= $6::int
		returning id::text`, v.Workspace, name, mime, len(body), body, most).Scan(&id)
	if err == pgx.ErrNoRows {
		return bad("This workspace is out of space for files.")
	}
	if err != nil {
		return err
	}
	return send(w, http.StatusCreated, map[string]string{"url": "/api/files/" + id, "mime": mime})
}

// file supports ranges, because Safari refuses to play a video without them.
func (a *App) file(w http.ResponseWriter, r *http.Request) error {
	var name, mime string
	var body []byte
	var at time.Time
	if err := a.db.QueryRow(r.Context(), `select name, mime, body, created_at from lms.files where workspace_id = $1 and id = $2`,
		who(r).Workspace, chi.URLParam(r, "id")).Scan(&name, &mime, &body, &at); err != nil {
		return err
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	w.Header().Set("Cache-Control", fmt.Sprintf("private, max-age=%d, immutable", 7*24*60*60))
	http.ServeContent(w, r, name, at, bytes.NewReader(body))
	return nil
}
