package app

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"nirvana/api/internal/localdb"
	"nirvana/api/internal/sample"
	"nirvana/api/internal/store"
)

var (
	server *httptest.Server
	db     *pgxpool.Pool
)

func TestMain(m *testing.M) {
	os.Exit(func() int {
		ctx := context.Background()
		url, stop, err := localdb.Start("", 0)
		if err != nil {
			fmt.Println(err)
			return 1
		}
		defer stop()
		if db, err = store.Open(ctx, url+"&pgbouncer=true"); err != nil {
			fmt.Println(err)
			return 1
		}
		defer db.Close()
		if err := sample.Ensure(ctx, db); err != nil {
			fmt.Println(err)
			return 1
		}
		scriptHost = httptest.NewServer(http.HandlerFunc(serveScripts))
		defer scriptHost.Close()
		server = httptest.NewServer(New(db, Options{OwnerCode: "right-code", Scripts: scriptHost.URL}).Handler())
		defer server.Close()
		return m.Run()
	}())
}

type object = map[string]any

type client struct {
	t    *testing.T
	http *http.Client
	ip   string
}

var visits int

func visitor(t *testing.T) *client {
	jar, _ := cookiejar.New(nil)
	visits++
	return &client{t, &http.Client{Jar: jar}, fmt.Sprintf("10.0.%d.%d", visits/250, visits%250)}
}

func (c *client) raw(method, path, kind string, body io.Reader) *http.Response {
	c.t.Helper()
	req, _ := http.NewRequest(method, server.URL+path, body)
	req.Header.Set("Content-Type", kind)
	req.Header.Set("X-Real-Ip", c.ip)
	if method != "GET" {
		req.Header.Set("Origin", server.URL)
	}
	res, err := c.http.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	return res
}

func (c *client) call(method, path string, body any, want int) string {
	c.t.Helper()
	var in io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		in = bytes.NewReader(b)
	}
	res := c.raw(method, path, "application/json", in)
	defer res.Body.Close()
	out, _ := io.ReadAll(res.Body)
	if res.StatusCode != want {
		c.t.Fatalf("%s %s: got %d, want %d: %s", method, path, res.StatusCode, want, out)
	}
	return string(out)
}

func (c *client) get(path string) object { return parse[object](c.t, c.call("GET", path, nil, 200)) }

func parse[T any](t *testing.T, body string) T {
	t.Helper()
	var v T
	if err := json.Unmarshal([]byte(body), &v); err != nil {
		t.Fatalf("not JSON: %v: %.200s", err, body)
	}
	return v
}

func open(t *testing.T) *client {
	t.Helper()
	c := visitor(t)
	c.call("POST", "/api/sample", object{}, 201)
	return c
}

func list(v any) []object {
	var out []object
	if v == nil {
		return nil
	}
	for _, x := range v.([]any) {
		out = append(out, x.(object))
	}
	return out
}

func find(t *testing.T, rows []object, key, value string) object {
	t.Helper()
	i := slices.IndexFunc(rows, func(r object) bool { return r[key] == value })
	if i < 0 {
		t.Fatalf("no row with %s = %q", key, value)
	}
	return rows[i]
}

func (c *client) lessonID(title string) string {
	c.t.Helper()
	for _, course := range list(c.get("/api/admin/content")["courses"]) {
		for _, topic := range list(course["topics"]) {
			for _, lesson := range list(topic["lessons"]) {
				if lesson["title"] == title {
					return lesson["id"].(string)
				}
			}
		}
	}
	c.t.Fatalf("no lesson called %q", title)
	return ""
}

// joinAs brings a second person into the workspace of c.
func (c *client) joinAs(name, function string) *client {
	c.t.Helper()
	code := c.get("/api/me")["workspace"].(object)["join_code"].(string)
	other := visitor(c.t)
	page := other.get("/api/join/" + code)
	other.call("POST", "/api/join/"+code, object{"name": name, "function_id": find(c.t, list(page["functions"]), "code", function)["id"]}, 201)
	return other
}

