// Package sample builds the workspace every visitor gets a copy of: one official module, a few
// sample lessons and invented people whose activity shows each kind of problem once.
package sample

import (
	"context"
	"crypto/md5"
	_ "embed"
	"encoding/json"
	"fmt"
	"math"
	"math/rand/v2"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"nirvana/api/internal/insight"
	"nirvana/api/internal/store"
)

// Raise the version when the sample changes. The next start rebuilds the template.
const version = "3"

//go:embed pdp.json
var pdpFile []byte

func id(parts ...string) string {
	sum := md5.Sum([]byte("nirvana/" + strings.Join(parts, "/")))
	return fmt.Sprintf("%x-%x-%x-%x-%x", sum[0:4], sum[4:6], sum[6:8], sum[8:10], sum[10:16])
}

var (
	Template = id("template")
	Visitor  = id("person", "visitor") // the person who opens a copy
)

type row = map[string]any

type builder struct {
	now  time.Time
	rand *rand.Rand
	rows map[string][]row
}

// Ensure builds the template once per version.
func Ensure(ctx context.Context, pool *pgxpool.Pool) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := store.Lock(ctx, tx); err != nil {
			return err
		}
		var current string
		err := tx.QueryRow(ctx, `select coalesce((select value from lms.meta where key = 'sample'), '')`).Scan(&current)
		if err != nil || current == version {
			return err
		}
		if _, err := tx.Exec(ctx, `delete from lms.workspaces where kind = 'template'`); err != nil {
			return err
		}
		if err := build(ctx, tx, time.Now()); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `insert into lms.meta values ('sample', $1) on conflict (key) do update set value = excluded.value`, version)
		return err
	})
}

func build(ctx context.Context, tx pgx.Tx, now time.Time) error {
	list, err := withOfficialModule()
	if err != nil {
		return err
	}
	b := &builder{now: now.UTC(), rand: rand.New(rand.NewPCG(20, 27)), rows: map[string][]row{}}
	b.content(list)
	b.activity(list)

	if _, err := tx.Exec(ctx, `insert into lms.workspaces (id, kind, name, join_code, feed_code, created_at)
		values ($1, 'template', 'Nirvana sample', 'TEMPLATE', 'template', $2)`, Template, b.now); err != nil {
		return err
	}
	for _, table := range []string{
		"functions", "stages", "skills", "people", "courses", "topics", "lessons", "questions", "cards", "tasks",
		"peaks", "progress", "answers", "reviews", "recall", "checks", "voices", "decisions", "results",
	} {
		if err := store.Insert(ctx, tx, table, b.rows[table]); err != nil {
			return err
		}
	}
	return nil
}

// withOfficialModule reads the module given for the challenge and leaves its text untouched.
func withOfficialModule() ([]course, error) {
	var file struct {
		Title     string
		Video     struct{ Src, Poster, Captions string }
		Questions []struct {
			ID, Text, Answer, Explanation, Level string
			Options                              map[string]string
			Stop                                 float64
		}
		Cards []struct {
			Front, Back string
			Questions   []string
		}
	}
	if err := json.Unmarshal(pdpFile, &file); err != nil {
		return nil, fmt.Errorf("official module: %w", err)
	}
	pdp := lesson{
		key: "pdp", title: "PDP and KPI setting", kind: "video", seconds: 18.6,
		summary: "How to set KPIs, write an action step and use the PDP with your team leader.",
		media:   "/" + file.Video.Src, poster: "/" + file.Video.Poster, captions: "/" + file.Video.Captions,
		tasks: pdpTasks,
	}
	for _, q := range file.Questions {
		options := make([]string, 0, len(q.Options))
		for i := range len(q.Options) {
			options = append(options, q.Options[string(rune('A'+i))])
		}
		trap := "A"
		if q.Answer == "A" {
			trap = "B"
		}
		pdp.questions = append(pdp.questions, question{q.ID, pdpSkill[q.ID], q.Text, options, q.Answer, q.Explanation, q.Level, q.Stop, trap})
	}
	for _, c := range file.Cards {
		pdp.cards = append(pdp.cards, card{c.Questions[0], pdpSkill[c.Questions[0]], c.Front, c.Back})
	}
	list := slices.Clone(courses)
	list[0].topics = slices.Clone(list[0].topics)
	list[0].topics[0].lessons = append([]lesson{pdp}, list[0].topics[0].lessons...)
	return list, nil
}

func (b *builder) add(table string, r row) {
	r["workspace_id"] = Template
	b.rows[table] = append(b.rows[table], r)
}

