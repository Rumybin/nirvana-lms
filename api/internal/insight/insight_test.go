package insight

import (
	"strings"
	"testing"
	"time"
)

func around() Around {
	return Around{
		Function: "oGV", Skill: "Open a conversation", Stage: "Sign up",
		Cards: 6, Task: "Talk to three students", PeakDays: -1,
	}
}

func TestDiagnoseFindsTheLeafWherePeopleStop(t *testing.T) {
	tests := []struct {
		name  string
		cell  Cell
		edit  func(*Around)
		cause Cause
		leaf  string
	}{
		{"nobody needs it", Cell{}, nil, Empty, "understand"},
		{"not opened", Cell{People: 6, Started: 1}, nil, Start, "understand"},
		{"lesson fails for everyone", Cell{People: 6, Started: 6, Understand: 2}, func(a *Around) { a.Others, a.OtherPeople = 0.3, 20 }, Lesson, "understand"},
		{"lesson fails only here", Cell{People: 6, Started: 6, Understand: 2}, func(a *Around) { a.Others, a.OtherPeople = 0.8, 20 }, Context, "understand"},
		{"understood then forgotten", Cell{People: 6, Started: 6, Understand: 5, Testable: 5, Remember: 1}, nil, Fades, "remember"},
		{"too early to test memory", Cell{People: 6, Started: 6, Understand: 5, Testable: 1}, nil, Practice, "apply"},
		{"no task to prove it", Cell{People: 6, Started: 6, Understand: 6, Testable: 6, Remember: 5}, func(a *Around) { a.Task = "" }, NoTask, "apply"},
		{"known but not used", Cell{People: 6, Started: 6, Understand: 6, Testable: 6, Remember: 5, Apply: 1, Proven: 1}, nil, Practice, "apply"},
		{"waiting for the lead", Cell{People: 6, Started: 6, Understand: 6, Testable: 6, Remember: 5, Apply: 4, Waiting: 4, OldestWait: 6}, nil, Check, "proven"},
		{"ready", Cell{People: 6, Started: 6, Understand: 6, Testable: 6, Remember: 5, Apply: 5, Proven: 5}, nil, Ready, "proven"},
		{"ready but the result lags", Cell{People: 6, Started: 6, Understand: 6, Testable: 6, Remember: 5, Apply: 5, Proven: 5}, func(a *Around) { a.Plan, a.Actual = 20, 8 }, Process, "proven"},
		{"ready and the result follows", Cell{People: 6, Started: 6, Understand: 6, Testable: 6, Remember: 5, Apply: 5, Proven: 5}, func(a *Around) { a.Plan, a.Actual = 20, 18 }, Ready, "proven"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			a := around()
			if tt.edit != nil {
				tt.edit(&a)
			}
			got := Diagnose(tt.cell, a)
			if got.Cause != tt.cause || got.Leaf != tt.leaf {
				t.Fatalf("got %s at %s, want %s at %s", got.Cause, got.Leaf, tt.cause, tt.leaf)
			}
			quiet := tt.cause == Empty || tt.cause == Ready || tt.cause == Track
			if quiet != (got.Score == 0) {
				t.Fatalf("score %v for %s", got.Score, got.Cause)
			}
			if !quiet && (got.Title == "" || got.Why == "" || got.Action == "") {
				t.Fatalf("a finding needs a title, a reason and an action: %+v", got)
			}
		})
	}
}

