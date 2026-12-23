package app

import (
	"encoding/csv"
	"net/http"
	"net/url"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"nirvana/api/internal/insight"
	"nirvana/api/internal/store"
)

// leavesSQL works out the four leaves of every skill for every person who needs it.
// Parameters: $1 workspace, $2 share of questions right at once, $3 share of cards kept.
const leavesSQL = `
	teach as (
		select s.id skill_id, s.function_id,
			(select count(*) from lms.questions q join lms.lessons l on l.id = q.lesson_id
				where q.skill_id = s.id and q.removed_at is null and l.removed_at is null and l.status = 'published') questions,
			(select count(*) from lms.cards c join lms.lessons l on l.id = c.lesson_id
				where c.skill_id = s.id and c.removed_at is null and l.removed_at is null and l.status = 'published') cards,
			(select count(*) from lms.tasks t join lms.lessons l on l.id = t.lesson_id
				where t.skill_id = s.id and t.removed_at is null and l.removed_at is null and l.status = 'published') tasks
		from lms.skills s where s.workspace_id = $1 and s.removed_at is null
	), facts as (
		select p.id person_id, t.skill_id, true needed, 0 answered, 0 first_right, 0 sure_wrong, 0 kept, null::timestamptz first_at,
			0 sent, 0 confirmed, 0 waiting, null::timestamptz waiting_since
		from lms.people p join teach t on t.questions > 0 and (t.function_id is null or t.function_id = p.function_id)
		where p.workspace_id = $1 and p.removed_at is null and p.function_id is not null
		union all
		select a.person_id, q.skill_id, false, count(*), count(*) filter (where a.correct), count(*) filter (where a.sure and not a.correct), 0, null, 0, 0, 0, null
		from lms.answers a join lms.questions q on q.id = a.question_id and q.removed_at is null
		where a.workspace_id = $1 and a.attempt = 1 group by 1, 2
		union all
		select r.person_id, c.skill_id, false, 0, 0, 0, count(*) filter (where r.box >= 2), min(r.first_at), 0, 0, 0, null
		from lms.recall r join lms.cards c on c.id = r.card_id and c.removed_at is null
		where r.workspace_id = $1 group by 1, 2
		union all
		select k.person_id, t.skill_id, false, 0, 0, 0, 0, null, count(*), count(*) filter (where k.status = 'confirmed'),
			count(*) filter (where k.status = 'sent'), min(k.sent_at) filter (where k.status = 'sent')
		from lms.checks k join lms.tasks t on t.id = k.task_id and t.removed_at is null
		where k.workspace_id = $1 and k.status <> 'returned' group by 1, 2
	), summed as (
		select person_id, skill_id, sum(answered)::int answered, sum(first_right)::int first_right, sum(sure_wrong)::int sure_wrong,
			sum(kept)::int kept, min(first_at) first_at, sum(sent)::int sent, sum(confirmed)::int confirmed,
			sum(waiting)::int waiting, min(waiting_since) waiting_since
		from facts group by 1, 2 having bool_or(needed)
	), leaves as (
		select s.*, p.function_id, t.questions, t.cards, t.tasks,
			s.first_right >= t.questions * $2::float8 understand,
			t.cards > 0 and s.kept >= t.cards * $3::float8 remember,
			s.sent > 0 apply,
			s.confirmed > 0 proven,
			coalesce(s.first_at < now() - interval '3 days', false) testable
		from summed s join teach t on t.skill_id = s.skill_id join lms.people p on p.id = s.person_id
	)`

