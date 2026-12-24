package app

import (
	"context"
	"crypto/subtle"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

func (a *App) people(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	return a.sendRow(w, r, peopleSQL, v.Workspace, v.Settings.UnderstandAt, v.Settings.RememberAt, scope(r))
}

const peopleSQL = `
		with ` + leavesSQL + `, sums as (
			select person_id, count(*) skills, count(*) filter (where understand) understand, count(*) filter (where remember) remember,
				count(*) filter (where apply) apply, count(*) filter (where proven) proven, sum(waiting) waiting
			from leaves group by 1
		)
		select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'role', p.role, 'function_id', p.function_id, 'sample', p.sample,
			'created_at', p.created_at, 'last_at', greatest(p.seen_at,
				(select max(created_at) from lms.answers a where a.person_id = p.id), (select max(last_at) from lms.recall c where c.person_id = p.id)),
			'lessons', (select count(*) from lms.progress g where g.person_id = p.id and g.finished_at is not null),
			'skills', coalesce(s.skills, 0), 'understand', coalesce(s.understand, 0), 'remember', coalesce(s.remember, 0),
			'apply', coalesce(s.apply, 0), 'proven', coalesce(s.proven, 0), 'waiting', coalesce(s.waiting, 0)) order by p.sample, f.position nulls last, p.role = 'member', p.name), '[]')
		from lms.people p left join sums s on s.person_id = p.id left join lms.functions f on f.id = p.function_id
		where p.workspace_id = $1 and p.removed_at is null and ($4 = '' or p.function_id = nullif($4, '')::uuid)`

func (a *App) checks(w http.ResponseWriter, r *http.Request) error {
	return a.sendRow(w, r, checksSQL, who(r).Workspace, scope(r))
}

const checksSQL = `
		select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'person_id', p.id, 'person', p.name, 'function_id', p.function_id, 'task', t.title, 'prompt', t.prompt, 'proof', t.proof,
			'skill', s.name, 'skill_id', s.id, 'note', k.note, 'link', k.link, 'status', k.status, 'reply', k.reply, 'sent_at', k.sent_at, 'checked_at', k.checked_at, 'checked_by', c.name)
			order by k.status <> 'sent', case when k.status = 'sent' then k.sent_at end, k.checked_at desc), '[]')
		from (
			select * from lms.checks where workspace_id = $1 and status = 'sent'
			union all (select * from lms.checks where workspace_id = $1 and status <> 'sent' order by checked_at desc limit 60)
		) k join lms.people p on p.id = k.person_id and p.removed_at is null
		join lms.tasks t on t.id = k.task_id left join lms.skills s on s.id = t.skill_id left join lms.people c on c.id = k.checked_by
		where $2 = '' or p.function_id = nullif($2, '')::uuid`

func (a *App) answerCheck(w http.ResponseWriter, r *http.Request) error {
	var form struct {
		Confirm bool   `json:"confirm"`
		Reply   string `json:"reply"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	status, err := a.checkProof(r.Context(), who(r), chi.URLParam(r, "id"), form.Confirm, form.Reply)
	if err != nil {
		return err
	}
	return send(w, http.StatusOK, map[string]string{"status": status})
}

func (a *App) checkProof(ctx context.Context, v viewer, id string, confirm bool, reply string) (string, error) {
	reply, err := clean("The reply", reply, 0, 400)
	if err != nil {
		return "", err
	}
	if !confirm && reply == "" {
		return "", bad("Say what is still missing, so the member knows what to do.")
	}
	status := "returned"
	if confirm {
		status = "confirmed"
	}
	// Nobody confirms their own work, except someone trying the sample alone.
	done, err := a.db.Exec(ctx, `
		update lms.checks k set status = $4, reply = $5, checked_by = $3, checked_at = now()
		from lms.people p
		where k.workspace_id = $1 and k.id = $2 and k.status = 'sent' and p.id = k.person_id
			and ($6 = 'admin' or p.function_id = nullif($7, '')::uuid) and (p.id <> $3 or $8 = 'sample')`,
		v.Workspace, id, v.ID, status, reply, v.Role, v.Function, v.Kind)
	if err != nil {
		return "", err
	}
	if done.RowsAffected() == 0 {
		return "", problem{http.StatusConflict, "This task was already checked, or someone else has to check it."}
	}
	return status, nil
}

func (a *App) voices(w http.ResponseWriter, r *http.Request) error {
	return a.sendRow(w, r, voicesSQL, who(r).Workspace, scope(r))
}

const voicesSQL = `
		select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'lesson_id', l.id, 'lesson', l.title, 'seconds', l.seconds, 'kind', o.kind, 'body', o.body,
			'second', o.second, 'function_id', o.function_id, 'reply', o.reply, 'created_at', o.created_at, 'answered_at', o.answered_at) order by o.created_at desc), '[]')
		from lms.voices o join lms.lessons l on l.id = o.lesson_id
		where o.workspace_id = $1 and ($2 = '' or o.function_id = nullif($2, '')::uuid)`

func (a *App) answerVoice(w http.ResponseWriter, r *http.Request) error {
	var form struct {
		Reply string `json:"reply"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	if err := a.answerNote(r.Context(), who(r), chi.URLParam(r, "id"), form.Reply); err != nil {
		return err
	}
	return send(w, http.StatusOK, map[string]bool{"answered": true})
}