func TestEveryPageAnswers(t *testing.T) {
	c := open(t)
	lesson := c.lessonID("PDP and KPI setting")
	skill := list(c.get("/api/learn")["skills"])[0]["id"].(string)
	for _, path := range []string{
		"/api/health", "/api/me", "/api/learn", "/api/cards", "/api/lessons/" + lesson, "/api/admin/pulse", "/api/admin/insight", "/api/admin/content",
		"/api/admin/lessons/" + lesson, "/api/admin/checks", "/api/admin/voices", "/api/admin/people", "/api/admin/changes", "/api/admin/results",
		"/api/admin/backup.json", "/api/admin/skills/" + skill + "/functions/all",
	} {
		c.call("GET", path, nil, 200)
	}
	for name := range exports {
		body := c.call("GET", "/api/admin/export/"+name+".csv", nil, 200)
		if strings.Count(body, "\n") < 2 {
			t.Errorf("export %s is empty", name)
		}
	}
	c.call("GET", "/api/admin/export/passwords.csv", nil, 404)
	visitor(t).call("GET", "/api/learn", nil, 401)
}

func TestSampleShowsEveryKindOfProblem(t *testing.T) {
	c := open(t)
	o := c.get("/api/admin/insight")
	functions, skills := map[string]string{}, map[string]string{}
	for _, f := range list(o["functions"]) {
		functions[f["id"].(string)] = f["code"].(string)
	}
	for _, s := range list(o["skills"]) {
		skills[s["id"].(string)] = s["name"].(string)
	}
	got := map[string]string{}
	for _, cell := range list(o["cells"]) {
		got[functions[cell["function_id"].(string)]+" / "+skills[cell["skill_id"].(string)]] = cell["finding"].(object)["cause"].(string)
	}
	want := map[string]string{
		"oGV / Open a conversation with a student":       "fades",
		"iGV / Know when an exchange is approved":        "process",
		"oGTa/e / Explain the exchange route":            "context",
		"EwA / Explain the exchange route":               "check",
		"BM/OPS / Choose KPIs that measure output":       "practice",
		"BD / Know when an exchange is approved":         "lesson",
		"FGL / Find the narrowest step":                  "start",
		"FGL / Close the PDP loop with your team leader": "notask",
		"TIM / Choose KPIs that measure output":          "ready",
	}
	for cell, cause := range want {
		if got[cell] != cause {
			t.Errorf("%s: got %q, want %q", cell, got[cell], cause)
		}
	}
	top := list(o["top"])
	if len(top) < 5 {
		t.Fatalf("expected at least 5 decisions, got %v", top)
	}
	if top[0]["cause"] != "lesson" || top[0]["function_id"] != "" {
		t.Errorf("a lesson that fails everywhere comes first: %v", top[0])
	}
	if !strings.HasPrefix(top[1]["title"].(string), "oGV is forgetting") {
		t.Errorf("what oGV forgets before its peak comes second: %v", top[1])
	}
}

func TestAnswersStayOnTheServer(t *testing.T) {
	c := open(t)
	id := c.lessonID("PDP and KPI setting")
	body := c.call("GET", "/api/lessons/"+id, nil, 200)
	for _, q := range list(parse[object](t, body)["questions"]) {
		if q["answer"] != nil || q["explanation"] != nil {
			t.Fatalf("the lesson gives away an answer: %v", q)
		}
	}
	if strings.Contains(body, "A KPI measures an output that moves the target. Attending") {
		t.Fatal("the lesson gives away an explanation")
	}
}

func TestLessonNeedsEveryAnswer(t *testing.T) {
	c := open(t).joinAs("Tester", "FGL")
	lesson := func() object {
		for _, course := range list(c.get("/api/learn")["courses"]) {
			for _, topic := range list(course["topics"]) {
				for _, l := range list(topic["lessons"]) {
					if l["title"] == "PDP and KPI setting" {
						return l
					}
				}
			}
		}
		t.Fatal("lesson not found")
		return nil
	}
	path := "/api/lessons/" + lesson()["id"].(string)
	if got := parse[object](t, c.call("POST", path+"/progress", object{"seconds": 18.6, "finished": true}, 200)); got["finished"] != false {
		t.Fatal("a lesson with open questions was finished")
	}
	questions := list(c.get(path)["questions"])
	if len(questions) != 8 || questions[0]["stop_at"] != 10.6 {
		t.Fatalf("the official module should have 8 questions and start at 10.6 s: %v", questions[0])
	}
	right := 0
	for _, q := range questions {
		answers := "/api/questions/" + q["id"].(string) + "/answers"
		c.call("POST", answers, object{"choice": "Z", "sure": true}, 404)
		for _, o := range list(q["options"]) {
			res := parse[object](t, c.call("POST", answers, object{"choice": o["key"], "sure": true}, 200))
			if res["explanation"] == "" {
				t.Fatal("every answer needs an explanation")
			}
			if res["correct"] == true {
				if res["tries"] == 1.0 {
					right++
				}
				break
			}
		}
	}
	if got := parse[object](t, c.call("POST", path+"/progress", object{"seconds": 18.6, "finished": true}, 200)); got["finished"] != true {
		t.Fatalf("the lesson should be finished: %v", got)
	}
	if got := lesson(); got["done"] != 8.0 || got["first_right"] != float64(right) {
		t.Fatalf("progress is wrong: %v", got)
	}
	csv := c.call("GET", "/api/me/progress.csv", nil, 200)
	if !strings.Contains(csv, "Tester,FGL,PDP and KPI setting,finished") {
		t.Fatalf("the CSV misses the lesson: %s", csv)
	}
	if n := strings.Count(csv, "\n"); n != 2 {
		t.Fatalf("a member should only get their own rows, got %d lines", n)
	}
}