func orNil(value string, make func(string) string) any {
	if value == "" {
		return nil
	}
	return make(value)
}

func functionID(code string) string { return id("function", code) }
func stageID(code string) string    { return id("stage", code) }
func skillID(key string) string     { return id("skill", key) }
func lessonID(key string) string    { return id("lesson", key) }

func (b *builder) day(offset int) string { return b.now.AddDate(0, 0, offset).Format(time.DateOnly) }

func (b *builder) content(list []course) {
	for i, f := range functions {
		b.add("functions", row{"id": functionID(f.code), "code": f.code, "name": f.name, "position": i})
	}
	for i, s := range stages {
		b.add("stages", row{"id": stageID(s.code), "code": s.code, "name": s.name, "about": s.about, "position": i})
	}
	for i, s := range skills {
		b.add("skills", row{
			"id": skillID(s.key), "name": s.name, "about": s.about, "position": i,
			"function_id": orNil(s.function, functionID), "stage_id": orNil(s.stage, stageID),
		})
	}
	for i, c := range list {
		courseID := id("course", c.key)
		b.add("courses", row{
			"id": courseID, "title": c.title, "summary": c.summary, "cover": c.cover, "owner": c.owner,
			"function_id": orNil(c.function, functionID), "review_on": b.day(c.reviewIn), "status": "published",
			"sample": c.sample, "position": i, "updated_at": b.now.AddDate(0, 0, -30),
		})
		for j, t := range c.topics {
			topicID := id("topic", c.key, t.title)
			b.add("topics", row{"id": topicID, "course_id": courseID, "title": t.title, "position": j})
			for k, l := range t.lessons {
				b.lesson(topicID, k, l)
			}
		}
	}
	for i, p := range peaks {
		ids := make([]string, len(p.skills))
		for j, key := range p.skills {
			ids[j] = skillID(key)
		}
		b.add("peaks", row{
			"id": id("peak", p.title), "function_id": orNil(p.function, functionID), "title": p.title,
			"starts_on": b.day(p.from), "ends_on": b.day(p.from + p.days - 1), "skill_ids": ids, "position": i,
		})
	}
	for _, r := range results {
		first := time.Date(b.now.Year(), b.now.Month(), 1, 0, 0, 0, 0, time.UTC)
		b.add("results", row{
			"id": id("result", r.function, r.stage), "function_id": functionID(r.function), "stage_id": stageID(r.stage),
			"month": first.Format(time.DateOnly), "plan": r.plan, "actual": r.actual,
		})
	}
}

func (b *builder) lesson(topicID string, position int, l lesson) {
	status := "published"
	if l.draft {
		status = "draft"
	}
	b.add("lessons", row{
		"id": lessonID(l.key), "topic_id": topicID, "title": l.title, "summary": l.summary, "kind": l.kind,
		"media_url": l.media, "poster_url": l.poster, "captions_url": l.captions, "body": l.body,
		"seconds": l.seconds, "status": status, "position": position, "updated_at": b.now.AddDate(0, 0, -30),
	})
	for i, q := range l.questions {
		options := make([]map[string]string, len(q.options))
		for j, text := range q.options {
			options[j] = map[string]string{"key": string(rune('A' + j)), "text": text}
		}
		var stop any
		if q.stop > 0 {
			stop = q.stop
		}
		b.add("questions", row{
			"id": id("question", q.key), "lesson_id": lessonID(l.key), "skill_id": skillID(q.skill), "prompt": q.prompt,
			"options": options, "answer": q.answer, "explanation": q.why, "level": q.level, "stop_at": stop, "position": i,
		})
	}
	for i, c := range l.cards {
		b.add("cards", row{
			"id": id("card", l.key, fmt.Sprint(i)), "lesson_id": lessonID(l.key), "skill_id": skillID(c.skill),
			"question_id": orNil(c.question, func(key string) string { return id("question", key) }),
			"front":       c.front, "back": c.back, "position": i,
		})
	}
	for i, t := range l.tasks {
		b.add("tasks", row{
			"id": id("task", t.title), "lesson_id": lessonID(l.key), "skill_id": skillID(t.skill),
			"title": t.title, "prompt": t.prompt, "proof": t.proof, "position": i,
		})
	}
}

// habit is how far a function gets with a skill, as shares of the people before it.
type habit struct{ understand, remember, apply, confirm float64 }

var usual = habit{0.84, 0.8, 0.67, 0.75}