// learn returns everything the member pages need, so moving between them asks nothing more.
func (a *App) learn(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	return a.sendRow(w, r, `
		with `+leavesSQL+`, answered as (
			select question_id, bool_or(correct) done, bool_or(correct and attempt = 1) first_right
			from lms.answers where person_id = $4 group by 1
		), lesson_rows as (
			select l.*, p.started_at, p.finished_at, p.seconds watched,
				(select count(*) from lms.questions q where q.lesson_id = l.id and q.removed_at is null) questions,
				(select count(*) from lms.questions q join answered a on a.question_id = q.id and a.done where q.lesson_id = l.id and q.removed_at is null) done,
				(select count(*) from lms.questions q join answered a on a.question_id = q.id and a.first_right where q.lesson_id = l.id and q.removed_at is null) first_right,
				(select count(*) from lms.cards c where c.lesson_id = l.id and c.removed_at is null) cards
			from lms.lessons l left join lms.progress p on p.lesson_id = l.id and p.person_id = $4
			where l.workspace_id = $1 and l.removed_at is null and l.status = 'published'
		), topic_rows as (
			select t.id, t.course_id, t.title, t.position, jsonb_agg(jsonb_build_object(
				'id', l.id, 'title', l.title, 'summary', l.summary, 'kind', l.kind, 'seconds', l.seconds, 'poster_url', l.poster_url,
				'questions', l.questions, 'done', l.done, 'first_right', l.first_right, 'cards', l.cards,
				'started_at', l.started_at, 'finished_at', l.finished_at) order by l.position) lessons
			from lms.topics t join lesson_rows l on l.topic_id = t.id
			where t.workspace_id = $1 and t.removed_at is null group by t.id
		)
		select jsonb_build_object(
			'courses', (select coalesce(jsonb_agg(jsonb_build_object(
					'id', c.id, 'title', c.title, 'summary', c.summary, 'cover', c.cover, 'function_id', c.function_id,
					'owner', c.owner, 'review_on', c.review_on, 'sample', c.sample, 'topics', t.topics) order by c.position), '[]')
				from lms.courses c join (
					select course_id, jsonb_agg(jsonb_build_object('id', id, 'title', title, 'lessons', lessons) order by position) topics
					from topic_rows group by 1) t on t.course_id = c.id
				where c.workspace_id = $1 and c.removed_at is null and c.status = 'published'),
			'skills', (select coalesce(jsonb_agg(jsonb_build_object(
					'id', s.id, 'name', s.name, 'about', s.about, 'function_id', s.function_id, 'stage_id', s.stage_id,
					'questions', l.questions, 'first_right', l.first_right, 'cards', l.cards, 'kept', l.kept, 'tasks', l.tasks,
					'understand', l.understand, 'remember', l.remember, 'apply', l.apply, 'proven', l.proven,
					'lesson_id', (select q.lesson_id from lms.questions q join lesson_rows x on x.id = q.lesson_id
						where q.skill_id = s.id and q.removed_at is null order by x.finished_at is not null, x.position limit 1)) order by s.position), '[]')
				from leaves l join lms.skills s on s.id = l.skill_id where l.person_id = $4),
			'tasks', (select coalesce(jsonb_agg(jsonb_build_object(
					'id', t.id, 'title', t.title, 'prompt', t.prompt, 'proof', t.proof, 'lesson_id', t.lesson_id, 'skill_id', t.skill_id,
					'open', l.finished_at is not null, 'status', k.status, 'note', k.note, 'link', k.link, 'reply', k.reply, 'sent_at', k.sent_at)
					order by l.finished_at nulls last, t.position), '[]')
				from lms.tasks t join lesson_rows l on l.id = t.lesson_id left join lms.checks k on k.task_id = t.id and k.person_id = $4
				where t.removed_at is null),
			'notices', (select coalesce(jsonb_agg(jsonb_build_object(
					'id', d.id, 'skill_id', d.skill_id, 'cause', d.cause, 'action', d.action, 'owner', d.owner, 'due_on', d.due_on) order by d.created_at desc), '[]')
				from lms.decisions d where d.workspace_id = $1 and d.closed_at is null
					and (d.function_id is null or d.function_id = nullif($5, '')::uuid)),
			'peaks', (select coalesce(jsonb_agg(jsonb_build_object(
					'id', p.id, 'title', p.title, 'function_id', p.function_id, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
					'days', p.starts_on - `+todaySQL+`, 'skill_ids', to_jsonb(p.skill_ids)) order by p.starts_on), '[]')
				from lms.peaks p where p.workspace_id = $1 and p.removed_at is null and p.ends_on >= `+todaySQL+`
					and (p.function_id is null or p.function_id = nullif($5, '')::uuid)))`,
		v.Workspace, v.Settings.UnderstandAt, v.Settings.RememberAt, v.ID, v.Function)
}

