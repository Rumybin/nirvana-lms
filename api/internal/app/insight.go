package app

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"

	"github.com/go-chi/chi/v5"

	"nirvana/api/internal/insight"
)

type skillFacts struct {
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	About      string  `json:"about"`
	FunctionID *string `json:"function_id"`
	StageID    *string `json:"stage_id"`
	Stage      *string `json:"stage"`
	Questions  int     `json:"questions"`
	Cards      int     `json:"cards"`
	Task       string  `json:"task"`
	LessonID   *string `json:"lesson_id"`
}

type itemFacts struct {
	insight.Item
	SkillID  *string  `json:"skill_id"`
	LessonID string   `json:"lesson_id"`
	Lesson   string   `json:"lesson"`
	Prompt   string   `json:"prompt"`
	Answer   string   `json:"answer"`
	Options  []option `json:"options"`
}

type peakFacts struct {
	ID         string   `json:"id"`
	Title      string   `json:"title"`
	FunctionID *string  `json:"function_id"`
	StartsOn   string   `json:"starts_on"`
	EndsOn     string   `json:"ends_on"`
	Days       int      `json:"days"`
	SkillIDs   []string `json:"skill_ids"`
	Understand float64  `json:"understand"`
	Remember   float64  `json:"remember"`
}

type resultFacts struct {
	FunctionID string `json:"function_id"`
	StageID    string `json:"stage_id"`
	Plan       int    `json:"plan"`
	Actual     int    `json:"actual"`
}

type decisionFacts struct {
	ID         string   `json:"id"`
	SkillID    string   `json:"skill_id"`
	FunctionID *string  `json:"function_id"`
	Cause      string   `json:"cause"`
	Leaf       string   `json:"leaf"`
	Problem    string   `json:"problem"`
	Action     string   `json:"action"`
	Owner      string   `json:"owner"`
	DueOn      *string  `json:"due_on"`
	Before     float64  `json:"share_before"`
	After      *float64 `json:"share_after"`
	CreatedAt  string   `json:"created_at"`
	ClosedAt   *string  `json:"closed_at"`
}

type cellFacts struct {
	insight.Cell
	Finding insight.Finding `json:"finding"`
}

type overview struct {
	Cells     []cellFacts       `json:"cells"`
	Top       []insight.Finding `json:"top"`
	Skills    []skillFacts      `json:"skills"`
	Items     []itemFacts       `json:"items"`
	Peaks     []peakFacts       `json:"peaks"`
	Results   []resultFacts     `json:"results"`
	Decisions []decisionFacts   `json:"decisions"`
	Days      json.RawMessage   `json:"days"`
	Counts    json.RawMessage   `json:"counts"`
	Overdue   json.RawMessage   `json:"overdue"`
	Functions []struct {
		ID   string `json:"id"`
		Code string `json:"code"`
	} `json:"functions"`
}

// scope is the function a request may look at. Leads only ever see their own.
func scope(r *http.Request) string {
	if v := who(r); v.Role != "admin" {
		return v.Function
	}
	return r.URL.Query().Get("function")
}