func TestAnswerReachesTheAdminScreen(t *testing.T) {
	admin := open(t)
	before := admin.get("/api/admin/pulse")
	people := admin.get("/api/admin/insight")["counts"].(object)["people"].(float64)

	phone := admin.joinAs("Phone", "iGV")
	id := admin.lessonID("From sign-up to completed")
	q := list(phone.get("/api/lessons/" + id)["questions"])[0]
	phone.call("POST", "/api/questions/"+q["id"].(string)+"/answers", object{"choice": "C", "sure": true}, 200)

	after := admin.get("/api/admin/pulse")
	if before["stamp"] == after["stamp"] {
		t.Fatal("the admin screen did not notice the answer")
	}
	first := list(after["items"])[0]
	if first["kind"] != "answer" || first["code"] != "iGV" || first["good"] != false || first["sure"] != true {
		t.Fatalf("the newest event should be the answer: %v", first)
	}
	if first["who"] != nil {
		t.Fatal("a wrong answer must not carry a name")
	}
	if got := admin.get("/api/admin/insight")["counts"].(object)["people"].(float64); got != people+1 {
		t.Fatalf("people went from %v to %v", people, got)
	}
}

func TestWorkspacesCannotSeeEachOther(t *testing.T) {
	a, b := open(t), open(t)
	lesson := a.lessonID("Find the narrowest step")
	person := list(parse[[]any](t, a.call("GET", "/api/admin/people", nil, 200)))[0]["id"].(string)
	b.call("GET", "/api/lessons/"+lesson, nil, 404)
	b.call("GET", "/api/admin/lessons/"+lesson, nil, 404)
	b.call("PATCH", "/api/admin/items/lessons/"+lesson, object{"title": "Mine now"}, 404)
	b.call("DELETE", "/api/admin/items/lessons/"+lesson, nil, 404)
	b.call("POST", "/api/admin/items/cards", object{"lesson_id": lesson, "front": "a", "back": "b"}, 404)
	b.call("POST", "/api/admin/people/"+person+"/link", object{}, 404)
	b.call("POST", "/api/lessons/"+lesson+"/voices", object{"kind": "idea", "body": "x"}, 404)
	if title := a.get("/api/admin/lessons/" + lesson)["title"]; title != "Find the narrowest step" {
		t.Fatalf("another workspace changed the lesson to %v", title)
	}
}

