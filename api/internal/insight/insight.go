// Package insight reads the four leaves of a skill and says what is holding a function back.
//
// The leaves are understand, remember, apply and proven. The leaf where people stop points at
// the cause, and the cause decides the action. A weak result does not always mean more training.
package insight

import (
	"cmp"
	"fmt"
	"math"
	"slices"
)

type Cause string

const (
	Empty    Cause = "empty"    // nobody needs this skill here
	Start    Cause = "start"    // most people have not opened it
	Lesson   Cause = "lesson"   // the lesson does not land anywhere
	Context  Cause = "context"  // the lesson works, but not for this function
	Fades    Cause = "fades"    // understood once, forgotten later
	NoTask   Cause = "notask"   // nothing to prove it with
	Practice Cause = "practice" // known, never used
	Check    Cause = "check"    // proof is waiting for a team lead
	Process  Cause = "process"  // people are ready and the result still lags
	Track    Cause = "track"    // moving, nothing to decide
	Ready    Cause = "ready"
)

const (
	enough     = 0.6 // share of people that lets a leaf count as reached
	half       = 0.5
	behindPlan = 0.7
)

// Cell is one function looking at one skill. Counts are people.
type Cell struct {
	FunctionID string `json:"function_id"`
	SkillID    string `json:"skill_id"`
	People     int    `json:"people"`
	Started    int    `json:"started"`
	Understand int    `json:"understand"`
	Remember   int    `json:"remember"`
	Apply      int    `json:"apply"`
	Proven     int    `json:"proven"`
	Testable   int    `json:"testable"` // understood long enough ago to be asked again
	Waiting    int    `json:"waiting"`  // proofs nobody has checked yet
	OldestWait int    `json:"oldest_wait"`
	SureWrong  int    `json:"sure_wrong"` // people who were sure and wrong at least once
}

// Around is what the rest of the system knows about that cell.
type Around struct {
	Function, Skill, Stage string
	Cards                  int
	Task                   string
	Hardest                string
	Others                 float64 // share that understands it in the other functions
	OtherPeople            int
	Peak                   string
	PeakDays               int // days until the peak starts, negative when there is none
	Plan, Actual           int
}

type Finding struct {
	FunctionID string  `json:"function_id"`
	SkillID    string  `json:"skill_id"`
	Cause      Cause   `json:"cause"`
	Leaf       string  `json:"leaf"`
	Title      string  `json:"title"`
	Why        string  `json:"why"`
	Action     string  `json:"action"`
	Score      float64 `json:"score"`
}

func share(part, whole int) float64 {
	if whole == 0 {
		return 0
	}
	return float64(part) / float64(whole)
}

func percent(v float64) string { return fmt.Sprintf("%d%%", int(math.Round(v*100))) }

func people(n int) string {
	if n == 1 {
		return "1 person"
	}
	return fmt.Sprintf("%d people", n)
}

func days(n int) string {
	switch n {
	case 0:
		return "today"
	case 1:
		return "1 day"
	}
	return fmt.Sprintf("%d days", n)
}