func (a *App) loadOverview(ctx context.Context, v viewer, function string) (overview, error) {
	var o overview
	err := a.load(ctx, &o, `
		with `+leavesSQL+`, team as (
			select id from lms.people where workspace_id = $1 and removed_at is null and function_id is not null
				and ($4 = '' or function_id = nullif($4, '')::uuid)
		), cells as (
			select function_id, skill_id, count(*) people,
				count(*) filter (where answered > 0) started, count(*) filter (where understand) understand,
				count(*) filter (where remember) remember, count(*) filter (where apply) apply, count(*) filter (where proven) proven,
				count(*) filter (where understand and testable) testable, sum(waiting) waiting,
				coalesce(max(extract(day from now() - waiting_since)), 0)::int oldest_wait, count(*) filter (where sure_wrong > 0) sure_wrong
			from leaves group by 1, 2
		), firsts as (
			select a.* from lms.answers a join team on team.id = a.person_id where a.workspace_id = $1 and a.attempt = 1
		), choices as (
			select question_id, jsonb_object_agg(choice, n) choices from (select question_id, choice, count(*) n from firsts group by 1, 2) x group by 1
		), items as (
			select q.id, q.skill_id, q.lesson_id, l.title lesson, q.prompt, q.answer, q.options, count(f.id) people,
				count(*) filter (where f.correct) "right", count(*) filter (where f.correct and f.sure) sure_right,
				count(*) filter (where not f.correct and f.sure) sure_wrong,
				(select choices from choices c where c.question_id = q.id) choices
			from lms.questions q
			join lms.lessons l on l.id = q.lesson_id and l.removed_at is null and l.status = 'published'
			left join firsts f on f.question_id = q.id
			where q.workspace_id = $1 and q.removed_at is null group by q.id, l.id
		), recalls as (
			select v.person_id, v.created_at from lms.reviews v
			where v.workspace_id = $1 and v.created_at > now() - interval '30 days' and v.person_id in (select id from team)
		), counted as (
			select (created_at at time zone 'Asia/Jakarta')::date "day", count(*) answers, count(*) filter (where correct) "right", 0 reviews from firsts group by 1
			union all
			select (created_at at time zone 'Asia/Jakarta')::date, 0, 0, count(*) from recalls group by 1
		), days as (
			select d::date "day", coalesce(sum(c.answers), 0)::int answers, coalesce(sum(c."right"), 0)::int "right", coalesce(sum(c.reviews), 0)::int reviews
			from generate_series(`+todaySQL+` - 27, `+todaySQL+`, interval '1 day') d left join counted c on c."day" = d::date group by 1
		)
		select jsonb_build_object(
			'cells', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from cells c),
			'functions', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', code) order by position), '[]') from lms.functions where workspace_id = $1 and removed_at is null),
			'skills', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'about', s.about, 'function_id', s.function_id,
					'stage_id', s.stage_id, 'stage', g.name, 'questions', t.questions, 'cards', t.cards,
					'task', coalesce((select k.title from lms.tasks k join lms.lessons l on l.id = k.lesson_id and l.removed_at is null and l.status = 'published'
						where k.skill_id = s.id and k.removed_at is null order by k.position limit 1), ''),
					'lesson_id', (select i.lesson_id from items i where i.skill_id = s.id limit 1)) order by s.position), '[]')
				from lms.skills s join teach t on t.skill_id = s.id left join lms.stages g on g.id = s.stage_id),
			'items', (select coalesce(jsonb_agg(to_jsonb(i) order by i.lesson_id, i.id), '[]') from items i),
			'peaks', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'function_id', p.function_id,
					'starts_on', p.starts_on, 'ends_on', p.ends_on, 'days', p.starts_on - `+todaySQL+`, 'skill_ids', to_jsonb(p.skill_ids)) order by p.starts_on), '[]')
				from lms.peaks p where p.workspace_id = $1 and p.removed_at is null and p.ends_on >= `+todaySQL+`),
			'results', (select coalesce(jsonb_agg(jsonb_build_object('function_id', x.function_id, 'stage_id', x.stage_id, 'plan', x.plan, 'actual', x.actual)), '[]')
				from lms.results x where x.workspace_id = $1 and x.month = (select max(month) from lms.results where workspace_id = $1)),
			'decisions', (select coalesce(jsonb_agg(to_jsonb(d) - 'workspace_id' order by d.closed_at desc nulls first, d.created_at desc), '[]')
				from lms.decisions d where d.workspace_id = $1),
			'days', (select jsonb_agg(to_jsonb(d) order by d."day") from days d),
			'overdue', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'owner', c.owner, 'review_on', c.review_on) order by c.review_on), '[]')
				from lms.courses c where c.workspace_id = $1 and c.removed_at is null and c.status = 'published' and c.review_on < `+todaySQL+`),
			'counts', jsonb_build_object(
				'people', (select count(*) from team),
				'active', (select count(*) from (
					select person_id from firsts where created_at > now() - interval '7 days'
					union select person_id from recalls where created_at > now() - interval '7 days') x),
				'waiting', (select count(*) from lms.checks k join team on team.id = k.person_id where k.status = 'sent'),
				'voices', (select count(*) from lms.voices o where o.workspace_id = $1 and o.answered_at is null
					and ($4 = '' or o.function_id = nullif($4, '')::uuid))))`,
		v.Workspace, v.Settings.UnderstandAt, v.Settings.RememberAt, function)
	if err != nil {
		return o, err
	}
	o.read(function)
	return o, nil
}