func (a *App) answerNote(ctx context.Context, v viewer, id, reply string) error {
	reply, err := clean("The reply", reply, 1, 400)
	if err != nil {
		return err
	}
	done, err := a.db.Exec(ctx, `update lms.voices set reply = $3, answered_at = now()
		where workspace_id = $1 and id = $2 and ($4 = 'admin' or function_id = nullif($5, '')::uuid)`,
		v.Workspace, id, reply, v.Role, v.Function)
	if err != nil {
		return err
	}
	if done.RowsAffected() == 0 {
		return missing
	}
	return nil
}

func (a *App) results(w http.ResponseWriter, r *http.Request) error {
	return a.sendRow(w, r, resultsSQL, who(r).Workspace)
}

const resultsSQL = `
		select jsonb_build_object('month', coalesce((select max(month) from lms.results where workspace_id = $1), date_trunc('month', ` + todaySQL + `)::date),
			'rows', (select coalesce(jsonb_agg(jsonb_build_object('function_id', function_id, 'stage_id', stage_id, 'plan', plan, 'actual', actual)), '[]')
				from lms.results where workspace_id = $1 and month = (select max(month) from lms.results where workspace_id = $1)))`

func (a *App) saveResults(w http.ResponseWriter, r *http.Request) error {
	var form struct {
		Month string        `json:"month"`
		Rows  []resultFacts `json:"rows"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	if err := a.storeResults(r.Context(), who(r), form.Month, form.Rows); err != nil {
		return err
	}
	return send(w, http.StatusOK, map[string]int{"saved": len(form.Rows)})
}

func (a *App) storeResults(ctx context.Context, v viewer, day string, rows []resultFacts) error {
	month, err := time.Parse(time.DateOnly, day)
	if err != nil || len(rows) > 500 {
		return bad("Pick a month for these numbers.")
	}
	first := time.Date(month.Year(), month.Month(), 1, 0, 0, 0, 0, time.UTC).Format(time.DateOnly)
	functions, stages := make([]string, len(rows)), make([]string, len(rows))
	plans, actuals := make([]int32, len(rows)), make([]int32, len(rows))
	for i, row := range rows {
		if row.Plan < 0 || row.Actual < 0 || row.Plan > 1e6 || row.Actual > 1e6 {
			return bad("The numbers have to be zero or more.")
		}
		functions[i], stages[i], plans[i], actuals[i] = row.FunctionID, row.StageID, int32(row.Plan), int32(row.Actual)
	}
	_, err = a.db.Exec(ctx, `
		insert into lms.results (workspace_id, function_id, stage_id, month, plan, actual)
		select $1, x.f, x.s, $2, x.p, x.a from unnest($3::uuid[], $4::uuid[], $5::int[], $6::int[]) x(f, s, p, a)
		on conflict (workspace_id, function_id, stage_id, month) do update set plan = excluded.plan, actual = excluded.actual`,
		v.Workspace, first, functions, stages, plans, actuals)
	return err
}

func (a *App) newCode(w http.ResponseWriter, r *http.Request) error {
	column, code := "join_code", joinCode()
	if chi.URLParam(r, "name") == "feed" {
		column, code = "feed_code", randomCode()
	}
	if _, err := a.db.Exec(r.Context(), `update lms.workspaces set `+column+` = $2 where id = $1`, who(r).Workspace, code); err != nil {
		return err
	}
	return send(w, http.StatusOK, map[string]string{"code": code})
}

// The first columns match the CSV of the first version of this site.
const progressSQL = `
	select left(p.id::text, 8) id, p.name, f.code department, l.title module,
		case when g.finished_at is not null then 'finished' else 'started' end status,
		to_char(g.started_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') started,
		to_char(g.finished_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') finished,
		q.questions, q.answered, q.first_right right_first_try,
		case when q.questions > 0 then round(100.0 * q.first_right / q.questions) end score_percent, q.answered - q.first_right needed_more_tries,
		(select count(*) from lms.recall r join lms.cards x on x.id = r.card_id and x.lesson_id = l.id where r.person_id = p.id and r.box > 0) cards_known,
		(select count(*) from lms.cards x where x.lesson_id = l.id and x.removed_at is null) cards,
		coalesce((select string_agg(t.title || ': ' || k.status, '; ') from lms.checks k join lms.tasks t on t.id = k.task_id and t.lesson_id = l.id where k.person_id = p.id), '') action_step,
		c.title course
	from lms.progress g
	join lms.people p on p.id = g.person_id and p.removed_at is null
	left join lms.functions f on f.id = p.function_id
	join lms.lessons l on l.id = g.lesson_id and l.removed_at is null
	join lms.topics t on t.id = l.topic_id
	join lms.courses c on c.id = t.course_id
	cross join lateral (
		select count(*) questions, count(a.id) answered, count(*) filter (where a.correct) first_right
		from lms.questions q left join lms.answers a on a.question_id = q.id and a.person_id = p.id and a.attempt = 1
		where q.lesson_id = l.id and q.removed_at is null) q
	where g.workspace_id = $1`

// Everything an admin can take out. Each query gets the workspace and, for skills, the rules.
var exports = map[string]string{
	"progress": progressSQL + ` order by f.position, p.name, c.position, t.position, l.position`,
	"skills": `with ` + leavesSQL + ` select f.code department, s.name skill, coalesce(g.name, 'Every step') exchange_step, count(*) people,
		count(*) filter (where x.answered > 0) started, count(*) filter (where understand) understand, count(*) filter (where remember) remember,
		count(*) filter (where apply) used, count(*) filter (where proven) proven, sum(waiting) waiting_for_lead
		from leaves x join lms.skills s on s.id = x.skill_id join lms.functions f on f.id = x.function_id left join lms.stages g on g.id = s.stage_id
		group by f.id, s.id, g.id order by f.position, s.position`,
	"answers": `select to_char(a.created_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') answered, left(p.id::text, 8) id, f.code department, l.title module,
		q.prompt question, a.choice, a.correct, a.sure, a.attempt
		from lms.answers a join lms.people p on p.id = a.person_id left join lms.functions f on f.id = p.function_id
		join lms.questions q on q.id = a.question_id join lms.lessons l on l.id = q.lesson_id where a.workspace_id = $1 order by a.created_at`,
	"questions": `select l.title module, q.prompt question, q.answer, count(a.id) people, count(*) filter (where a.correct) right_first_try,
		count(*) filter (where a.sure and not a.correct) sure_and_wrong,
		count(*) filter (where a.choice = 'A') a, count(*) filter (where a.choice = 'B') b, count(*) filter (where a.choice = 'C') c,
		count(*) filter (where a.choice = 'D') d, count(*) filter (where a.choice = 'E') e, count(*) filter (where a.choice = 'F') f
		from lms.questions q join lms.lessons l on l.id = q.lesson_id and l.removed_at is null
		left join lms.answers a on a.question_id = q.id and a.attempt = 1
		where q.workspace_id = $1 and q.removed_at is null group by q.id, l.id order by l.title, q.position`,
	"checks": `select to_char(k.sent_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') sent, left(p.id::text, 8) id, p.name, f.code department, t.title task,
		k.note, k.link, k.status, k.reply, c.name checked_by, to_char(k.checked_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') checked
		from lms.checks k join lms.people p on p.id = k.person_id left join lms.functions f on f.id = p.function_id
		join lms.tasks t on t.id = k.task_id left join lms.people c on c.id = k.checked_by where k.workspace_id = $1 order by k.sent_at`,
	"feedback": `select to_char(o.created_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD') sent, coalesce(f.code, 'small function') department, l.title module, o.second, o.kind, o.body note, o.reply
		from lms.voices o join lms.lessons l on l.id = o.lesson_id left join lms.functions f on f.id = o.function_id where o.workspace_id = $1 order by o.created_at`,
	"decisions": `select to_char(d.created_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD') made, coalesce(f.code, 'All') department, s.name skill, d.problem, d.action, d.owner, d.due_on, d.leaf,
		round(100 * d.share_before) percent_before, round(100 * d.share_after) percent_after
		from lms.decisions d join lms.skills s on s.id = d.skill_id left join lms.functions f on f.id = d.function_id where d.workspace_id = $1 order by d.created_at`,
}

func (a *App) sendExport(w http.ResponseWriter, r *http.Request, name, workspace string, s Settings) error {
	query, ok := exports[name]
	if !ok {
		return missing
	}
	args := []any{workspace}
	if name == "skills" {
		args = append(args, s.UnderstandAt, s.RememberAt)
	}
	return a.writeCSV(w, r, "nirvana-"+name, query, args...)
}

func (a *App) export(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	return a.sendExport(w, r, chi.URLParam(r, "name"), v.Workspace, v.Settings)
}

// feed lets Google Sheets read two tables with IMPORTDATA. The code in the address is the lock,
// and an admin can change it at any time.
func (a *App) feed(w http.ResponseWriter, r *http.Request) error {
	name := chi.URLParam(r, "name")
	if name != "progress" && name != "skills" {
		return missing
	}
	var workspace string
	if err := a.db.QueryRow(r.Context(), `select id::text from lms.workspaces where feed_code = $1 and kind <> 'template' and (expires_at is null or expires_at > now())`,
		chi.URLParam(r, "code")).Scan(&workspace); err != nil {
		return err
	}
	return a.sendExport(w, r, name, workspace, defaults())
}

func (a *App) backup(w http.ResponseWriter, r *http.Request) error {
	parts := []string{}
	for _, table := range []string{"functions", "stages", "skills", "courses", "topics", "lessons", "questions", "cards", "tasks", "peaks",
		"people", "progress", "answers", "reviews", "recall", "checks", "voices", "decisions", "results"} {
		parts = append(parts, `'`+table+`', (select coalesce(jsonb_agg(to_jsonb(x) - 'workspace_id'), '[]') from lms.`+table+` x where x.workspace_id = $1)`)
	}
	w.Header().Set("Content-Disposition", `attachment; filename="nirvana-backup.json"`)
	return a.sendRow(w, r, `select jsonb_build_object(`+strings.Join(parts, ", ")+`)`, who(r).Workspace)
}

// keep turns the sample into the real thing: it stops expiring and the invented people leave.
func (a *App) keep(w http.ResponseWriter, r *http.Request) error {
	var form struct {
		Code string `json:"code"`
		Name string `json:"name"`
	}
	if err := read(w, r, &form); err != nil {
		return err
	}
	v := who(r)
	name, err := clean("Your name", form.Name, 1, 40)
	if err != nil {
		return err
	}
	if !a.limits.allow("keep/"+address(r), 5, time.Hour) {
		return problem{http.StatusTooManyRequests, "Too many tries. Wait an hour."}
	}
	if a.options.OwnerCode == "" || subtle.ConstantTimeCompare([]byte(form.Code), []byte(a.options.OwnerCode)) != 1 {
		return problem{http.StatusForbidden, "This owner code is not right."}
	}
	ctx := r.Context()
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		done, err := tx.Exec(ctx, `update lms.workspaces set kind = 'live', expires_at = null where id = $1 and kind = 'sample'`, v.Workspace)
		if err != nil {
			return err
		}
		if done.RowsAffected() == 0 {
			return problem{http.StatusConflict, "This workspace is already yours."}
		}
		for _, query := range []string{
			`delete from lms.people where workspace_id = $1 and sample`,
			`delete from lms.voices where workspace_id = $1`,
			`delete from lms.decisions where workspace_id = $1`,
			`delete from lms.results where workspace_id = $1`,
			`delete from lms.peaks where workspace_id = $1`,
			`delete from lms.answers where workspace_id = $1`,
			`delete from lms.reviews where workspace_id = $1`,
			`delete from lms.recall where workspace_id = $1`,
			`delete from lms.progress where workspace_id = $1`,
			`delete from lms.checks where workspace_id = $1`,
			`delete from lms.sessions where workspace_id = $1`,
		} {
			if _, err := tx.Exec(ctx, query, v.Workspace); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, `update lms.people set name = $3 where workspace_id = $1 and id = $2`, v.Workspace, v.ID, name); err != nil {
			return err
		}
		if err := a.startSession(ctx, tx, w, r, v.Workspace, v.ID, 180*24*time.Hour); err != nil {
			return err
		}
		return send(w, http.StatusOK, map[string]string{"kind": "live"})
	})
}
