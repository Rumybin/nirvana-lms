package app

import (
	"encoding/json"
	"math"
	"net/http"
	"regexp"
	"strconv"

	"github.com/jackc/pgx/v5"
)

// Settings is everything about the site itself that an admin can change.
type Settings struct {
	Name         string  `json:"name"`
	Welcome      string  `json:"welcome"`
	Note         string  `json:"note"`
	Color        string  `json:"color"`
	Leaves       Leaves  `json:"leaves"`
	UnderstandAt float64 `json:"understand_at"`
	RememberAt   float64 `json:"remember_at"`
	AskSure      bool    `json:"ask_sure"`
	Voices       bool    `json:"voices"`
	Tasks        bool    `json:"tasks"`
}

// Leaves are the names shown for the four steps of a skill.
type Leaves struct {
	Understand string `json:"understand"`
	Remember   string `json:"remember"`
	Apply      string `json:"apply"`
	Proven     string `json:"proven"`
}

func defaults() Settings {
	return Settings{
		Name:         "Nirvana Learning",
		Welcome:      "Learn it on the way, use it at the booth.",
		Color:        "#93001e",
		Leaves:       Leaves{"Understand", "Remember", "Use", "Proven"},
		UnderstandAt: 0.7,
		RememberAt:   0.6,
		AskSure:      true,
		Voices:       true,
		Tasks:        true,
	}
}

var hexColor = regexp.MustCompile(`^#[0-9a-f]{6}$`)

func (s *Settings) check() (err error) {
	if s.Name, err = clean("The site name", s.Name, 1, 40); err != nil {
		return err
	}
	if s.Welcome, err = clean("The welcome line", s.Welcome, 1, 120); err != nil {
		return err
	}
	if s.Note, err = clean("The note", s.Note, 0, 240); err != nil {
		return err
	}
	for _, leaf := range []*string{&s.Leaves.Understand, &s.Leaves.Remember, &s.Leaves.Apply, &s.Leaves.Proven} {
		if *leaf, err = clean("A leaf name", *leaf, 1, 16); err != nil {
			return err
		}
	}
	if !hexColor.MatchString(s.Color) {
		return bad("Pick a color like #93001e.")
	}
	if contrastWithWhite(s.Color) < 4.5 {
		return bad("White text is hard to read on this color. Pick a darker one.")
	}
	if s.UnderstandAt < 0.3 || s.UnderstandAt > 1 || s.RememberAt < 0.3 || s.RememberAt > 1 {
		return bad("The passing shares have to be between 30%% and 100%%.")
	}
	return nil
}

// contrastWithWhite is the WCAG ratio, so nobody can pick a color that hides the text.
func contrastWithWhite(color string) float64 {
	value, _ := strconv.ParseUint(color[1:], 16, 32)
	light := 0.0
	for i, part := range []float64{0.0722, 0.7152, 0.2126} {
		c := float64(value>>(8*i)&0xff) / 255
		if c <= 0.04045 {
			c /= 12.92
		} else {
			c = math.Pow((c+0.055)/1.055, 2.4)
		}
		light += part * c
	}
	return 1.05 / (light + 0.05)
}

func (a *App) saveSettings(w http.ResponseWriter, r *http.Request) error {
	v := who(r)
	next := v.Settings
	if err := read(w, r, &next); err != nil {
		return err
	}
	if err := next.check(); err != nil {
		return err
	}
	before, _ := json.Marshal(v.Settings)
	after, _ := json.Marshal(next)
	ctx := r.Context()
	return pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `update lms.workspaces set settings = $2 where id = $1`, v.Workspace, string(after)); err != nil {
			return err
		}
		if err := remember(ctx, tx, w, v, "settings", v.Workspace, "update", "Site settings", string(before), string(after)); err != nil {
			return err
		}
		return send(w, http.StatusOK, next)
	})
}