// lesson never sends an answer or an explanation before the person has earned it.
func (a *App) lesson(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	return a.sendRow(w, r, `
		select jsonb_build_object(
			'id', l.id, 'title', l.title, 'summary', l.summary, 'kind', l.kind, 'media_url', l.media_url, 'poster_url', l.poster_url,
			'captions_url', l.captions_url, 'body', l.body, 'seconds', l.seconds, 'status', l.status,
			'watched', coalesce(p.seconds, 0), 'finished_at', p.finished_at,
			'topic', t.title,
			'course', jsonb_build_object('id', c.id, 'title', c.title, 'owner', c.owner, 'review_on', c.review_on, 'sample', c.sample, 'function_id', c.function_id),
			'cards', (select count(*) from lms.cards x where x.lesson_id = l.id and x.removed_at is null),
			'questions', (select coalesce(jsonb_agg(jsonb_build_object(
					'id', q.id, 'prompt', q.prompt, 'options', q.options, 'stop_at', q.stop_at, 'skill_id', q.skill_id,
					'tries', x.tries, 'done', x.done,
					'answer', case when x.done then q.answer end, 'explanation', case when x.done then q.explanation end)
					order by q.stop_at nulls last, q.position), '[]')
				from lms.questions q cross join lateral (
					select count(*) tries, coalesce(bool_or(correct), false) done from lms.answers a where a.question_id = q.id and a.person_id = $3) x
				where q.lesson_id = l.id and q.removed_at is null),
			'tasks', (select coalesce(jsonb_agg(jsonb_build_object(
					'id', k.id, 'title', k.title, 'prompt', k.prompt, 'proof', k.proof, 'skill_id', k.skill_id,
					'status', x.status, 'note', x.note, 'link', x.link, 'reply', x.reply) order by k.position), '[]')
				from lms.tasks k left join lms.checks x on x.task_id = k.id and x.person_id = $3
				where k.lesson_id = l.id and k.removed_at is null),
			'replies', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'body', o.body, 'reply', o.reply, 'second', o.second) order by o.answered_at desc), '[]')
				from lms.voices o where o.lesson_id = l.id and o.reply <> ''))
		from lms.lessons l
		join lms.topics t on t.id = l.topic_id and t.removed_at is null
		join lms.courses c on c.id = t.course_id and c.removed_at is null
		left join lms.progress p on p.lesson_id = l.id and p.person_id = $3
		where l.workspace_id = $1 and l.id = $2 and l.removed_at is null
			and ($4 <> 'member' or (l.status = 'published' and c.status = 'published'))`,
		v.Workspace, chi.URLParam(r, "id"), v.ID, v.Role)
}