// Each exception shows one cause the diagnosis can find.
var exceptions = map[string]habit{
	"oGV/open":        {1, 0.17, 0.5, 1},      // understood and forgotten, with a peak ahead
	"oGV/next":        {0.84, 0.4, 0.4, 1},    // the same, a little better
	"oGTa/e/route":    {0.34, 1, 1, 1},        // the lesson works for others
	"iGV/approved":    {1, 1, 0.84, 1},        // proven, and the result still lags
	"EwA/route":       {1, 0.84, 0.84, 0},     // nobody checked the proof
	"EwA/kpi":         {1, 0.84, 0.67, 0.25},  // the same lead
	"BM/OPS/kpi":      {1, 0.84, 0.17, 1},     // known, never used
	"BM/OPS/action":   {1, 0.84, 0.17, 1},     //
	"TIM/kpi":         {1, 1, 0.84, 1},        // ready
	"TIM/action":      {1, 1, 0.84, 1},        //
	"TIM/narrow":      {1, 0.84, 0.84, 1},     //
	"oGV/approved":    {0.34, 0.67, 0.5, 0.5}, // one lesson that does not land
	"oGTa/e/approved": {0.34, 0.67, 0.5, 0.5}, //
	"BM/OPS/approved": {0.4, 0.67, 0.5, 0.5},  //
	"EwA/approved":    {0.4, 0.67, 0.5, 0.5},  //
	"ER/approved":     {0.4, 0.67, 0.5, 0.5},  //
	"BD/approved":     {0.34, 0.67, 0.5, 0.5}, //
	"FGL/approved":    {1, 0.84, 0.84, 1},     // the function that signs the contracts
	"TIM/approved":    {0.5, 0.67, 0.5, 0.5},  //
}

// Share of a function that opened a lesson, and when it started (days ago).
var started = map[string]float64{"FGL/funnel": 0.34, "FGL/oneline": 0.17, "BD/oneline": 0.5}

var opened = map[string][2]int{
	"pdp": {33, 24}, "steps": {27, 12}, "booth": {29, 21}, "stuck": {14, 6}, "funnel": {17, 7}, "oneline": {10, 4},
	"line": {30, 13}, "message": {24, 9},
}

func count(whole int, part float64) int { return int(math.Round(float64(whole) * part)) }

type person struct {
	id, function string
	seat         int
}

func (b *builder) activity(list []course) {
	var staff []person
	for _, f := range functions {
		for i, name := range names[f.code] {
			role := "member"
			if i == 0 {
				role = "lead"
			}
			p := person{id("person", f.code, name), f.code, i}
			staff = append(staff, p)
			b.add("people", row{
				"id": p.id, "name": name, "function_id": functionID(f.code), "role": role, "sample": true,
				"created_at": b.now.AddDate(0, 0, -40),
			})
		}
	}
	b.add("people", row{
		"id": Visitor, "name": "You", "function_id": functionID("oGV"), "role": "admin", "sample": false,
		"created_at": b.now.AddDate(0, 0, -7),
	})

	for _, c := range list {
		for _, t := range c.topics {
			for _, l := range t.lessons {
				if l.draft {
					continue
				}
				for _, f := range functions {
					if c.function != "" && c.function != f.code {
						continue
					}
					b.function(f.code, l, staff)
				}
			}
		}
	}
	b.visitor(list)

	for i, v := range voices {
		r := row{
			"id": id("voice", fmt.Sprint(i)), "lesson_id": lessonID(v.lesson), "function_id": functionID(v.function),
			"second": v.second, "kind": v.kind, "body": v.body, "reply": v.reply,
			"created_at": b.at(v.daysAgo, i), "answered_at": nil,
		}
		if v.reply != "" {
			r["answered_at"] = b.at(v.daysAgo-2, i)
		}
		b.add("voices", r)
	}
	for _, d := range decisions {
		b.add("decisions", row{
			"id": id("decision", d.skill, d.function), "skill_id": skillID(d.skill), "function_id": functionID(d.function),
			"cause": d.cause, "leaf": d.leaf, "problem": d.problem, "action": d.action, "owner": d.owner,
			"due_on": b.day(-d.closed), "share_before": d.before, "share_after": d.after,
			"created_at": b.at(d.made, 1), "closed_at": b.at(d.closed, 2),
		})
	}
}

// at gives an evening hour in Surabaya on a past day, and never a moment in the future.
func (b *builder) at(daysAgo, spread int) time.Time {
	day := b.now.AddDate(0, 0, -daysAgo)
	t := time.Date(day.Year(), day.Month(), day.Day(), 11+spread%5, (spread*17)%60, (spread*31)%60, 0, time.UTC)
	if limit := b.now.Add(-time.Duration(5+spread%50) * time.Minute); t.After(limit) {
		return limit
	}
	return t
}