func TestRoles(t *testing.T) {
	admin := open(t)
	member := admin.joinAs("Member", "oGV")
	for _, path := range []string{"/api/admin/insight", "/api/admin/people", "/api/admin/export/progress.csv"} {
		member.call("GET", path, nil, 403)
	}
	if me := member.get("/api/me"); me["workspace"].(object)["join_code"] != nil || me["workspace"].(object)["feed_code"] != nil {
		t.Fatal("a member should not see the codes")
	}

	person := find(t, list(parse[[]any](t, admin.call("GET", "/api/admin/people", nil, 200))), "name", "Member")
	admin.call("PATCH", "/api/admin/items/people/"+person["id"].(string), object{"role": "lead"}, 200)
	lead := member
	for _, p := range list(parse[[]any](t, lead.call("GET", "/api/admin/people?function=", nil, 200))) {
		if p["function_id"] != person["function_id"] {
			t.Fatalf("a lead sees someone from another function: %v", p)
		}
	}
	for _, cell := range list(lead.get("/api/admin/insight")["cells"]) {
		if cell["function_id"] != person["function_id"] {
			t.Fatal("a lead sees the numbers of another function")
		}
	}
	lead.call("GET", "/api/admin/export/progress.csv", nil, 403)
	lead.call("PATCH", "/api/admin/settings", object{"name": "Mine"}, 403)
	lead.call("POST", "/api/admin/items/people", object{"name": "X", "role": "admin"}, 403)

	courses := list(admin.get("/api/admin/content")["courses"])
	own, other := find(t, courses, "title", "Talk to students"), find(t, courses, "title", "HR Tools Education")
	lead.call("PATCH", "/api/admin/items/courses/"+own["id"].(string), object{"summary": "Ours"}, 200)
	lead.call("PATCH", "/api/admin/items/courses/"+other["id"].(string), object{"summary": "Ours"}, 403)
	lead.call("PATCH", "/api/admin/items/courses/"+own["id"].(string), object{"function_id": nil}, 403)
	topic := list(other["topics"])[0]["id"]
	lead.call("POST", "/api/admin/items/lessons", object{"topic_id": topic, "title": "Sneaky"}, 403)
	lead.call("PATCH", "/api/admin/items/lessons/"+lead.lessonID("The first 30 seconds at a booth"), object{"topic_id": topic}, 403)
}

func TestEditAndUndo(t *testing.T) {
	c := open(t)
	id := c.lessonID("Find the narrowest step")
	path := "/api/admin/items/lessons/" + id
	c.call("PATCH", path, object{"title": "Changed", "seconds": 12}, 200)
	c.call("PATCH", path, object{"media_url": "javascript:alert(1)"}, 422)
	c.call("PATCH", path, object{"media_url": ""}, 422)
	c.call("PATCH", path, object{"workspace_id": "x"}, 422)
	c.call("PATCH", path, object{"title": ""}, 422)

	changes := func() []object { return list(parse[[]any](t, c.call("GET", "/api/admin/changes", nil, 200))) }
	c.call("POST", "/api/admin/changes/"+changes()[0]["id"].(string)+"/undo", object{}, 200)
	if l := c.get("/api/admin/lessons/" + id); l["title"] != "Find the narrowest step" || l["seconds"] != 30.0 {
		t.Fatalf("undo left %v, %v", l["title"], l["seconds"])
	}
	c.call("POST", "/api/admin/changes/"+changes()[0]["id"].(string)+"/undo", object{}, 404)

	question := list(c.get("/api/admin/lessons/" + id)["questions"])[0]
	at := "/api/admin/items/questions/" + question["id"].(string)
	c.call("PATCH", at, object{"answer": "F"}, 422)
	c.call("DELETE", at, nil, 200)
	if n := len(list(c.get("/api/admin/lessons/" + id)["questions"])); n != 2 {
		t.Fatalf("expected 2 questions after removing one, got %d", n)
	}
	c.call("POST", "/api/admin/changes/"+changes()[0]["id"].(string)+"/undo", object{}, 200)
	back := list(c.get("/api/admin/lessons/" + id)["questions"])
	if len(back) != 3 || back[0]["people"].(float64) == 0 {
		t.Fatal("undo should bring the question back with its answers")
	}

	c.call("PATCH", "/api/admin/settings", object{"color": "#ffd400"}, 422)
	c.call("PATCH", "/api/admin/settings", object{"name": "Our LMS", "color": "#0a5c4a"}, 200)
	if s := c.get("/api/me")["settings"].(object); s["name"] != "Our LMS" || s["ask_sure"] != true {
		t.Fatalf("settings were not kept: %v", s)
	}
	c.call("POST", "/api/admin/changes/"+changes()[0]["id"].(string)+"/undo", object{}, 200)
	if s := c.get("/api/me")["settings"].(object); s["name"] != "Nirvana Learning" {
		t.Fatalf("settings were not restored: %v", s)
	}
}

