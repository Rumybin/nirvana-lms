package insight

import "time"

// Remembered is the first box that proves a card was known again days later.
const Remembered = 2

// Days until a card returns, by box.
var gaps = [...]int{0, 3, 7, 16, 35, 60}

// Recall is where one card stands for one person.
type Recall struct {
	Box int
	Due time.Time
}

// Next moves a card after a review. Knowing it before it is due changes nothing, so
// flipping the same deck ten times in one evening does not count as remembering.
func Next(r Recall, known bool, today time.Time) Recall {
	if !known {
		return Recall{Box: 0, Due: today}
	}
	if r.Box > 0 && today.Before(r.Due) {
		return r
	}
	box := min(r.Box+1, len(gaps)-1)
	return Recall{Box: box, Due: today.AddDate(0, 0, gaps[box])}
}