func (o *overview) read(function string) {
	names := map[string]string{}
	for _, f := range o.Functions {
		names[f.ID] = f.Code
	}
	skills := map[string]skillFacts{}
	for _, s := range o.Skills {
		skills[s.ID] = s
	}
	hardest := map[string]itemFacts{}
	for i, item := range o.Items {
		o.Items[i].Item = insight.Judge(item.Item, item.Answer)
		if item.SkillID == nil || item.People == 0 {
			continue
		}
		worst, ok := hardest[*item.SkillID]
		if !ok || item.Right*worst.People < worst.Right*item.People {
			hardest[*item.SkillID] = item
		}
	}
	all := map[string]insight.Cell{}
	for _, c := range o.Cells {
		sum := all[c.SkillID]
		sum.Started += c.Started
		sum.Understand += c.Understand
		all[c.SkillID] = sum
	}
	share := func(part, whole int) float64 {
		if whole == 0 {
			return 0
		}
		return float64(part) / float64(whole)
	}

	var findings []insight.Finding
	cells := []cellFacts{}
	shared := map[string][]int{}
	arounds := []insight.Around{}
	for _, c := range o.Cells {
		skill := skills[c.SkillID]
		others := all[c.SkillID]
		around := insight.Around{
			Function: names[c.FunctionID], Skill: skill.Name, Cards: skill.Cards, Task: skill.Task,
			Hardest: hardest[c.SkillID].Prompt, PeakDays: -1,
			Others: share(others.Understand-c.Understand, others.Started-c.Started), OtherPeople: others.Started - c.Started,
		}
		if skill.Stage != nil {
			around.Stage = *skill.Stage
			for _, r := range o.Results {
				if r.FunctionID == c.FunctionID && r.StageID == *skill.StageID {
					around.Plan, around.Actual = r.Plan, r.Actual
				}
			}
		}
		for _, p := range o.Peaks {
			if (p.FunctionID == nil || *p.FunctionID == c.FunctionID) && slices.Contains(p.SkillIDs, c.SkillID) {
				around.Peak, around.PeakDays = p.Title, max(p.Days, 0)
				break
			}
		}
		c.Finding = insight.Diagnose(c.Cell, around)
		if function != "" && c.FunctionID != function {
			continue
		}
		if c.Finding.Cause.Shared() {
			key := c.SkillID + string(c.Finding.Cause)
			shared[key] = append(shared[key], len(cells))
		} else {
			findings = append(findings, c.Finding)
		}
		cells = append(cells, c)
		arounds = append(arounds, around)
	}
	for _, places := range shared {
		group := make([]insight.Cell, len(places))
		for i, place := range places {
			group[i] = cells[place].Cell
		}
		findings = append(findings, insight.Together(group, arounds[places[0]]))
	}
	for i, p := range o.Peaks {
		people, understand, remember := 0, 0, 0
		for _, c := range cells {
			if (p.FunctionID == nil || *p.FunctionID == c.FunctionID) && slices.Contains(p.SkillIDs, c.SkillID) {
				people += c.People
				understand += c.Understand
				remember += c.Remember
			}
		}
		o.Peaks[i].Understand, o.Peaks[i].Remember = share(understand, people), share(remember, people)
	}
	if function != "" {
		o.Peaks = slices.DeleteFunc(o.Peaks, func(p peakFacts) bool { return p.FunctionID != nil && *p.FunctionID != function })
		o.Decisions = slices.DeleteFunc(o.Decisions, func(d decisionFacts) bool { return d.FunctionID != nil && *d.FunctionID != function })
	}
	o.Cells = cells
	o.Top = insight.Rank(findings, 6)

	// An open decision shows the share as it is now, so the owner can watch it move.
	for i, d := range o.Decisions {
		if d.ClosedAt == nil {
			now := leafShare(cells, d.SkillID, d.FunctionID, d.Leaf)
			o.Decisions[i].After = &now
		}
	}
}

func leafShare(cells []cellFacts, skill string, function *string, leaf string) float64 {
	people, reached := 0, 0
	for _, c := range cells {
		if c.SkillID != skill || (function != nil && *function != c.FunctionID) {
			continue
		}
		people += c.People
		reached += map[string]int{"understand": c.Understand, "remember": c.Remember, "apply": c.Apply, "proven": c.Proven}[leaf]
	}
	if people == 0 {
		return 0
	}
	return float64(reached) / float64(people)
}

