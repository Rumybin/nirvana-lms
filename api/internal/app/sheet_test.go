package app

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

// fakeScript stands in for the script inside a Google Sheet. Google answers a post with a redirect
// to the reply, so this one does the same.
type fakeScript struct {
	sync.Mutex
	link  string
	calls []scriptCall
	reply func(scriptCall) string // nil answers like our own script
}

var (
	scriptHost *httptest.Server
	fakes      sync.Map
)

func serveScripts(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/echo" {
		io.WriteString(w, r.URL.Query().Get("reply"))
		return
	}
	found, ok := fakes.Load(r.URL.Path)
	if !ok {
		http.NotFound(w, r)
		return
	}
	f := found.(*fakeScript)
	var call scriptCall
	json.NewDecoder(r.Body).Decode(&call)
	f.Lock()
	f.calls = append(f.calls, call)
	f.Unlock()
	reply := `{"ok":true,"sheet":"https://docs.google.com/spreadsheets/d/` + r.URL.Path[10:20] + `/edit","title":"Our numbers"}`
	if f.reply != nil {
		reply = f.reply(call)
	}
	if strings.HasPrefix(reply, "https://") {
		http.Redirect(w, r, reply, http.StatusFound)
		return
	}
	http.Redirect(w, r, "/echo?reply="+url.QueryEscape(reply), http.StatusFound)
}

func newScript() *fakeScript {
	path := "/macros/s/" + randomCode() + "/exec"
	f := &fakeScript{link: scriptHost.URL + path}
	fakes.Store(path, f)
	return f
}

func (f *fakeScript) heard() []scriptCall {
	f.Lock()
	defer f.Unlock()
	return slices.Clone(f.calls)
}

func (f *fakeScript) last(t *testing.T) scriptCall {
	t.Helper()
	calls := f.heard()
	if len(calls) == 0 {
		t.Fatal("the script heard nothing")
	}
	return calls[len(calls)-1]
}

func linked(t *testing.T) (*client, *fakeScript) {
	t.Helper()
	admin, script := open(t), newScript()
	admin.call("POST", "/api/admin/sheet", object{"url": script.link + "?utm=1"}, 200)
	return admin, script
}

// says is what the script does when someone ticks or types in the sheet.
func says(t *testing.T, key string, body object, want int) object {
	t.Helper()
	b, _ := json.Marshal(body)
	req, _ := http.NewRequest("POST", server.URL+"/api/sheet", bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+key)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	out, _ := io.ReadAll(res.Body)
	if res.StatusCode != want {
		t.Fatalf("%v: got %d, want %d: %s", body["do"], res.StatusCode, want, out)
	}
	return parse[object](t, string(out))
}

func rows(part any) [][]any {
	if named, ok := part.(object); ok {
		part = named["rows"]
	}
	var out [][]any
	for _, row := range part.([]any) {
		out = append(out, row.([]any))
	}
	return out
}

func rowWith(t *testing.T, part any, value string) []any {
	t.Helper()
	all := rows(part)
	i := slices.IndexFunc(all, func(row []any) bool { return slices.Contains(row, any(value)) })
	if i < 0 {
		t.Fatalf("no row with %q in %v", value, all)
	}
	return all[i]
}

func TestSheetGetsEverythingThenOnlyWhatChanged(t *testing.T) {
	admin, script := linked(t)
	first := script.last(t)
	if first.Do != "connect" || first.Key == "" || first.Site != server.URL || first.Version != 1 {
		t.Fatalf("the first call should introduce the site: %+v", first)
	}
	names := slices.Sorted(maps.Keys(first.Parts))
	if want := []string{"_decisions", "_info", "_lists", "_live", "_people", "_skills", "inbox", "results"}; !slices.Equal(names, want) {
		t.Fatalf("got the parts %v", names)
	}
	for name, part := range first.Parts {
		all := rows(part)
		for _, row := range all {
			if len(row) != len(all[0]) || slices.Contains(row, nil) {
				t.Fatalf("%s is not a clean table: %v", name, row)
			}
		}
	}
	if state := admin.get("/api/admin/sheet"); state["linked"] != true || state["title"] != "Our numbers" || state["sheet_url"] == "" {
		t.Fatalf("the admin page should show the sheet: %v", state)
	}

	// Nothing changed, so there is nothing to send.
	admin.call("POST", "/api/sheet/push", object{}, 200)
	if n := len(script.heard()); n != 1 {
		t.Fatalf("the script was called %d times without news", n)
	}

	phone := admin.joinAs("Phone", "iGV")
	q := list(phone.get("/api/lessons/" + admin.lessonID("From sign-up to completed"))["questions"])[0]
	res := phone.raw("POST", "/api/questions/"+q["id"].(string)+"/answers", "application/json", strings.NewReader(`{"choice": "C", "sure": true}`))
	res.Body.Close()
	if res.Header.Get("X-Sheet") != "1" {
		t.Fatal("the browser of a member should know that a sheet follows")
	}
	phone.call("POST", "/api/sheet/push", object{}, 200)
	news := script.last(t)
	if news.Do != "write" || news.Key != first.Key || news.Version <= first.Version {
		t.Fatalf("the news should come as a newer version: %+v", news)
	}
	if rowWith(t, news.Parts["_live"], "iGV")[2] == "" || rowWith(t, news.Parts["_people"], "Phone")[1] != "iGV" {
		t.Fatal("the new person should be in the sheet")
	}
	for _, name := range []string{"_lists", "_decisions", "results"} {
		if news.Parts[name] != nil {
			t.Fatalf("%s did not change and should stay home", name)
		}
	}
	if body, _ := json.Marshal(news.Parts["_live"]); strings.Contains(string(body), "Phone needs") || strings.Contains(string(body), "Phone was sure") {
		t.Fatal("a wrong answer must not carry a name")
	}
}

