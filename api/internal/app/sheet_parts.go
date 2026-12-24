package app

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"

	"nirvana/api/internal/insight"
)

// grid is a table the way a spreadsheet takes it: a header, then rows of text and numbers.
type grid [][]any

var leafNames = []string{"understand", "remember", "apply", "proven"}

// causeNames are short, because each has to fit in one small cell.
var causeNames = map[insight.Cause]string{
	insight.Empty:    "Not needed",
	insight.Start:    "Not opened",
	insight.Lesson:   "Lesson not clear",
	insight.Context:  "Needs an example",
	insight.Fades:    "Forgetting",
	insight.NoTask:   "No field task",
	insight.Practice: "Known, not used",
	insight.Check:    "Waiting for lead",
	insight.Process:  "Not about training",
	insight.Track:    "Growing",
	insight.Ready:    "Ready",
}

// serial is a moment the way a spreadsheet counts it: days since 30 December 1899, in local time.
func serial(t time.Time) float64 {
	_, offset := t.In(local).Zone()
	days := float64(t.Unix()+int64(offset))/86400 + 25569
	return math.Round(days*1e5) / 1e5
}

// dateCell turns 2027-01-12 or a full timestamp into a number the sheet shows as a date.
func dateCell(value *string) any {
	if value == nil {
		return ""
	}
	if t, err := time.Parse(time.DateOnly, *value); err == nil {
		return t.Unix()/86400 + 25569
	}
	if t, err := time.Parse(time.RFC3339Nano, *value); err == nil {
		return serial(t)
	}
	return ""
}

// next is the first problem that has no open decision yet.
func (o overview) next() *insight.Finding {
	for i, f := range o.Top {
		taken := slices.ContainsFunc(o.Decisions, func(d decisionFacts) bool {
			return d.ClosedAt == nil && d.SkillID == f.SkillID && d.Cause == string(f.Cause) && text(d.FunctionID) == f.FunctionID
		})
		if !taken {
			return &o.Top[i]
		}
	}
	return nil
}