func (b *builder) function(code string, l lesson, staff []person) {
	team := slices.DeleteFunc(slices.Clone(staff), func(p person) bool { return p.function != code })
	open := 1.0
	if v, ok := started[code+"/"+l.key]; ok {
		open = v
	}
	team = team[:count(len(team), open)]

	level := map[string]habit{}
	order := map[string][]int{}
	for i, s := range skills {
		h, ok := exceptions[code+"/"+s.key]
		if !ok {
			h = usual
		}
		level[s.key] = h
		// Rotate who falls behind, so one sample person is not always last.
		seats := make([]int, len(team))
		for j := range seats {
			seats[j] = (j + i) % len(team)
		}
		order[s.key] = seats
	}

	for seat, p := range team {
		window := opened[l.key]
		ago := window[1] + (seat*5+len(code))%(window[0]-window[1]+1)
		start := b.at(ago, seat)
		b.add("progress", row{
			"person_id": p.id, "lesson_id": lessonID(l.key), "seconds": l.seconds,
			"started_at": start, "finished_at": start.Add(time.Duration(4+seat) * time.Minute),
		})
		reached := map[string][4]bool{}
		for key, h := range level {
			rank := slices.Index(order[key], seat)
			understand := count(len(team), h.understand)
			apply := count(understand, h.apply)
			reached[key] = [4]bool{
				rank < understand,
				rank < count(understand, h.remember),
				rank < apply,
				rank < count(apply, h.confirm),
			}
		}
		b.answers(p, l, start, reached)
		b.cards(p, l, ago, seat, reached)
		b.tasks(p, l, ago, seat, team[0].id, reached)
	}
}

func (b *builder) answers(p person, l lesson, start time.Time, reached map[string][4]bool) {
	missed := map[string]int{}
	for i, q := range l.questions {
		at := start.Add(time.Duration(30+i*25) * time.Second)
		attempt := 1
		first := q.answer
		if !reached[q.skill][0] {
			// Someone who has not understood the skill misses its first questions, then a few others.
			if missed[q.skill] < 2 || b.rand.Float64() < 0.4 {
				missed[q.skill]++
				first = q.trap
				if b.rand.Float64() < 0.25 {
					first = other(q)
				}
			}
		}
		sure := b.rand.Float64() < 0.72
		if first != q.answer {
			sure = b.rand.Float64() < 0.55
		}
		b.answer(p.id, q, first, sure, attempt, at)
		if first != q.answer {
			b.answer(p.id, q, q.answer, b.rand.Float64() < 0.4, attempt+1, at.Add(12*time.Second))
		}
	}
}

func other(q question) string {
	for i := range q.options {
		if key := string(rune('A' + i)); key != q.answer && key != q.trap {
			return key
		}
	}
	return q.trap
}

func (b *builder) answer(personID string, q question, choice string, sure bool, attempt int, at time.Time) {
	b.add("answers", row{
		"id": id("answer", personID, q.key, fmt.Sprint(attempt)), "person_id": personID, "question_id": id("question", q.key),
		"choice": choice, "correct": choice == q.answer, "sure": sure, "attempt": attempt, "created_at": at,
	})
}

func (b *builder) cards(p person, l lesson, ago, seat int, reached map[string][4]bool) {
	for i, c := range l.cards {
		cardID := id("card", l.key, fmt.Sprint(i))
		first := b.at(ago, seat+1)
		today := time.Date(first.Year(), first.Month(), first.Day(), 0, 0, 0, 0, time.UTC)
		state := insight.Next(insight.Recall{Due: today}, true, today)
		last := first
		b.review(p.id, cardID, b.rand.Float64() < 0.86, 0, first)

		keeps := reached[c.skill][1]
		gap := 4 + (seat*3+i)%4
		if !keeps {
			gap = 6 + (seat*5+i)%14
		}
		// Some people never come back. Their cards stay in the first box.
		if (keeps || (seat+i)%3 != 0) && gap < ago {
			known := b.rand.Float64() < 0.94
			if !keeps {
				known = b.rand.Float64() < 0.22
			}
			last = b.at(ago-gap, seat+1)
			day := today.AddDate(0, 0, gap)
			state = insight.Next(state, known, day)
			b.review(p.id, cardID, known, gap, last)
			if known && keeps && ago-gap > 9 {
				last = b.at(ago-gap-8, seat+1)
				state = insight.Next(state, true, day.AddDate(0, 0, 8))
				b.review(p.id, cardID, true, 8, last)
			}
		}
		b.recall(p.id, cardID, state, first, last)
	}
}