// Diagnose finds the first thing that holds the function back.
func Diagnose(c Cell, a Around) Finding {
	f := Finding{FunctionID: c.FunctionID, SkillID: c.SkillID}
	lost := 0

	switch {
	case c.People == 0:
		f.Cause, f.Leaf = Empty, "understand"

	case share(c.Proven, c.People) >= half && a.Plan > 0 && share(a.Actual, a.Plan) < behindPlan:
		f.Cause, f.Leaf, lost = Process, "proven", (c.People+1)/2
		f.Title = fmt.Sprintf("Training is not what holds back %s in %s", a.Stage, a.Function)
		f.Why = fmt.Sprintf("%d of %d people in %s are proven in “%s”, but %s is at %s of plan.",
			c.Proven, c.People, a.Function, a.Skill, a.Stage, percent(share(a.Actual, a.Plan)))
		f.Action = fmt.Sprintf("Look at the process with the %s VP. Another class will not move this number.", a.Function)

	case share(c.Started, c.People) < half:
		f.Cause, f.Leaf, lost = Start, "understand", c.People-c.Started
		f.Title = fmt.Sprintf("Most of %s has not opened “%s”", a.Function, a.Skill)
		f.Why = fmt.Sprintf("%d of %d people started it.", c.Started, c.People)
		f.Action = "Send the lesson with one date to finish it."

	case share(c.Understand, c.Started) < enough && a.OtherPeople > 0 && a.Others >= enough:
		f.Cause, f.Leaf, lost = Context, "understand", c.Started-c.Understand
		f.Title = fmt.Sprintf("%s needs its own example for “%s”", a.Function, a.Skill)
		f.Why = fmt.Sprintf("The same lesson works elsewhere: %s understand it, against %s in %s.",
			percent(a.Others), percent(share(c.Understand, c.Started)), a.Function)
		f.Action = fmt.Sprintf("Run a 20 minute session with the %s lead, using a case from %s.", a.Function, a.Function)

	case share(c.Understand, c.Started) < enough:
		f.Cause, f.Leaf, lost = Lesson, "understand", c.Started-c.Understand
		f.Title = fmt.Sprintf("The lesson for “%s” does not land", a.Skill)
		f.Why = fmt.Sprintf("%d of %d people in %s did not get it at the first try.",
			c.Started-c.Understand, c.Started, a.Function)
		if c.SureWrong > 0 {
			f.Why += fmt.Sprintf(" %s were sure and wrong.", people(c.SureWrong))
		}
		f.Action = "Fix the lesson, not the people."
		if a.Hardest != "" {
			f.Action = fmt.Sprintf("Fix the lesson first. Start with “%s”", a.Hardest)
		}

	case a.Cards > 0 && c.Testable >= 2 && share(c.Remember, c.Testable) < enough:
		f.Cause, f.Leaf, lost = Fades, "remember", c.Testable-c.Remember
		f.Title = fmt.Sprintf("%s is forgetting “%s”", a.Function, a.Skill)
		f.Why = fmt.Sprintf("%d people understood it. Days later, %d of them still knew the cards.", c.Testable, c.Remember)
		f.Action = fmt.Sprintf("Bring its %d cards back this week.", a.Cards)
		if a.PeakDays >= 0 {
			f.Action = fmt.Sprintf("Bring its %d cards back before %s.", a.Cards, a.Peak)
		}

	case a.Task == "":
		f.Cause, f.Leaf, lost = NoTask, "apply", c.Understand
		f.Title = fmt.Sprintf("Nobody can prove “%s” yet", a.Skill)
		f.Why = "It has no field task, so knowing it never turns into doing it."
		f.Action = "Add one small task with a proof a team lead can check."

	case c.Waiting > 0 && share(c.Proven, c.Apply) < enough:
		f.Cause, f.Leaf, lost = Check, "proven", c.Waiting
		f.Title = fmt.Sprintf("%d field tasks wait for the %s lead", c.Waiting, a.Function)
		if c.Waiting == 1 {
			f.Title = fmt.Sprintf("1 field task waits for the %s lead", a.Function)
		}
		f.Why = fmt.Sprintf("The members did their part in “%s”. The oldest one has waited %s.", a.Skill, days(c.OldestWait))
		f.Action = fmt.Sprintf("Ask the %s lead to check them.", a.Function)

	case share(c.Apply, c.Understand) < half:
		f.Cause, f.Leaf, lost = Practice, "apply", c.Understand-c.Apply
		f.Title = fmt.Sprintf("%s knows “%s” but has not used it", a.Function, a.Skill)
		f.Why = fmt.Sprintf("%s understand it. %d did the field task.", people(c.Understand), c.Apply)
		f.Action = fmt.Sprintf("Give them a slot this week for “%s”.", a.Task)

	case share(c.Proven, c.People) >= enough:
		f.Cause, f.Leaf = Ready, "proven"

	default:
		f.Cause, f.Leaf = Track, "proven"
	}

	if lost > 0 && a.PeakDays >= 0 && f.Cause != Process {
		f.Why += fmt.Sprintf(" %s starts in %s.", a.Peak, days(a.PeakDays))
		if a.PeakDays == 0 {
			f.Why = f.Why[:len(f.Why)-len(" starts in today.")] + " starts today."
		}
	}
	f.Score = float64(lost) * urgency(a.PeakDays) * weight(f.Cause)
	if f.Cause == Lesson || f.Cause == Context {
		f.Score *= 1 + share(c.SureWrong, c.People)
	}
	return f
}