func TestSheetSendsManyChangesAsOne(t *testing.T) {
	admin, script := linked(t)
	hold := make(chan bool)
	var once sync.Once
	script.reply = func(call scriptCall) string {
		once.Do(func() { <-hold })
		return `{"ok":true}`
	}
	join := func(name string) *client {
		c := admin.joinAs(name, "oGV")
		return c
	}
	first := join("One")
	done := make(chan bool)
	go func() {
		first.call("POST", "/api/sheet/push", object{}, 200)
		done <- true
	}()
	for len(script.heard()) < 2 {
		time.Sleep(5 * time.Millisecond)
	}
	for _, name := range []string{"Two", "Three", "Four"} {
		join(name).call("POST", "/api/sheet/push", object{}, 200) // comes back at once, although Google is still busy
	}
	close(hold)
	<-done
	calls := script.heard()
	if len(calls) != 3 {
		t.Fatalf("got %d calls, want connect, one, and the other three together", len(calls))
	}
	rowWith(t, calls[1].Parts["_people"], "One")
	for _, name := range []string{"Two", "Three", "Four"} {
		rowWith(t, calls[2].Parts["_people"], name)
	}
}

func TestSheetSaysWhatTheAdminDid(t *testing.T) {
	admin, script := linked(t)
	key := script.last(t).Key
	member := admin.joinAs("Doer", "EwA")
	task := list(member.get("/api/learn")["tasks"])[0]["id"].(string)
	send := func(note string) string {
		member.call("POST", "/api/tasks/"+task+"/check", object{"note": note, "link": "https://example.com/proof"}, 201)
		reply := says(t, key, object{"do": "refresh"}, 200)
		row := rowWith(t, reply["parts"].(object)["inbox"], "Doer, EwA")
		if row[1] != "Proof" || row[4] != note+"\nhttps://example.com/proof" {
			t.Fatalf("the inbox should show the proof: %v", row)
		}
		return row[0].(string)
	}

	id := send("Done")
	reply := says(t, key, object{"do": "proof", "id": id}, 200)
	if reply["ok"] != false || !strings.Contains(reply["message"].(string), "what is still missing") {
		t.Fatalf("sending proof back needs a reason: %v", reply["message"])
	}
	if says(t, key, object{"do": "proof", "id": id, "reply": "Add the date."}, 200)["message"] != "Sent back with your reply" {
		t.Fatal("the proof should go back")
	}
	id = send("Done on Friday")
	reply = says(t, key, object{"do": "proof", "id": id, "confirm": true}, 200)
	if reply["ok"] != true || reply["message"] != "Confirmed" {
		t.Fatalf("the proof should be confirmed: %v", reply["message"])
	}
	for _, row := range rows(reply["parts"].(object)["inbox"]) {
		if row[0] == id {
			t.Fatal("a confirmed proof should leave the inbox in the same answer")
		}
	}
	if says(t, key, object{"do": "proof", "id": id, "confirm": true}, 200)["ok"] != false {
		t.Fatal("the same proof cannot be confirmed twice")
	}

	member.call("POST", "/api/lessons/"+admin.lessonID("From sign-up to completed")+"/voices", object{"kind": "unclear", "second": 72, "body": "=1+1"}, 201)
	inbox := says(t, key, object{"do": "refresh"}, 200)["parts"].(object)["inbox"]
	note := rowWith(t, inbox, "=1+1")
	if note[1] != "Note" || !strings.HasSuffix(note[3].(string), "at 1:12") {
		t.Fatalf("the inbox should show the note: %v", note)
	}
	if says(t, key, object{"do": "note", "id": note[0], "reply": "Two steps."}, 200)["message"] != "Answered" {
		t.Fatal("the note should be answered")
	}

	parts := says(t, key, object{"do": "refresh"}, 200)["parts"].(object)
	month, cell := parts["results"].(object)["month"], rows(parts["results"])[1]
	reply = says(t, key, object{"do": "results", "month": month, "rows": []object{{"function_id": cell[4], "stage_id": cell[5], "plan": 77, "actual": 33}}}, 200)
	saved := rows(reply["parts"].(object)["results"])
	if saved[1][2] != 77.0 || saved[1][3] != 33.0 || !slices.Equal(saved[2], rows(parts["results"])[2]) {
		t.Fatalf("one number should change and the others stay: %v", saved[:3])
	}
	if result := find(t, list(admin.get("/api/admin/results")["rows"]), "stage_id", cell[5].(string)); result["plan"] == nil {
		t.Fatal("the site should have the numbers")
	}

	info := func(parts any, name string) any { return rowWith(t, parts.(object)["_info"], name)[1] }
	decision := info(parts, "decision")
	reply = says(t, key, object{"do": "decide", "decision": decision, "owner": "Rara", "until": "2027-01-10"}, 200)
	if reply["ok"] != true || info(reply["parts"], "decision") == decision {
		t.Fatalf("the next decision should come up: %v", reply["message"])
	}
	made := rowWith(t, reply["parts"].(object)["_decisions"], "Rara")
	if made[9] != "Open" || made[5] != 46397.0 {
		t.Fatalf("the decision should be in the list with its date: %v", made)
	}
	if says(t, key, object{"do": "decide", "decision": decision, "owner": "Rara", "until": "2027-01-10"}, 200)["ok"] != false {
		t.Fatal("a decision that already has an owner cannot be assigned again")
	}
	if n := len(script.heard()); n != 1 {
		t.Fatalf("the answer already brings the numbers, so the script should not be called: %d", n)
	}
	admin.call("POST", "/api/sheet/push", object{}, 200)
	if n := len(script.heard()); n != 1 {
		t.Fatalf("the sheet has everything, so there is nothing to push: %d", n)
	}
	if says(t, key, object{"do": "dance"}, 200)["ok"] != false {
		t.Fatal("an unknown wish should be refused")
	}
}