func text(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

func findingName(f insight.Finding) string {
	return f.FunctionID + "/" + f.SkillID + "/" + string(f.Cause)
}

type sheetFacts struct {
	overview
	leaves map[string]string // the name an admin gave to each leaf
	codes  map[string]string // function ids to their short names
	skill  map[string]skillFacts
	steps  []step
	saved  struct {
		Month string        `json:"month"`
		Rows  []resultFacts `json:"rows"`
	}
}

type step struct{ ID, Name string }

func (f sheetFacts) code(id *string) string {
	if id == nil || f.codes[*id] == "" {
		return "Everyone"
	}
	return f.codes[*id]
}

func (f sheetFacts) leafHeads(before, after []any) []any {
	for _, leaf := range leafNames {
		before = append(before, f.leaves[leaf])
	}
	return append(before, after...)
}

// sheetParts is everything the linked sheet shows, cut into parts so a small change stays small.
// Names with an underscore are hidden tabs that the formulas of the sheet read.
func (a *App) sheetParts(ctx context.Context, v viewer, site string) (map[string]any, error) {
	o, err := a.loadOverview(ctx, v, "")
	if err != nil {
		return nil, err
	}
	names := v.Settings.Leaves
	f := sheetFacts{overview: o, codes: map[string]string{}, skill: map[string]skillFacts{}, leaves: map[string]string{
		"understand": names.Understand, "remember": names.Remember, "apply": names.Apply, "proven": names.Proven,
	}}
	for _, function := range o.Functions {
		f.codes[function.ID] = function.Code
	}
	for _, skill := range o.Skills {
		f.skill[skill.ID] = skill
	}
	if err := a.load(ctx, &f.steps, `
		select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by position), '[]')
		from lms.stages where workspace_id = $1 and removed_at is null`, v.Workspace); err != nil {
		return nil, err
	}
	if err := a.load(ctx, &f.saved, resultsSQL, v.Workspace); err != nil {
		return nil, err
	}
	parts := map[string]any{
		"_lists":     f.lists(),
		"_skills":    f.skills(),
		"_decisions": f.decisions(),
		"results":    f.results(),
	}
	if parts["_info"], err = f.info(v, site); err != nil {
		return nil, err
	}
	for name, load := range map[string]func(context.Context, viewer, sheetFacts) (any, error){
		"_people": a.sheetPeople, "_live": a.sheetLive, "inbox": a.sheetInbox,
	} {
		if parts[name], err = load(ctx, v, f); err != nil {
			return nil, err
		}
	}
	return parts, nil
}

// info answers single questions. The formulas look a value up by the name in the first column.
func (f sheetFacts) info(v viewer, site string) (grid, error) {
	var counts struct{ People, Active, Waiting, Voices int }
	if err := json.Unmarshal(f.Counts, &counts); err != nil {
		return nil, err
	}
	label := ""
	if v.Kind == "sample" {
		label = "Sample: invented people"
	}
	out := grid{
		{"What", "Value", "Share"},
		{"site", v.Settings.Name, ""},
		{"link", site, ""},
		{"label", label, ""},
		{"people", counts.People, ""},
		{"active", counts.Active, ""},
		{"proof", counts.Waiting, ""},
		{"notes", counts.Voices, ""},
		{"month", dateCell(&f.saved.Month), ""},
	}
	people, reached := 0, map[string]int{}
	for _, c := range f.Cells {
		people += c.People
		for leaf, n := range map[string]int{"understand": c.Understand, "remember": c.Remember, "apply": c.Apply, "proven": c.Proven} {
			reached[leaf] += n
		}
	}
	for i, leaf := range leafNames {
		out = append(out, []any{fmt.Sprintf("leaf %d", i+1), f.leaves[leaf], share(reached[leaf], people)})
	}

	event := []any{"", "", "", "", "", ""}
	if len(f.Peaks) > 0 {
		p := f.Peaks[0]
		event = []any{p.Title, f.code(p.FunctionID), dateCell(&p.StartsOn), dateCell(&p.EndsOn), rounded(p.Understand), rounded(p.Remember)}
	}
	for i, name := range []string{"event", "event for", "event starts", "event ends", "event 1", "event 2"} {
		out = append(out, []any{name, event[i], ""})
	}

	decision := []any{"", "Nothing to decide", "Every problem has an owner.", "", "", "", "", "", ""}
	if next := f.next(); next != nil {
		who, owner := "Everyone", "Content owner"
		if next.FunctionID != "" {
			who = f.codes[next.FunctionID]
			owner = who + " lead"
		}
		decision = []any{findingName(*next), next.Title, next.Why, next.Action, who, causeNames[next.Cause], f.skill[next.SkillID].Name,
			owner, dayFrom(7)}
	}
	for i, name := range []string{"decision", "decision title", "decision why", "decision action", "decision for", "decision cause", "decision skill",
		"decision owner", "decision until"} {
		out = append(out, []any{name, decision[i], ""})
	}
	return out, nil
}

func dayFrom(ahead int) any {
	day := time.Now().In(local).AddDate(0, 0, ahead).Format(time.DateOnly)
	return dateCell(&day)
}

func share(part, whole int) float64 {
	if whole == 0 {
		return 0
	}
	return rounded(float64(part) / float64(whole))
}

func rounded(v float64) float64 { return math.Round(v*1000) / 1000 }

func (f sheetFacts) skills() grid {
	out := grid{f.leafHeads([]any{"Function", "Skill", "Step", "People", "Started"}, []any{"What holds it back"})}
	for _, function := range f.Functions {
		for _, skill := range f.Skills {
			for _, c := range f.Cells {
				if c.FunctionID != function.ID || c.SkillID != skill.ID {
					continue
				}
				out = append(out, []any{function.Code, skill.Name, text(skill.Stage), c.People, c.Started, c.Understand, c.Remember, c.Apply, c.Proven,
					causeNames[c.Finding.Cause]})
			}
		}
	}
	return out
}

func (f sheetFacts) decisions() grid {
	out := grid{{"Made", "For", "Skill", "What we do", "Owner", "Until", "Leaf", "Before", "Now", "State"}}
	for _, d := range f.Decisions {
		now, state := d.Before, "Open"
		if d.After != nil {
			now = *d.After
		}
		if d.ClosedAt != nil {
			state = "Closed"
		}
		made, _, _ := strings.Cut(d.CreatedAt, "T")
		out = append(out, []any{dateCell(&made), f.code(d.FunctionID), f.skill[d.SkillID].Name, d.Action, d.Owner, dateCell(d.DueOn),
			f.leaves[d.Leaf], rounded(d.Before), rounded(now), state})
	}
	return out
}

func (f sheetFacts) lists() grid {
	columns := [][]string{{"Function"}, {"Skill"}, {"Show", "What holds it back"}, {"Step"}, {"Who", "Everyone"}}
	for _, function := range f.Functions {
		columns[0] = append(columns[0], function.Code)
		columns[4] = append(columns[4], function.Code)
	}
	for _, skill := range f.Skills {
		columns[1] = append(columns[1], skill.Name)
	}
	for _, leaf := range leafNames {
		columns[2] = append(columns[2], f.leaves[leaf])
	}
	for _, step := range f.steps {
		columns[3] = append(columns[3], step.Name)
	}
	out := grid{}
	for i := range max(len(columns[1]), len(columns[2]), len(columns[3]), len(columns[4])) {
		row := []any{}
		for _, column := range columns {
			value := ""
			if i < len(column) {
				value = column[i]
			}
			row = append(row, value)
		}
		out = append(out, row)
	}
	return out
}

func (a *App) sheetPeople(ctx context.Context, v viewer, f sheetFacts) (any, error) {
	var people []struct {
		Name, Role                                                    string
		FunctionID                                                    *string `json:"function_id"`
		LastAt                                                        *string `json:"last_at"`
		Lessons, Skills, Understand, Remember, Apply, Proven, Waiting int
	}
	if err := a.load(ctx, &people, peopleSQL, v.Workspace, v.Settings.UnderstandAt, v.Settings.RememberAt, ""); err != nil {
		return nil, err
	}
	out := grid{f.leafHeads([]any{"Name", "Function", "Role", "Last here", "Lessons", "Skills"}, []any{"Proof waiting"})}
	for _, p := range people {
		role := strings.ToUpper(p.Role[:1]) + p.Role[1:]
		out = append(out, []any{p.Name, f.code(p.FunctionID), role, dateCell(p.LastAt), p.Lessons, p.Skills, p.Understand, p.Remember, p.Apply, p.Proven, p.Waiting})
	}
	return out, nil
}

func (a *App) sheetLive(ctx context.Context, v viewer, f sheetFacts) (any, error) {
	var news struct {
		Items []struct {
			At, Kind        string
			Who, Code, What *string
			Good, Sure      *bool
		}
	}
	if err := a.load(ctx, &news, pulseSQL, v.Workspace, ""); err != nil {
		return nil, err
	}
	yes := func(b *bool) bool { return b != nil && *b }
	out := grid{{"When", "Who", "What happened"}}
	for _, item := range news.Items {
		what := ""
		switch item.Kind {
		case "joined":
			what = text(item.Who) + " joined"
		case "answer":
			what = "Someone got it right"
			if !yes(item.Good) {
				what = "Someone needs another try"
				if yes(item.Sure) {
					what = "Someone was sure, and wrong"
				}
			}
		case "finished":
			what = text(item.Who) + " finished a lesson"
		case "cards":
			what = "Practiced " + text(item.What) + " cards"
			if text(item.What) == "1" {
				what = "Practiced one card"
			}
		case "proof":
			what = text(item.Who) + " sent proof"
		case "confirmed":
			what = text(item.Who) + " was confirmed"
		case "voice":
			what = "A note came in"
		}
		who := text(item.Code)
		if who == "" {
			who = "A member"
		}
		out = append(out, []any{dateCell(&item.At), who, what})
	}
	return out, nil
}

// sheetInbox lists what waits for an answer. The first column is the id the sheet sends back.
func (a *App) sheetInbox(ctx context.Context, v viewer, f sheetFacts) (any, error) {
	var checks []struct {
		ID, Person, Task, Note, Link, Status string
		FunctionID                           *string `json:"function_id"`
		SentAt                               string  `json:"sent_at"`
	}
	if err := a.load(ctx, &checks, checksSQL, v.Workspace, ""); err != nil {
		return nil, err
	}
	out := grid{}
	for _, k := range checks {
		if k.Status == "sent" {
			out = append(out, []any{k.ID, "Proof", k.Person + ", " + f.code(k.FunctionID), k.Task, strings.TrimSpace(k.Note + "\n" + k.Link), dateCell(&k.SentAt)})
		}
	}
	var voices []struct {
		ID, Lesson, Kind, Body string
		Second                 *float64
		FunctionID             *string `json:"function_id"`
		CreatedAt              string  `json:"created_at"`
		AnsweredAt             *string `json:"answered_at"`
	}
	if err := a.load(ctx, &voices, voicesSQL, v.Workspace, ""); err != nil {
		return nil, err
	}
	for _, o := range voices {
		if o.AnsweredAt != nil {
			continue
		}
		from, about, body := "Someone", o.Lesson, o.Body
		if o.FunctionID != nil {
			from = "Someone in " + f.code(o.FunctionID)
		}
		if o.Second != nil {
			about += fmt.Sprintf(", at %d:%02d", int(*o.Second)/60, int(*o.Second)%60)
		}
		if body == "" {
			body = map[string]string{"unclear": "This part is not clear.", "outdated": "This part is out of date.", "idea": "An idea."}[o.Kind]
		}
		out = append(out, []any{o.ID, "Note", from, about, body, dateCell(&o.CreatedAt)})
	}
	// Whoever waits longest comes first.
	slices.SortStableFunc(out, func(x, y []any) int { return cmp.Compare(x[5].(float64), y[5].(float64)) })
	return append(grid{{"Id", "Kind", "From", "About", "What they wrote", "Since"}}, out...), nil
}

// results is the one table people type in. The sheet keeps the ids next to a hidden copy of the numbers.
func (f sheetFacts) results() any {
	numbers := map[string]resultFacts{}
	for _, row := range f.saved.Rows {
		numbers[row.FunctionID+row.StageID] = row
	}
	out := grid{{"Function", "Step", "Plan", "Done", "Function id", "Step id"}}
	for _, function := range f.Functions {
		for _, step := range f.steps {
			n := numbers[function.ID+step.ID]
			out = append(out, []any{function.Code, step.Name, n.Plan, n.Actual, function.ID, step.ID})
		}
	}
	return map[string]any{"month": f.saved.Month, "steps": len(f.steps), "rows": out}
}