func (a *App) insight(w http.ResponseWriter, r *http.Request) error {
	o, err := a.loadOverview(r.Context(), who(r), scope(r))
	if err != nil {
		return err
	}
	return send(w, http.StatusOK, o)
}

// pulse is the small question the admin screen asks every few seconds. When the stamp moves,
// the page loads the rest again.
func (a *App) pulse(w http.ResponseWriter, r *http.Request) error {
	return a.sendRow(w, r, pulseSQL, who(r).Workspace, scope(r))
}

const pulseSQL = `
		with people as (
			select p.id, p.name, p.created_at, p.sample, f.code from lms.people p left join lms.functions f on f.id = p.function_id
			where p.workspace_id = $1 and p.removed_at is null and ($2 = '' or p.function_id = nullif($2, '')::uuid)
		), feed as (
			(select created_at "at", 'joined' kind, name who, code, null::text what, null::bool good, null::bool sure, null::uuid lesson_id
				from people where not sample order by created_at desc limit 6)
			union all
			(select a.created_at, 'answer', null, p.code, q.prompt, a.correct, a.sure, q.lesson_id
				from lms.answers a join people p on p.id = a.person_id join lms.questions q on q.id = a.question_id
				where a.workspace_id = $1 order by a.created_at desc limit 12)
			union all
			(select g.finished_at, 'finished', p.name, p.code, l.title, null, null, l.id
				from lms.progress g join people p on p.id = g.person_id join lms.lessons l on l.id = g.lesson_id
				where g.workspace_id = $1 and g.finished_at is not null order by g.finished_at desc limit 8)
			union all
			(select max(v.created_at), 'cards', null, p.code, count(*)::text, null, null, null
				from lms.reviews v join people p on p.id = v.person_id where v.workspace_id = $1 and v.created_at > now() - interval '3 days'
				group by p.code, date_trunc('hour', v.created_at) order by 1 desc limit 6)
			union all
			(select k.sent_at, 'proof', p.name, p.code, t.title, null, null, t.lesson_id
				from lms.checks k join people p on p.id = k.person_id join lms.tasks t on t.id = k.task_id
				where k.workspace_id = $1 and k.status = 'sent' order by k.sent_at desc limit 6)
			union all
			(select k.checked_at, 'confirmed', p.name, p.code, t.title, null, null, t.lesson_id
				from lms.checks k join people p on p.id = k.person_id join lms.tasks t on t.id = k.task_id
				where k.workspace_id = $1 and k.status = 'confirmed' order by k.checked_at desc limit 6)
			union all
			(select o.created_at, 'voice', null, f.code, l.title, null, null, l.id
				from lms.voices o join lms.lessons l on l.id = o.lesson_id left join lms.functions f on f.id = o.function_id
				where o.workspace_id = $1 and ($2 = '' or o.function_id = nullif($2, '')::uuid) order by o.created_at desc limit 6)
		), latest as (select * from feed order by "at" desc limit 16)
		select jsonb_build_object(
			'stamp', coalesce((select max("at")::text from latest), '') || '/' ||
				coalesce((select max(created_at)::text from lms.changes where workspace_id = $1), '') || '/' ||
				coalesce((select count(*) || ':' || count(closed_at) from lms.decisions where workspace_id = $1), ''),
			'items', (select coalesce(jsonb_agg(to_jsonb(l) order by l."at" desc), '[]') from latest l))`