func TestSheetKeyOpensNothingElse(t *testing.T) {
	admin, script := linked(t)
	key := script.last(t).Key
	says(t, "", object{"do": "refresh"}, 401)
	says(t, key+"x", object{"do": "refresh"}, 401)
	for _, code := range []string{"join_code", "feed_code"} {
		says(t, admin.get("/api/me")["workspace"].(object)[code].(string), object{"do": "refresh"}, 401)
	}
	if body := admin.call("GET", "/api/admin/sheet", nil, 200); strings.Contains(body, key) {
		t.Fatal("the page does not need the key")
	}
	if body := admin.call("GET", "/api/admin/backup.json", nil, 200); strings.Contains(body, key) {
		t.Fatal("the key should not be in a backup")
	}

	other, otherScript := linked(t)
	proof := rows(says(t, otherScript.last(t).Key, object{"do": "refresh"}, 200)["parts"].(object)["inbox"])[1]
	if says(t, key, object{"do": "proof", "id": proof[0], "confirm": true}, 200)["ok"] != false {
		t.Fatal("a sheet reached into another workspace")
	}

	member := admin.joinAs("Member", "oGV")
	for _, method := range []string{"GET", "POST", "DELETE"} {
		member.call(method, "/api/admin/sheet", object{"url": script.link}, 403)
	}
	visitor(t).call("POST", "/api/sheet/push", object{}, 401)

	// The person behind the sheet lost the admin role.
	if _, err := db.Exec(context.Background(), `update lms.people p set role = 'member' from lms.sheets s where s.key = $1 and p.id = s.person_id`, key); err != nil {
		t.Fatal(err)
	}
	says(t, key, object{"do": "refresh"}, 403)

	other.call("DELETE", "/api/admin/sheet", nil, 200)
	if otherScript.last(t).Do != "forget" || other.get("/api/admin/sheet")["linked"] != false {
		t.Fatal("both sides should let go")
	}
	says(t, otherScript.last(t).Key, object{"do": "refresh"}, 401)
}