func TestBuildACourseWithoutCode(t *testing.T) {
	c := open(t)
	made := func(kind string, body object) string {
		return parse[object](t, c.call("POST", "/api/admin/items/"+kind, body, 201))["id"].(string)
	}
	skill := made("skills", object{"name": "Plan a shift"})
	course := made("courses", object{"title": "Shift planning", "status": "published"})
	topic := made("topics", object{"course_id": course, "title": "Start"})
	lesson := made("lessons", object{"topic_id": topic, "title": "Before the shift", "kind": "video"})
	c.call("PATCH", "/api/admin/items/lessons/"+lesson, object{"status": "published"}, 422)
	c.call("PATCH", "/api/admin/items/lessons/"+lesson, object{"status": "published", "media_url": "https://youtu.be/dQw4w9WgXcQ"}, 200)

	sheet := object{
		"questions": []object{{"ref": "Q1", "prompt": "Who opens?", "options": []object{{"text": "The lead"}, {"text": "Nobody"}}, "answer": "a", "explanation": "One name.", "stop_at": 4, "skill_id": skill}},
		"cards":     []object{{"front": "Who opens the shift?", "back": "The lead.", "ref": "Q1"}},
	}
	broken := object{"questions": []object{{"prompt": "", "options": []object{{"text": "x"}, {"text": "y"}}, "answer": "C"}}, "cards": []object{{"front": "a"}}}
	res := parse[object](t, c.call("POST", "/api/admin/lessons/"+lesson+"/import", broken, 422))
	if rows := list(res["rows"]); len(rows) != 3 {
		t.Fatalf("every broken row should be named, got %v", rows)
	}
	c.call("POST", "/api/admin/lessons/"+lesson+"/import", sheet, 201)
	made("tasks", object{"lesson_id": lesson, "title": "Open one shift", "skill_id": skill})

	learn := c.get("/api/learn")
	find(t, list(learn["courses"]), "title", "Shift planning")
	if s := find(t, list(learn["skills"]), "id", skill); s["cards"] != 1.0 || s["tasks"] != 1.0 {
		t.Fatalf("the card should follow the skill of its question: %v", s)
	}
	copied := parse[object](t, c.call("POST", "/api/admin/courses/"+course+"/copy", object{}, 201))["id"]
	twin := find(t, list(c.get("/api/admin/content")["courses"]), "id", copied.(string))
	inside := list(list(twin["topics"])[0]["lessons"])[0]
	if twin["status"] != "draft" || inside["questions"] != 1.0 || inside["cards"] != 1.0 || inside["tasks"] != 1.0 {
		t.Fatalf("the copy is not complete: %v", twin)
	}
}

func TestCardsSyncOnce(t *testing.T) {
	c := open(t)
	cards := list(parse[[]any](t, c.call("GET", "/api/cards", nil, 200)))
	var due []object
	for _, card := range cards {
		if card["due"] == true {
			due = append(due, card)
		}
	}
	if len(due) != 7 {
		t.Fatalf("the visitor starts with 7 due cards, got %d", len(due))
	}
	one, two := due[0]["id"], due[1]["id"]
	batch := object{"items": []object{
		{"id": "11111111-1111-4111-8111-111111111111", "card_id": one, "known": true, "at": time.Now()},
		{"id": "22222222-2222-4222-8222-222222222222", "card_id": two, "known": false, "at": time.Now()},
	}}
	if got := parse[object](t, c.call("POST", "/api/reviews", batch, 200)); got["saved"] != 2.0 {
		t.Fatalf("saved %v", got)
	}
	if got := parse[object](t, c.call("POST", "/api/reviews", batch, 200)); got["saved"] != 0.0 {
		t.Fatalf("a repeated batch was saved again: %v", got)
	}
	after := list(parse[[]any](t, c.call("GET", "/api/cards", nil, 200)))
	if a, b := find(t, after, "id", one.(string)), find(t, after, "id", two.(string)); a["box"] != 2.0 || a["due"] != false || b["box"] != 0.0 || b["due"] != true {
		t.Fatalf("wrong boxes after sync: %v and %v", a, b)
	}
}