// cell explains one square of the skill map: who is where, how memory holds, what people miss.
func (a *App) cell(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	function := chi.URLParam(r, "function")
	if function == "all" {
		function = ""
	}
	if v.Role != "admin" {
		function = v.Function
	}
	return a.sendRow(w, r, `
		with `+leavesSQL+`, team as (
			select p.id, p.name, p.role, f.code from lms.people p join lms.functions f on f.id = p.function_id
			where p.workspace_id = $1 and p.removed_at is null and ($5 = '' or p.function_id = nullif($5, '')::uuid)
		)
		select jsonb_build_object(
			'people', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'code', t.code, 'role', t.role, 'started', l.answered > 0,
					'understand', l.understand, 'remember', l.remember, 'apply', l.apply, 'proven', l.proven)
					order by l.proven desc, l.apply desc, l.remember desc, l.understand desc, l.answered desc, t.name), '[]')
				from leaves l join team t on t.id = l.person_id where l.skill_id = $4::uuid),
			'curve', (select coalesce(jsonb_agg(jsonb_build_object('from', x.lo, 'to', x.hi, 'known', x.known, 'total', x.total) order by x.lo), '[]') from (
				select b.lo, b.hi, count(*) filter (where v.known) known, count(*) total
				from lms.reviews v join lms.cards c on c.id = v.card_id and c.skill_id = $4::uuid join team t on t.id = v.person_id
				join (values (0, 0), (1, 5), (6, 10), (11, 15), (16, 400)) b(lo, hi) on v.gap_days between b.lo and b.hi
				where v.workspace_id = $1 group by 1, 2) x),
			'waiting', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', t.name, 'code', t.code, 'task', s.title, 'note', k.note, 'sent_at', k.sent_at) order by k.sent_at), '[]')
				from lms.checks k join team t on t.id = k.person_id join lms.tasks s on s.id = k.task_id and s.skill_id = $4::uuid where k.status = 'sent'))`,
		v.Workspace, v.Settings.UnderstandAt, v.Settings.RememberAt, chi.URLParam(r, "skill"), function)
}

type decisionForm struct {
	SkillID    string  `json:"skill_id"`
	FunctionID *string `json:"function_id"`
	Cause      string  `json:"cause"`
	Leaf       string  `json:"leaf"`
	Problem    string  `json:"problem"`
	Action     string  `json:"action"`
	Owner      string  `json:"owner"`
	DueOn      string  `json:"due_on"`
}

func (a *App) decide(w http.ResponseWriter, r *http.Request) error {
	var form decisionForm
	if err := read(w, r, &form); err != nil {
		return err
	}
	v := who(r)
	o, err := a.loadOverview(r.Context(), v, "")
	if err != nil {
		return err
	}
	id, before, err := a.saveDecision(r.Context(), v, o, form)
	if err != nil {
		return err
	}
	return send(w, http.StatusCreated, map[string]any{"id": id, "share_before": before})
}

// saveDecision keeps the share as it is today, so the result can be compared later.
func (a *App) saveDecision(ctx context.Context, v viewer, o overview, form decisionForm) (id string, before float64, err error) {
	if form.Problem, err = clean("The problem", form.Problem, 1, 300); err != nil {
		return "", 0, err
	}
	if form.Action, err = clean("The action", form.Action, 1, 300); err != nil {
		return "", 0, err
	}
	if form.Owner, err = clean("The owner", form.Owner, 1, 60); err != nil {
		return "", 0, err
	}
	if !isDay(form.DueOn) {
		return "", 0, bad("Pick a date for this decision.")
	}
	if !slices.Contains([]string{"understand", "remember", "apply", "proven"}, form.Leaf) {
		return "", 0, bad("Pick the leaf this decision should move.")
	}
	if v.Role != "admin" && (form.FunctionID == nil || *form.FunctionID != v.Function) {
		return "", 0, forbidden
	}
	before = leafShare(o.Cells, form.SkillID, form.FunctionID, form.Leaf)
	err = a.db.QueryRow(ctx, `
		insert into lms.decisions (workspace_id, skill_id, function_id, cause, leaf, problem, action, owner, due_on, share_before)
		values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
		v.Workspace, form.SkillID, form.FunctionID, form.Cause, form.Leaf, form.Problem, form.Action, form.Owner, form.DueOn, before).Scan(&id)
	return id, before, err
}

func (a *App) closeDecision(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	o, err := a.loadOverview(r.Context(), v, scope(r))
	if err != nil {
		return err
	}
	for _, d := range o.Decisions {
		if d.ID != chi.URLParam(r, "id") || d.ClosedAt != nil {
			continue
		}
		if v.Role != "admin" && (d.FunctionID == nil || *d.FunctionID != v.Function) {
			return forbidden
		}
		if _, err := a.db.Exec(r.Context(), `update lms.decisions set closed_at = now(), share_after = $3 where workspace_id = $1 and id = $2`,
			v.Workspace, d.ID, *d.After); err != nil {
			return err
		}
		return send(w, http.StatusOK, map[string]float64{"share_after": *d.After})
	}
	return missing
}