func TestSheetLinkIsChecked(t *testing.T) {
	admin, script := open(t), newScript()
	for link, hint := range map[string]string{
		"": "web app link",
		"https://docs.google.com/spreadsheets/d/abc/edit":                    "address of the sheet",
		"https://script.google.com/u/0/home/projects/abc/edit":               "address of the script",
		strings.Replace(script.link, "/exec", "/dev", 1):                     "test link",
		"http://169.254.169.254/macros/s/aaaaaaaaaaaaaaaaaaaaaaaa/exec":      "web app link",
		scriptHost.URL + "@evil.test/macros/s/aaaaaaaaaaaaaaaaaaaaaaaa/exec": "web app link",
		script.link + "/../../../echo":                                       "web app link",
	} {
		if body := admin.call("POST", "/api/admin/sheet", object{"url": link}, 422); !strings.Contains(body, hint) {
			t.Fatalf("%q should say %q: %s", link, hint, body)
		}
	}
	for reply, hint := range map[string]string{
		"https://accounts.google.com/ServiceLogin":                        "Anyone",
		"https://example.com/":                                            "did not answer",
		"<html>Script function not found":                                 "Copy the whole script",
		`{"ok":false,"error":"This sheet belongs to another workspace."}`: "another workspace",
	} {
		script.reply = func(scriptCall) string { return reply }
		res := admin.raw("POST", "/api/admin/sheet", "application/json", strings.NewReader(`{"url":"`+script.link+`"}`))
		body, _ := io.ReadAll(res.Body)
		res.Body.Close()
		if res.StatusCode < 400 || !strings.Contains(string(body), hint) {
			t.Fatalf("%q should say %q: %d %s", reply, hint, res.StatusCode, body)
		}
	}
	if admin.get("/api/admin/sheet")["linked"] != false {
		t.Fatal("a failed try is not a link")
	}
	// The script may have kept the key although its answer got lost, so the next try brings the same one.
	script.reply = nil
	admin.call("POST", "/api/admin/sheet", object{"url": script.link}, 200)
	calls := script.heard()
	if calls[0].Key != calls[len(calls)-1].Key {
		t.Fatal("a second try should use the same key")
	}
}

func TestSheetTroubleIsShownAndHeals(t *testing.T) {
	admin, script := linked(t)
	script.reply = func(scriptCall) string { return `{"ok":false,"error":"The sheet is busy."}` }
	admin.joinAs("Late", "ER").call("POST", "/api/sheet/push", object{}, 409)
	if admin.get("/api/admin/sheet")["error"] != "The sheet is busy." {
		t.Fatal("the admin should see what went wrong")
	}
	script.reply = func(scriptCall) string {
		return `{"ok":true,"sheet":"https://docs.google.com/spreadsheets/d/renamed/edit","title":"A new name"}`
	}
	admin.call("POST", "/api/admin/sheet/resend", object{}, 200)
	healed, now := script.last(t), admin.get("/api/admin/sheet")
	if len(healed.Parts) != 8 || now["error"] != "" {
		t.Fatalf("everything should be sent again: %d parts", len(healed.Parts))
	}
	if now["title"] != "A new name" {
		t.Fatalf("the site should learn the new name of the sheet: %v", now["title"])
	}
	open(t).call("POST", "/api/admin/sheet/resend", object{}, 404)
}

func TestSheetMovesToANewScript(t *testing.T) {
	admin, script := linked(t)
	// A new deployment of the same sheet must not make the sheet forget itself.
	again := newScript()
	again.reply = func(scriptCall) string {
		return `{"ok":true,"sheet":"` + admin.get("/api/admin/sheet")["sheet_url"].(string) + `","title":"Our numbers"}`
	}
	admin.call("POST", "/api/admin/sheet", object{"url": again.link}, 200)
	if script.last(t).Do == "forget" || again.last(t).Key != script.last(t).Key {
		t.Fatal("the same sheet should keep its key")
	}
	other := newScript()
	admin.call("POST", "/api/admin/sheet", object{"url": other.link}, 200)
	if again.last(t).Do != "forget" {
		t.Fatal("the old sheet should hear that it was left")
	}
}

func TestSheetKeepsTheSample(t *testing.T) {
	admin := open(t)
	until := func() time.Time {
		at, err := time.Parse(time.RFC3339Nano, admin.get("/api/me")["workspace"].(object)["expires_at"].(string))
		if err != nil {
			t.Fatal(err)
		}
		return at
	}
	before := until()
	script := newScript()
	res := admin.raw("POST", "/api/admin/sheet", "application/json", strings.NewReader(`{"url":"`+script.link+`"}`))
	res.Body.Close()
	if ahead := time.Until(until()); ahead < (sheetDays-1)*24*time.Hour || !until().After(before) {
		t.Fatalf("a sample with a sheet should stay %d days, not %v", sheetDays, ahead)
	}
	if cookies := res.Cookies(); len(cookies) != 1 || time.Until(cookies[0].Expires) < (sheetDays-1)*24*time.Hour && cookies[0].MaxAge < (sheetDays-1)*86400 {
		t.Fatalf("the browser should stay signed in as long: %v", cookies)
	}
}