func TestPeakMakesAGapMoreUrgent(t *testing.T) {
	cell := Cell{People: 6, Started: 6, Understand: 5, Testable: 5, Remember: 1}
	calm := Diagnose(cell, around())
	soon := around()
	soon.Peak, soon.PeakDays = "Physical marketing", 10
	urgent := Diagnose(cell, soon)
	if urgent.Score <= calm.Score {
		t.Fatalf("a peak in 10 days should raise the score: %v and %v", calm.Score, urgent.Score)
	}
	if !strings.Contains(urgent.Why, "Physical marketing starts in 10 days.") || !strings.Contains(urgent.Action, "before Physical marketing") {
		t.Fatalf("the peak is missing from the text: %q %q", urgent.Why, urgent.Action)
	}
	soon.PeakDays = 0
	if today := Diagnose(cell, soon); !strings.HasSuffix(today.Why, "Physical marketing starts today.") {
		t.Fatalf("wrong text for a peak that starts today: %q", today.Why)
	}
}

func TestAWeakLessonIsOneDecision(t *testing.T) {
	one := Cell{FunctionID: "a", SkillID: "s", People: 6, Started: 6, Understand: 1, SureWrong: 3}
	two := Cell{FunctionID: "b", SkillID: "s", People: 6, Started: 5, Understand: 2, SureWrong: 1}
	got := Together([]Cell{one, two}, around())
	if got.Cause != Lesson || got.FunctionID != "" || got.SkillID != "s" {
		t.Fatalf("got %+v", got)
	}
	if !strings.HasPrefix(got.Why, "8 of 11 people in 2 functions did not get it at the first try. 4 people were sure and wrong.") {
		t.Fatalf("the numbers of both functions belong in the reason: %q", got.Why)
	}
	ranked := Rank([]Finding{{Title: "done"}, Diagnose(two, around()), got}, 5)
	if len(ranked) != 2 || ranked[0].Why != got.Why {
		t.Fatalf("the wider problem comes first and finished skills stay out: %+v", ranked)
	}
}

func TestRankNamesAProblemOnceForEachFunction(t *testing.T) {
	ranked := Rank([]Finding{
		{Title: "a", Cause: "unused", FunctionID: "ops", Score: 3},
		{Title: "b", Cause: "unused", FunctionID: "ops", Score: 2},
		{Title: "c", Cause: "unused", FunctionID: "ewa", Score: 1},
	}, 5)
	if len(ranked) != 2 || ranked[0].Title != "a" || ranked[1].Title != "c" {
		t.Fatalf("got %+v", ranked)
	}
}

func TestJudgeQuestion(t *testing.T) {
	tests := []struct {
		name    string
		item    Item
		verdict string
	}{
		{"few answers", Item{People: 3, Right: 3}, "new"},
		{"sure and wrong", Item{People: 20, Right: 12, SureWrong: 5, Choices: map[string]int{"C": 12, "B": 7, "A": 1}}, "misleads"},
		{"hard", Item{People: 20, Right: 7, SureWrong: 1}, "hard"},
		{"too easy", Item{People: 20, Right: 20}, "easy"},
		{"good", Item{People: 20, Right: 14, SureWrong: 1}, "good"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Judge(tt.item, "C")
			if got.Verdict != tt.verdict {
				t.Fatalf("got %s, want %s", got.Verdict, tt.verdict)
			}
			if tt.verdict == "misleads" && !strings.Contains(got.Note, "mostly with B") {
				t.Fatalf("the note should name the option people fall for: %q", got.Note)
			}
		})
	}
}

func TestCrammingDoesNotCountAsRemembering(t *testing.T) {
	day := time.Date(2027, 1, 4, 0, 0, 0, 0, time.UTC)
	card := Recall{Due: day}
	for range 10 {
		card = Next(card, true, day)
	}
	if card.Box != 1 {
		t.Fatalf("ten flips in one evening reached box %d", card.Box)
	}
	card = Next(card, true, day.AddDate(0, 0, 3))
	if card.Box != Remembered {
		t.Fatalf("known again after 3 days should be box %d, got %d", Remembered, card.Box)
	}
	card = Next(card, false, day.AddDate(0, 0, 10))
	if card.Box != 0 || !card.Due.Equal(day.AddDate(0, 0, 10)) {
		t.Fatalf("a forgotten card starts again today, got %+v", card)
	}
}