func (b *builder) review(personID, cardID string, known bool, gap int, at time.Time) {
	b.add("reviews", row{
		"id": id("review", personID, cardID, at.Format(time.RFC3339)), "person_id": personID, "card_id": cardID,
		"known": known, "gap_days": gap, "created_at": at,
	})
}

func (b *builder) recall(personID, cardID string, state insight.Recall, first, last time.Time) {
	b.add("recall", row{
		"person_id": personID, "card_id": cardID, "box": state.Box, "due_on": state.Due.Format(time.DateOnly),
		"first_at": first, "last_at": last,
	})
}

// Three notes for each skill, so a lead who scrolls the list reads different people.
var proofs = map[string][3]string{
	"kpi": {
		"“Meetings attended” became “% of LoA created”.",
		"I dropped two KPIs that only counted activity.",
		"My third KPI is now “applicants who answered within a day”.",
	},
	"action": {
		"Call 10 applicants, because they went quiet, until 3 of them book an interview.",
		"Write to 5 faculty contacts, because we have none in science, until 1 gives us a slot.",
		"Post 4 stories, because questions repeat, until 20 people open the link.",
	},
	"open": {
		"Two wanted to teach, one wanted to travel. All three worried about money.",
		"One asked about safety, two asked how long it takes.",
		"All three wanted to improve their English before they apply.",
	},
	"next": {
		"Compare two projects on Thursday at 16.00. It happened.",
		"Call on Monday at 10.00. She moved it to Tuesday and came.",
		"Meet at the library on Friday at 13.00. He brought a friend.",
	},
	"route": {
		"They asked who pays the flight. I checked and answered the same day.",
		"They asked what happens if the host says no. I showed the step before it.",
		"They mixed up Finished and Completed. We drew the seven steps again.",
	},
	"approved": {
		"The contract was missing. The member sends it on Tuesday.",
		"The fee was not paid. The parents wanted to read the contract first.",
		"Both were missing. We agreed on a date to sign this Friday.",
	},
	"narrow": {
		"Applied to Accepted, 25%.",
		"Accepted to Approved, 40%.",
		"Sign up to Applied, 31%. I expected another one.",
	},
	"decide": {
		"Call the 12 quiet applicants by Friday. Five answered.",
		"Move the interview slots to the evening from Monday. Two more people came.",
		"One person owns the replies from today. The oldest reply is now one day.",
	},
}

// Most leads answer within three days. One lead lets proof wait.
func waited(function string, spread int) int {
	if function == "EwA" {
		return 4 + spread%4
	}
	return 1 + spread%3
}

func (b *builder) tasks(p person, l lesson, ago, seat int, leadID string, reached map[string][4]bool) {
	for i, t := range l.tasks {
		if !reached[t.skill][2] {
			continue
		}
		sent := max(1, ago-3-(seat+i)%5)
		r := row{
			"id": id("check", p.id, t.title), "task_id": id("task", t.title), "person_id": p.id,
			"note": proofs[t.skill][(seat+len(p.function))%3], "link": "", "status": "sent", "reply": "",
			"sent_at": b.at(sent, seat+i), "checked_by": nil, "checked_at": nil,
		}
		if reached[t.skill][3] {
			r["status"], r["checked_by"], r["checked_at"] = "confirmed", leadID, b.at(max(0, sent-2), seat+i+1)
		} else {
			r["sent_at"] = b.at(min(sent, waited(p.function, seat+i)), seat+i)
		}
		b.add("checks", r)
	}
}

// visitor gives the person who opens the sample one finished lesson from six days ago, so the
// first cards are due today and the second leaf can open right away.
func (b *builder) visitor(list []course) {
	const ago = 6
	l := list[1].topics[0].lessons[0]
	start := b.at(ago, 2)
	b.add("progress", row{
		"person_id": Visitor, "lesson_id": lessonID(l.key), "seconds": l.seconds,
		"started_at": start, "finished_at": start.Add(5 * time.Minute),
	})
	for i, q := range l.questions {
		at := start.Add(time.Duration(30+i*25) * time.Second)
		if i == 0 {
			b.answer(Visitor, q, q.trap, true, 1, at)
			b.answer(Visitor, q, q.answer, true, 2, at.Add(9*time.Second))
			continue
		}
		b.answer(Visitor, q, q.answer, true, 1, at)
	}
	for i := range l.cards {
		cardID := id("card", l.key, fmt.Sprint(i))
		first := b.at(ago, 3)
		b.review(Visitor, cardID, true, 0, first)
		b.recall(Visitor, cardID, insight.Recall{Box: 1, Due: b.now.AddDate(0, 0, -1)}, first, first)
	}
}