func TestProofNeedsSomeoneElse(t *testing.T) {
	admin := open(t)
	member := admin.joinAs("Doer", "EwA")
	task := list(member.get("/api/learn")["tasks"])[0]["id"].(string)
	member.call("POST", "/api/tasks/"+task+"/check", object{"note": "Done", "link": "ftp://x"}, 422)
	member.call("POST", "/api/tasks/"+task+"/check", object{"note": "Done"}, 201)
	checks := func() []object { return list(parse[[]any](t, admin.call("GET", "/api/admin/checks", nil, 200))) }
	id := find(t, checks(), "person", "Doer")["id"].(string)
	admin.call("POST", "/api/admin/checks/"+id, object{"confirm": false}, 422)
	admin.call("POST", "/api/admin/checks/"+id, object{"confirm": false, "reply": "Add the date."}, 200)
	member.call("POST", "/api/tasks/"+task+"/check", object{"note": "Done on Friday"}, 201)
	admin.call("POST", "/api/admin/checks/"+id, object{"confirm": true}, 200)
	member.call("POST", "/api/tasks/"+task+"/check", object{"note": "Again"}, 409)

	person := find(t, list(parse[[]any](t, admin.call("GET", "/api/admin/people", nil, 200))), "name", "Doer")
	admin.call("PATCH", "/api/admin/items/people/"+person["id"].(string), object{"role": "lead"}, 200)
	other := list(parse[[]any](t, member.call("GET", "/api/admin/checks", nil, 200)))
	for _, k := range other {
		if k["function_id"] != person["function_id"] {
			t.Fatal("a lead sees field tasks of another function")
		}
	}
}

func TestDecisionKeepsItsStartingPoint(t *testing.T) {
	c := open(t)
	top := list(c.get("/api/admin/insight")["top"])[1]
	made := parse[object](t, c.call("POST", "/api/admin/decisions", object{
		"skill_id": top["skill_id"], "function_id": top["function_id"], "cause": top["cause"], "leaf": top["leaf"],
		"problem": top["title"], "action": top["action"], "owner": "oGV lead", "due_on": "2027-01-10",
	}, 201))
	notices := list(c.get("/api/learn")["notices"])
	if len(notices) != 1 || notices[0]["action"] != top["action"] {
		t.Fatalf("the function should see the decision: %v", notices)
	}
	c.call("POST", "/api/admin/decisions/"+made["id"].(string)+"/close", object{}, 200)
	c.call("POST", "/api/admin/decisions/"+made["id"].(string)+"/close", object{}, 404)
	d := find(t, list(c.get("/api/admin/insight")["decisions"]), "id", made["id"].(string))
	if d["share_before"] != made["share_before"] || d["share_after"] == nil {
		t.Fatalf("the decision lost its numbers: %v", d)
	}
}

func TestVoicesCarryNoName(t *testing.T) {
	c := open(t)
	id := c.lessonID("From sign-up to completed")
	c.call("POST", "/api/lessons/"+id+"/voices", object{"kind": "unclear", "second": 12.5, "body": "Why two steps?"}, 201)
	body := c.call("GET", "/api/admin/voices", nil, 200)
	voice := find(t, list(parse[[]any](t, body)), "body", "Why two steps?")
	if strings.Contains(body, "person") || voice["function_id"] == nil {
		t.Fatalf("a note should carry the function and nothing else: %v", voice)
	}
	lone := parse[object](t, c.call("POST", "/api/admin/items/functions", object{"code": "NEW", "name": "New"}, 201))["id"]
	c.joinAs("Alone", "NEW").call("POST", "/api/lessons/"+id+"/voices", object{"kind": "idea", "body": "From one person"}, 201)
	alone := find(t, list(parse[[]any](t, c.call("GET", "/api/admin/voices", nil, 200))), "body", "From one person")
	if alone["function_id"] == lone {
		t.Fatal("a function with one person would give the name away")
	}
	c.call("POST", "/api/admin/voices/"+voice["id"].(string), object{"reply": "The next cut explains it."}, 200)
	if replies := list(c.get("/api/lessons/" + id)["replies"]); len(replies) < 2 {
		t.Fatal("the answer should show in the lesson")
	}
}