func (a *App) saveProgress(w http.ResponseWriter, r *http.Request) error {
	var form struct {
		Seconds  float64 `json:"seconds"`
		Finished bool    `json:"finished"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	if form.Seconds < 0 || form.Seconds > 24*60*60 {
		return bad("The position in the video is not valid.")
	}
	v := who(r)
	return a.sendRow(w, r, `
		with l as (
			select id from lms.lessons where workspace_id = $1 and id = $2 and removed_at is null and (status = 'published' or $6 <> 'member')
		), left_open as (
			select count(*) n from lms.questions q where q.lesson_id = $2 and q.removed_at is null
				and not exists (select 1 from lms.answers a where a.question_id = q.id and a.person_id = $3 and a.correct)
		), saved as (
			insert into lms.progress as p (workspace_id, person_id, lesson_id, seconds, finished_at)
			select $1, $3, l.id, $4::numeric, case when $5::bool and left_open.n = 0 then now() end from l, left_open
			on conflict (person_id, lesson_id) do update
				set seconds = greatest(p.seconds, excluded.seconds), finished_at = coalesce(p.finished_at, excluded.finished_at)
			returning finished_at
		)
		select jsonb_build_object('finished', saved.finished_at is not null, 'open', left_open.n) from saved, left_open`,
		v.Workspace, chi.URLParam(r, "id"), v.ID, form.Seconds, form.Finished, v.Role)
}

func (a *App) answer(w http.ResponseWriter, r *http.Request) error {
	var form struct {
		Choice string `json:"choice"`
		Sure   bool   `json:"sure"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	v := who(r)
	return a.sendRow(w, r, `
		with q as (
			select q.id, q.lesson_id, q.answer, q.explanation from lms.questions q
			join lms.lessons l on l.id = q.lesson_id and l.removed_at is null and (l.status = 'published' or $6 <> 'member')
			where q.workspace_id = $1 and q.id = $2 and q.removed_at is null
				and exists (select 1 from jsonb_array_elements(q.options) o where o->>'key' = $4)
		), before as (
			select count(*) n, coalesce(bool_or(correct), false) done from lms.answers where person_id = $3 and question_id = $2
		), begun as (
			insert into lms.progress (workspace_id, person_id, lesson_id) select $1, $3, q.lesson_id from q on conflict do nothing
		), saved as (
			insert into lms.answers (workspace_id, person_id, question_id, choice, correct, sure, attempt)
			select $1, $3, q.id, $4, q.answer = $4, $5::bool, before.n + 1 from q, before where not before.done
			on conflict do nothing
		)
		select jsonb_build_object('correct', q.answer = $4, 'explanation', q.explanation, 'tries', before.n + 1) from q, before`,
		v.Workspace, chi.URLParam(r, "id"), v.ID, form.Choice, form.Sure, v.Role)
}

// sendVoice keeps no link to the person, and hides the function when it is small enough to guess.
func (a *App) sendVoice(w http.ResponseWriter, r *http.Request) error {
	var form struct {
		Second *float64 `json:"second"`
		Kind   string   `json:"kind"`
		Body   string   `json:"body"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	if form.Kind != "unclear" && form.Kind != "outdated" && form.Kind != "idea" {
		return bad("Choose what the note is about.")
	}
	body, err := clean("The note", form.Body, 0, 400)
	if err != nil {
		return err
	}
	v := who(r)
	if !a.limits.allow("voice/"+v.ID, 12, 10*time.Minute) {
		return problem{http.StatusTooManyRequests, "That is a lot of notes in a short time. Wait a few minutes."}
	}
	done, err := a.db.Exec(r.Context(), `
		insert into lms.voices (workspace_id, lesson_id, function_id, second, kind, body)
		select $1, l.id,
			case when (select count(*) from lms.people p where p.workspace_id = $1 and p.function_id = nullif($3, '')::uuid and p.removed_at is null) >= 4
				then nullif($3, '')::uuid end,
			$4::numeric, $5, $6
		from lms.lessons l where l.workspace_id = $1 and l.id = $2 and l.removed_at is null`,
		v.Workspace, chi.URLParam(r, "id"), v.Function, form.Second, form.Kind, body)
	if err != nil {
		return err
	}
	if done.RowsAffected() == 0 {
		return missing
	}
	return send(w, http.StatusCreated, map[string]bool{"sent": true})
}

func (a *App) sendProof(w http.ResponseWriter, r *http.Request) error {
	var form struct {
		Note string `json:"note"`
		Link string `json:"link"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	note, err := clean("What you did", form.Note, 1, 1000)
	if err != nil {
		return err
	}
	link, err := webLink(form.Link)
	if err != nil {
		return err
	}
	v := who(r)
	done, err := a.db.Exec(r.Context(), `
		insert into lms.checks as k (workspace_id, task_id, person_id, note, link)
		select $1, t.id, $3, $4, $5 from lms.tasks t where t.workspace_id = $1 and t.id = $2 and t.removed_at is null
		on conflict (person_id, task_id) do update
			set note = excluded.note, link = excluded.link, status = 'sent', sent_at = now(), checked_by = null, checked_at = null
			where k.status <> 'confirmed'`,
		v.Workspace, chi.URLParam(r, "id"), v.ID, note, link)
	if err != nil {
		return err
	}
	if done.RowsAffected() == 0 {
		return problem{http.StatusConflict, "This task is already confirmed, or it was removed."}
	}
	return send(w, http.StatusCreated, map[string]bool{"sent": true})
}

func webLink(value string) (string, error) {
	value, err := clean("The link", value, 0, 500)
	if err != nil || value == "" {
		return "", err
	}
	u, err := url.Parse(value)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
		return "", bad("The link has to start with https://.")
	}
	return value, nil
}

func (a *App) cards(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	return a.sendRow(w, r, `
		select coalesce(jsonb_agg(jsonb_build_object(
			'id', c.id, 'front', c.front, 'back', c.back, 'lesson_id', l.id, 'course_id', o.id, 'skill_id', c.skill_id,
			'function_id', coalesce(s.function_id, o.function_id), 'box', coalesce(r.box, 0), 'seen', r.card_id is not null,
			'due', case when r.card_id is not null then r.due_on <= `+todaySQL+` else p.finished_at is not null end,
			'due_on', r.due_on) order by o.position, t.position, l.position, c.position), '[]')
		from lms.cards c
		join lms.lessons l on l.id = c.lesson_id and l.removed_at is null and l.status = 'published'
		join lms.topics t on t.id = l.topic_id and t.removed_at is null
		join lms.courses o on o.id = t.course_id and o.removed_at is null and o.status = 'published'
		left join lms.skills s on s.id = c.skill_id
		left join lms.recall r on r.card_id = c.id and r.person_id = $2
		left join lms.progress p on p.lesson_id = l.id and p.person_id = $2
		where c.workspace_id = $1 and c.removed_at is null`, v.Workspace, v.ID)
}

// review accepts a batch, because a phone without signal keeps its answers and sends them later.
func (a *App) review(w http.ResponseWriter, r *http.Request) error {
	var form struct {
		Items []struct {
			ID     string    `json:"id"`
			CardID string    `json:"card_id"`
			Known  bool      `json:"known"`
			At     time.Time `json:"at"`
		} `json:"items"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	if len(form.Items) == 0 || len(form.Items) > 300 {
		return bad("Send between 1 and 300 cards at a time.")
	}
	v := who(r)
	ctx := r.Context()
	ids, cardIDs := make([]string, len(form.Items)), make([]string, len(form.Items))
	for i, item := range form.Items {
		ids[i], cardIDs[i] = item.ID, item.CardID
	}
	type state struct {
		insight.Recall
		first, last time.Time
		fresh       bool
	}
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		// One phone may retry while the first request is still running.
		if _, err := tx.Exec(ctx, `select 1 from lms.people where id = $1 for update`, v.ID); err != nil {
			return err
		}
		sent := map[string]bool{}
		rows, err := tx.Query(ctx, `select id::text from lms.reviews where id = any($1::uuid[])`, ids)
		if err != nil {
			return err
		}
		var id string
		if _, err := pgx.ForEachRow(rows, []any{&id}, func() error { sent[id] = true; return nil }); err != nil {
			return err
		}
		states := map[string]*state{}
		rows, err = tx.Query(ctx, `
			select c.id::text, coalesce(r.box, 0), coalesce(r.due_on, `+todaySQL+`), coalesce(r.first_at, now()), coalesce(r.last_at, now()), r.card_id is null
			from lms.cards c left join lms.recall r on r.card_id = c.id and r.person_id = $3
			where c.workspace_id = $1 and c.id = any($2::uuid[]) and c.removed_at is null`, v.Workspace, cardIDs, v.ID)
		if err != nil {
			return err
		}
		var s state
		if _, err := pgx.ForEachRow(rows, []any{&id, &s.Box, &s.Due, &s.first, &s.last, &s.fresh}, func() error {
			copied := s
			states[id] = &copied
			return nil
		}); err != nil {
			return err
		}

		now := time.Now()
		var reviews, recall []map[string]any
		touched := map[string]bool{}
		for _, item := range form.Items {
			card, ok := states[item.CardID]
			if !ok || sent[item.ID] {
				continue
			}
			sent[item.ID] = true
			at := item.At
			if at.After(now) || at.Before(now.AddDate(0, 0, -14)) {
				at = now
			}
			if card.fresh {
				card.first, card.last, card.fresh = at, at, false
			}
			reviews = append(reviews, map[string]any{
				"id": item.ID, "workspace_id": v.Workspace, "person_id": v.ID, "card_id": item.CardID, "known": item.Known,
				"gap_days": int(day(at).Sub(day(card.last)).Hours() / 24), "created_at": at,
			})
			card.Recall = insight.Next(card.Recall, item.Known, day(at))
			card.last = at
			touched[item.CardID] = true
		}
		changed := make([]string, 0, len(touched))
		for cardID := range touched {
			card := states[cardID]
			changed = append(changed, cardID)
			recall = append(recall, map[string]any{
				"workspace_id": v.Workspace, "person_id": v.ID, "card_id": cardID, "box": card.Box,
				"due_on": card.Due.Format(time.DateOnly), "first_at": card.first, "last_at": card.last,
			})
		}
		if err := store.Insert(ctx, tx, "reviews", reviews); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `delete from lms.recall where person_id = $1 and card_id = any($2::uuid[])`, v.ID, changed); err != nil {
			return err
		}
		if err := store.Insert(ctx, tx, "recall", recall); err != nil {
			return err
		}
		return send(w, http.StatusOK, map[string]int{"saved": len(reviews)})
	})
}

// day is midnight in Surabaya, written as a plain date.
func day(t time.Time) time.Time {
	y, m, d := t.In(local).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

func (a *App) ownProgress(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	return a.writeCSV(w, r, "my-progress", progressSQL+` and p.id = $2 order by c.position, t.position, l.position`, v.Workspace, v.ID)
}

// writeCSV streams any query as a sheet. Cells that a spreadsheet would run are made plain text.
func (a *App) writeCSV(w http.ResponseWriter, r *http.Request, name, query string, args ...any) error {
	rows, err := a.db.Query(r.Context(), query, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	head := make([]string, len(rows.FieldDescriptions()))
	for i, f := range rows.FieldDescriptions() {
		head[i] = f.Name
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`.csv"`)
	out := csv.NewWriter(w)
	if err := out.Write(head); err != nil {
		return err
	}
	line := make([]string, len(head))
	for rows.Next() {
		for i, raw := range rows.RawValues() {
			line[i] = plain(string(raw))
		}
		if err := out.Write(line); err != nil {
			return err
		}
	}
	out.Flush()
	if rows.Err() != nil {
		return rows.Err()
	}
	return out.Error()
}

func plain(cell string) string {
	if cell == "" {
		return cell
	}
	switch cell[0] {
	case '=', '+', '-', '@', '\t', '\r':
		return "'" + cell
	}
	return cell
}