func urgency(peakDays int) float64 {
	switch {
	case peakDays < 0:
		return 1
	case peakDays <= 14:
		return 2
	case peakDays <= 30:
		return 1.6
	}
	return 1.1
}

// A gap that a customer will notice counts more than a missing form.
func weight(c Cause) float64 {
	switch c {
	case Process:
		return 2.5
	case Fades:
		return 1.5
	case Lesson:
		return 1.2
	case Practice:
		return 0.9
	case NoTask:
		return 0.1
	}
	return 1
}

// Shared causes sit in the lesson, so every function has them at once and one fix is enough.
func (c Cause) Shared() bool { return c == Lesson || c == NoTask }

// Together turns the same shared cause in several functions into one finding.
func Together(cells []Cell, a Around) Finding {
	if len(cells) == 1 {
		return Diagnose(cells[0], a)
	}
	sum := Cell{SkillID: cells[0].SkillID}
	for _, c := range cells {
		sum.People += c.People
		sum.Started += c.Started
		sum.Understand += c.Understand
		sum.Remember += c.Remember
		sum.Testable += c.Testable
		sum.SureWrong += c.SureWrong
	}
	a.Function = fmt.Sprintf("%d functions", len(cells))
	a.OtherPeople, a.Plan, a.PeakDays = 0, 0, -1
	return Diagnose(sum, a)
}

// Rank puts the most useful decision first and names a problem once for each function.
func Rank(all []Finding, limit int) []Finding {
	open := slices.DeleteFunc(slices.Clone(all), func(f Finding) bool { return f.Score == 0 })
	slices.SortStableFunc(open, func(a, b Finding) int {
		return cmp.Or(cmp.Compare(b.Score, a.Score), cmp.Compare(a.Title, b.Title))
	})
	named := map[string]bool{}
	open = slices.DeleteFunc(open, func(f Finding) bool {
		problem := string(f.Cause) + f.FunctionID
		again := named[problem]
		named[problem] = true
		return again
	})
	return open[:min(limit, len(open))]
}

// Item is how one question did, counting only the first answer of each person.
type Item struct {
	ID        string         `json:"id"`
	People    int            `json:"people"`
	Right     int            `json:"right"`
	SureRight int            `json:"sure_right"`
	SureWrong int            `json:"sure_wrong"`
	Choices   map[string]int `json:"choices"`
	Verdict   string         `json:"verdict"`
	Note      string         `json:"note"`
}

// Judge says whether a question measures anything.
func Judge(q Item, answer string) Item {
	trap, most := "", 0
	for _, choice := range slices.Sorted(maps(q.Choices)) {
		if n := q.Choices[choice]; choice != answer && n > most {
			trap, most = choice, n
		}
	}
	switch {
	case q.People < 5:
		q.Verdict, q.Note = "new", "Not enough answers yet."
	case share(q.SureWrong, q.People) >= 0.2:
		q.Verdict = "misleads"
		q.Note = fmt.Sprintf("%d of %d were sure and wrong, mostly with %s.", q.SureWrong, q.People, trap)
	case share(q.Right, q.People) < 0.45:
		q.Verdict = "hard"
		q.Note = fmt.Sprintf("%s got it right at the first try.", percent(share(q.Right, q.People)))
	case q.People >= 10 && share(q.Right, q.People) >= 0.95:
		q.Verdict, q.Note = "easy", "Almost everyone is right at once. It does not measure much."
	default:
		q.Verdict = "good"
		q.Note = fmt.Sprintf("%s right at the first try.", percent(share(q.Right, q.People)))
	}
	return q
}

func maps(m map[string]int) func(func(string) bool) {
	return func(yield func(string) bool) {
		for k := range m {
			if !yield(k) {
				return
			}
		}
	}
}