func TestSheetsAndFiles(t *testing.T) {
	c := open(t)
	c.joinAs("=HYPERLINK(1)", "BD").call("GET", "/api/me", nil, 200)
	feed := c.get("/api/me")["workspace"].(object)["feed_code"].(string)
	body := visitor(t).call("GET", "/api/feed/"+feed+"/skills.csv", nil, 200)
	if !strings.HasPrefix(body, "department,skill,exchange_step,people") {
		t.Fatalf("wrong header: %.80s", body)
	}
	visitor(t).call("GET", "/api/feed/"+feed+"/people.csv", nil, 404)
	fresh := parse[object](t, c.call("POST", "/api/admin/codes/feed", object{}, 200))["code"]
	visitor(t).call("GET", "/api/feed/"+feed+"/skills.csv", nil, 404)
	visitor(t).call("GET", "/api/feed/"+fresh.(string)+"/progress.csv", nil, 200)
	if plain("=1+1") != "'=1+1" || plain("oGV") != "oGV" {
		t.Fatal("formulas have to become text")
	}

	res := c.raw("POST", "/api/admin/files?name=clip.vtt", "application/octet-stream", strings.NewReader("WEBVTT\n\n00:00.000 --> 00:01.000\nHi"))
	out, _ := io.ReadAll(res.Body)
	if res.StatusCode != 201 {
		t.Fatalf("upload failed: %s", out)
	}
	path := parse[object](t, string(out))["url"].(string)
	req, _ := http.NewRequest("GET", server.URL+path, nil)
	req.Header.Set("Range", "bytes=0-5")
	part, err := c.http.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	if text, _ := io.ReadAll(part.Body); part.StatusCode != 206 || string(text) != "WEBVTT" {
		t.Fatalf("a video needs range requests, got %d %q", part.StatusCode, text)
	}
	bad := c.raw("POST", "/api/admin/files?name=a.html", "text/html", strings.NewReader("<html><script>alert(1)</script></html>"))
	if bad.StatusCode != 422 {
		t.Fatalf("an HTML file was accepted: %d", bad.StatusCode)
	}
	open(t).call("GET", path, nil, 404)
}

func TestLinksWorkOnce(t *testing.T) {
	c := open(t)
	path := parse[object](t, c.call("POST", "/api/me/link", object{}, 201))["path"].(string)
	code := strings.TrimPrefix(path, "/enter/")
	phone := visitor(t)
	phone.call("POST", "/api/enter", object{"code": code}, 200)
	if phone.get("/api/me")["person"].(object)["id"] != c.get("/api/me")["person"].(object)["id"] {
		t.Fatal("the link should open the same person")
	}
	visitor(t).call("POST", "/api/enter", object{"code": code}, 410)
	c.call("POST", "/api/leave", object{}, 200)
	c.call("GET", "/api/me", nil, 401)
}

func TestKeepTheWorkspace(t *testing.T) {
	c := open(t)
	c.call("POST", "/api/admin/keep", object{"code": "wrong", "name": "Owner"}, 403)
	c.call("POST", "/api/admin/keep", object{"code": "right-code", "name": "Owner"}, 200)
	me := c.get("/api/me")
	if me["workspace"].(object)["kind"] != "live" || me["workspace"].(object)["expires_at"] != nil || me["person"].(object)["name"] != "Owner" {
		t.Fatalf("the workspace did not become real: %v", me)
	}
	if people := list(parse[[]any](t, c.call("GET", "/api/admin/people", nil, 200))); len(people) != 1 {
		t.Fatalf("the sample people should be gone, got %d", len(people))
	}
	if courses := list(c.get("/api/admin/content")["courses"]); len(courses) != 4 {
		t.Fatalf("the content should stay, got %d courses", len(courses))
	}
}

func TestOtherSitesCannotPost(t *testing.T) {
	c := open(t)
	req, _ := http.NewRequest("POST", server.URL+"/api/leave", strings.NewReader("{}"))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	res, err := c.http.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	if res.StatusCode != 403 {
		t.Fatalf("a request from another site got %d", res.StatusCode)
	}
}

func TestSamplesHaveALimit(t *testing.T) {
	c := visitor(t)
	for range samplesHour {
		c.call("POST", "/api/sample", object{}, 201)
	}
	c.call("POST", "/api/sample", object{}, 429)
}

func TestAFullTeamSaysSo(t *testing.T) {
	admin := open(t)
	code := admin.get("/api/me")["workspace"].(object)["join_code"].(string)
	phone := visitor(t)
	function := list(phone.get("/api/join/" + code)["functions"])[0]["id"].(string)
	if _, err := db.Exec(t.Context(), `
		insert into lms.people (workspace_id, name, function_id)
		select workspace_id, 'Extra', id from lms.functions cross join generate_series(1, $2::int) where id = $1`, function, teamSample); err != nil {
		t.Fatal(err)
	}
	phone.call("POST", "/api/join/"+code, object{"name": "Late", "function_id": function}, 409)
	phone.call("POST", "/api/join/WRONGXX", object{"name": "Late", "function_id": function}, 404)
}
