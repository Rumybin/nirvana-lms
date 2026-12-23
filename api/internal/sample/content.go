package sample

type function struct{ code, name string }

var functions = []function{
	{"oGV", "Outgoing Global Volunteer"},
	{"iGV", "Incoming Global Volunteer"},
	{"oGTa/e", "Outgoing Global Talent and Teacher"},
	{"BM/OPS", "Brand Marketing and Operations"},
	{"EwA", "Engagement with AIESEC"},
	{"ER", "External Relations"},
	{"BD", "Business Development"},
	{"FGL", "Finance, Governance and Legality"},
	{"TIM", "Talent and Information Management"},
}

type stage struct{ code, name, about string }

var stages = []stage{
	{"SU", "Sign up", "A student opens an account on aiesec.org."},
	{"APP", "Applied", "The student applies to an opportunity."},
	{"ACC", "Accepted", "The host says yes."},
	{"APD", "Approved", "The contract is signed and the fee is paid."},
	{"RE", "Realized", "The exchange has started in the host country."},
	{"FI", "Finished", "The last day of the exchange."},
	{"CO", "Completed", "The debrief and the survey are done."},
}

type skill struct{ key, name, about, function, stage string }

var skills = []skill{
	{"kpi", "Choose KPIs that measure output", "Tell an activity from an output and pick the few that move the target.", "", ""},
	{"action", "Write an action step with a minimum output", "What you do, why that action, and the smallest result that proves it.", "", ""},
	{"loop", "Close the PDP loop with your team leader", "Know when the checklist, the review and the evaluation happen.", "", ""},
	{"open", "Open a conversation with a student", "Start with a question, then listen for one wish and one worry.", "oGV", "SU"},
	{"next", "End with one next step", "One thing, one day, one time.", "oGV", "APP"},
	{"route", "Explain the exchange route", "Name the seven steps and say who moves each one.", "", ""},
	{"approved", "Know when an exchange is approved", "Tell Accepted from Approved before you count it.", "", "APD"},
	{"narrow", "Find the narrowest step", "Read a funnel by its shares, not by its total.", "", ""},
	{"decide", "Turn a number into one decision", "One action, one owner, one date.", "", ""},
}

type question struct {
	key, skill, prompt string
	options            []string
	answer             string
	why, level         string
	stop               float64
	trap               string // the wrong option people fall for in the sample
}

type card struct{ question, skill, front, back string }

type task struct{ skill, title, prompt, proof string }

type lesson struct {
	key, title, summary, kind string
	media, poster, captions   string
	seconds                   float64
	draft                     bool
	body                      string
	questions                 []question
	cards                     []card
	tasks                     []task
}

type topic struct {
	title   string
	lessons []lesson
}

type course struct {
	key, title, summary, cover, function, owner string
	reviewIn                                    int
	sample                                      bool
	topics                                      []topic
}

// The official module comes from pdp.json. Its questions map to three skills.
var pdpSkill = map[string]string{
	"Q1": "kpi", "Q5": "kpi", "Q8": "kpi",
	"Q4": "action", "Q7": "action",
	"Q2": "loop", "Q3": "loop", "Q6": "loop",
}

var pdpTasks = []task{
	{"kpi", "Check your three main KPIs",
		"Read your 3 main KPIs. Mark each one as an activity or an output, then rewrite the ones that only count activity.",
		"One KPI before and after."},
	{"action", "Write this month's action step",
		"Write one action step for this month: what you do, why that action, and the minimum output.",
		"The line from your PDP and the output it produced."},
}

var courses = []course{
	{
		key: "hr", title: "HR Tools Education", cover: "clover", owner: "TIM", reviewIn: 84,
		summary: "Set KPIs that count, write action steps, and use your PDP every month.",
		topics: []topic{
			{title: "Personal Development Plan", lessons: []lesson{
				{
					key: "line", title: "An action step in one line", kind: "reading", seconds: 60,
					summary: "Three parts, and a way to check that none is missing.",
					body: `## Three parts
An action step says what you do, why you chose that action, and the minimum output you want from it.

## Put it in one line
- What: call 10 applicants
- Why: they went quiet after the interview
- Minimum output: 3 of them pick a date

“Call 10 applicants who went quiet after the interview, until 3 of them pick a date.”

## Check it
Give the line to someone in your team. If they ask “how many?” or “what for?”, one part is missing.`,
					questions: []question{
						{"line1", "action", "“Contact schools to find partners.” Which part is missing?",
							[]string{"What you do", "Why you do it", "The minimum output", "Nothing"}, "C",
							"It says what and why, but not how many answers are enough.", "Apply", 0, "D"},
					},
					cards: []card{
						{"line1", "action", "How do you check that an action step is complete?", "Ask someone else to read it. Questions like “how many?” show the missing part."},
					},
				},
			}},
			{title: "Personal Goal Setting", lessons: []lesson{{
				key: "pgs", title: "Personal Goal Setting", kind: "video", draft: true,
				summary: "Waiting for the video from Talent Analytics.",
			}}},
		},
	},
	{
		key: "route", title: "The exchange route", cover: "route", owner: "oGV and iGV", reviewIn: -6, sample: true,
		summary: "What happens between a sign-up and a completed exchange, and where it usually stops.",
		topics: []topic{
			{title: "The seven steps", lessons: []lesson{{
				key: "steps", title: "From sign-up to completed", kind: "video", seconds: 36,
				summary: "Follow one student through all seven steps.",
				media:   "/media/route.mp4", poster: "/media/route.jpg", captions: "/media/route.vtt",
				questions: []question{
					{"steps1", "approved", "The host said yes this morning. Nothing is signed. Which step is this?",
						[]string{"Applied", "Accepted", "Approved", "Realized"}, "B",
						"Accepted is the host's yes. Approved comes later, with the contract and the fee.", "Apply", 20, "C"},
					{"steps2", "approved", "Which two things turn Accepted into Approved?",
						[]string{"An interview and a visa", "A signed contract and a paid fee", "A flight ticket and insurance", "A debrief and a survey"}, "B",
						"The contract and the fee make it real for both sides.", "Remember", 20, "A"},
					{"steps3", "route", "A student landed last week and already works on the project. Which step is this?",
						[]string{"Approved", "Realized", "Finished", "Completed"}, "B",
						"Realized means the exchange has started in the host country.", "Apply", 0, "A"},
					{"steps4", "route", "The project is over, but the survey is still empty. Which step is missing?",
						[]string{"Accepted", "Realized", "Finished", "Completed"}, "D",
						"Finished is the last day. Completed also needs the debrief and the survey.", "Understand", 0, "C"},
				},
				cards: []card{
					{"", "route", "What are the seven steps, in order?", "Sign up, Applied, Accepted, Approved, Realized, Finished, Completed."},
					{"", "route", "What does Applied mean?", "The student has applied to an opportunity on aiesec.org."},
					{"steps3", "route", "What does Realized mean?", "The exchange has started in the host country."},
					{"steps4", "route", "Finished or Completed: what is the difference?", "Finished is the last day of the exchange. Completed also needs the debrief and the survey."},
					{"steps1", "approved", "What does Accepted mean?", "The host said yes. Nothing is signed yet."},
					{"steps2", "approved", "Which two things make an exchange Approved?", "The signed contract and the paid fee."},
					{"steps1", "approved", "The host accepted your student. Can you count it as Approved?", "Not yet. The contract and the fee come first."},
				},
				tasks: []task{
					{"route", "Explain the route in two minutes",
						"Explain the seven steps to one new member without opening your notes.",
						"The question they asked you, and your answer."},
					{"approved", "Check one exchange with your team lead",
						"Pick one exchange that is Accepted. Say what is still missing before it is Approved. Leave the student's name out.",
						"What was missing, and who does it by when."},
				},
			}}},
			{title: "Where it stops", lessons: []lesson{{
				key: "stuck", title: "When a yes gets stuck", kind: "reading", seconds: 90,
				summary: "What to do in the first two days after a host accepts a student.",
				body: `## A yes is not the finish
Between Accepted and Approved a student reads a contract, talks to their parents and pays a fee. This is where conversations often go quiet.

## The first two days
1. Say what comes next in one short message.
2. Send the contract and name one person who answers questions.
3. Agree on a date to sign, and write it where the team can see it.

## What not to do
Do not count the exchange early. A number that is not signed hides the step that needs help.`,
				questions: []question{
					{"stuck1", "approved", "A student was accepted three days ago and has gone quiet. What do you do first?",
						[]string{"Wait until they reply", "Count it as Approved to keep the team motivated", "Ask what worries them and agree on a date to sign", "Send the same link again"}, "C",
						"Silence after a yes is often a question nobody asked. A date keeps it moving.", "Apply", 0, "D"},
				},
			}}},
		},
	},
	{
		key: "talk", title: "Talk to students", cover: "talk", function: "oGV", owner: "oGV", reviewIn: 40, sample: true,
		summary: "For booths and campus visits: open, listen, and leave with one next step.",
		topics: []topic{
			{title: "At the booth", lessons: []lesson{{
				key: "booth", title: "The first 30 seconds at a booth", kind: "video", seconds: 32,
				summary: "Three moves that turn a passer-by into a conversation.",
				media:   "/media/booth.mp4", poster: "/media/booth.jpg", captions: "/media/booth.vtt",
				questions: []question{
					{"booth1", "open", "Which opening gets a real answer?",
						[]string{"Do you want to go abroad?", "Have you heard of us?", "What would you like to try before you graduate?", "Can I have your number?"}, "C",
						"It cannot be answered with yes or no, so the student starts talking.", "Understand", 11, "A"},
					{"booth2", "open", "A student says: “My English is not good enough.” What do you say first?",
						[]string{"It is fine, everyone can join", "Which situation worries you most?", "Let me show you the fee", "Here is our brochure"}, "B",
						"Ask about the worry before you answer it. You may be solving the wrong one.", "Apply", 20, "A"},
					{"booth3", "next", "Which ending moves the conversation forward?",
						[]string{"Follow our Instagram", "Think about it first", "Shall we compare two projects on Thursday at four?", "I will add you to a group"}, "C",
						"It names one thing, one day and one time, and the student can still say no.", "Understand", 0, "A"},
				},
				cards: []card{
					{"booth1", "open", "How do you open a conversation at a booth?", "With a question that needs more than yes or no."},
					{"booth1", "open", "What do you listen for first?", "One wish and one worry."},
					{"booth2", "open", "The student shares a worry. What comes first?", "A question about that worry. Then your answer."},
					{"", "open", "When do you bring up the program?", "After you know what the student wants to try."},
					{"booth3", "next", "What are the three parts of a next step?", "One thing, one day, one time."},
					{"", "next", "What do you ask before you save a contact?", "If you may write to them, and about what."},
				},
				tasks: []task{
					{"open", "Talk to three students",
						"Open three conversations with a question. Note one wish and one worry from each. No names.",
						"The three wishes and the three worries."},
					{"next", "Agree on one next step",
						"End one conversation with one thing, one day and one time.",
						"The next step you agreed on, and if it happened."},
				},
			}}},
			{title: "After the talk", lessons: []lesson{{
				key: "message", title: "The first message after the booth", kind: "reading", seconds: 60,
				summary: "Write it the same day, and make it easy to answer.",
				body: `## Same day
People talk to many booths. Write while they still remember your face.

## Three lines
1. Who you are and where you met.
2. One thing they told you.
3. The next step you agreed on, with the day and the time.

“Hi, this is Dimas from the booth near the library. You said you want to teach. Shall we look at two projects on Thursday at four?”

## If they do not answer
Write once more after two days, with one question instead of a brochure. After that, leave it with them.`,
				questions: []question{
					{"message1", "next", "Which first message is easiest to answer?",
						[]string{"Hi! Here is all our information.", "Are you still interested?", "You said you want to teach. Shall we look at two projects on Thursday at four?", "Please fill in this form."}, "C",
						"It starts from what they told you and asks for one small yes.", "Apply", 0, "B"},
				},
				cards: []card{
					{"message1", "next", "What are the three lines of a first message?", "Where you met, one thing they told you, and the next step with a day and a time."},
				},
			}}},
		},
	},
	{
		key: "numbers", title: "Read your numbers", cover: "numbers", owner: "TIM", reviewIn: 61, sample: true,
		summary: "Go from a dashboard to one decision your function can start this week.",
		topics: []topic{
			{title: "From number to decision", lessons: []lesson{
				{
					key: "funnel", title: "Find the narrowest step", kind: "video", seconds: 30,
					summary: "A good total can hide one weak step. Here is how to see it.",
					media:   "/media/funnel.mp4", poster: "/media/funnel.jpg", captions: "/media/funnel.vtt",
					questions: []question{
						{"funnel1", "narrow", "200 signed up, 120 applied, 30 were accepted and 24 were approved. Which step is the narrowest?",
							[]string{"Sign up to Applied", "Applied to Accepted", "Accepted to Approved", "They are equal"}, "B",
							"Applied to Accepted keeps 25%. The other two keep 60% and 80%.", "Apply", 17, "A"},
						{"funnel2", "narrow", "The total is above target, but one step keeps only 1 in 4. What does that tell you?",
							[]string{"The team is safe this month", "The target was too low", "The total hides a weak step", "The data must be wrong"}, "C",
							"A good total can hide a step that hurts next month.", "Understand", 0, "A"},
						{"funnel3", "decide", "Which line is a decision?",
							[]string{"We should improve our conversion", "Applications are quite low", "oGV calls the 12 quiet applicants by Friday", "Let us discuss this again next week"}, "C",
							"It has one action, one owner and one date.", "Understand", 0, "A"},
					},
					cards: []card{
						{"funnel1", "narrow", "How do you find the narrowest step?", "Divide each step by the one before it. The lowest share is the narrowest."},
						{"funnel1", "narrow", "200 applied and 50 were accepted. What share passed?", "25%."},
						{"funnel2", "narrow", "The total is above target. Are you done?", "Not yet. Check the share of every step first."},
						{"funnel3", "decide", "What are the three parts of a decision?", "One action, one owner, one date."},
						{"", "decide", "A week later, how do you know it worked?", "Look at the same share again."},
					},
					tasks: []task{
						{"narrow", "Find your function's narrowest step",
							"Take last month's numbers of your function and divide each step by the one before it.",
							"The narrowest step and its share."},
						{"decide", "Write one decision",
							"Turn that step into one line: action, owner, date.",
							"The line, and what changed a week later."},
					},
				},
				{
					key: "oneline", title: "Write it in one line", kind: "reading", seconds: 60,
					summary: "The shortest useful meeting note.",
					body: `## One line is enough
A decision has three parts: one action, one owner, one date. If a part is missing, it is still an opinion.

## Try it
- Opinion: “Applications are low.”
- Decision: “oGV calls the 12 quiet applicants by Friday.”

## Then look back
A week later, read the same number again. If it did not move, change the action, not the date.`,
					questions: []question{
						{"oneline1", "decide", "What is missing here: “Call the quiet applicants by Friday”?",
							[]string{"An owner", "A date", "An action", "Nothing"}, "A",
							"Everyone agrees, and nobody calls. Name one person or one function.", "Apply", 0, "D"},
					},
				},
			}},
		},
	},
}

var names = map[string][]string{
	"oGV":    {"Dimas", "Nadia", "Farrel", "Keisha", "Yoga", "Salma"},
	"iGV":    {"Raka", "Intan", "Galih", "Meisya", "Bayu", "Laras"},
	"oGTa/e": {"Hafiz", "Citra", "Rendy", "Alisha", "Tegar", "Winda"},
	"BM/OPS": {"Naufal", "Shafa", "Arga", "Kirana", "Evan", "Putri"},
	"EwA":    {"Rangga", "Tiara", "Fikri", "Amel", "Bimo", "Zahra"},
	"ER":     {"Daffa", "Nabila", "Ilham", "Cantika", "Rafi", "Maya"},
	"BD":     {"Aldo", "Vania", "Satria", "Jihan", "Krisna", "Livia"},
	"FGL":    {"Gilang", "Karin", "Wahyu", "Clara", "Danu", "Fitri"},
	"TIM":    {"Arkan", "Dinda", "Rizal", "Ayla", "Panji", "Nisa"},
}

type peak struct {
	function, title string
	from, days      int
	skills          []string
}

var peaks = []peak{
	{"", "Monthly PDP review", 8, 2, []string{"kpi", "action", "loop"}},
	{"oGV", "Physical marketing", 19, 5, []string{"open", "next", "route"}},
	{"EwA", "Campus visit", 26, 1, []string{"route"}},
	{"iGV", "Approval week", 33, 7, []string{"approved"}},
}

type result struct {
	function, stage string
	plan, actual    int
}

var results = []result{
	{"oGV", "SU", 120, 134}, {"oGV", "APP", 60, 41}, {"oGV", "ACC", 24, 15}, {"oGV", "APD", 14, 6},
	{"iGV", "SU", 150, 162}, {"iGV", "APP", 80, 84}, {"iGV", "ACC", 36, 31}, {"iGV", "APD", 20, 9}, {"iGV", "RE", 8, 7},
	{"oGTa/e", "SU", 30, 22}, {"oGTa/e", "APP", 12, 8}, {"oGTa/e", "ACC", 4, 2}, {"oGTa/e", "APD", 1, 1},
}

type voice struct {
	lesson, function string
	second           float64
	kind, body       string
	daysAgo          int
	reply            string
}

var voices = []voice{
	{"steps", "oGV", 17, "unclear", "Is the fee paid before or after the contract is signed?", 2, ""},
	{"steps", "oGTa/e", 16, "unclear", "Our program has one more interview. Where does it fit?", 3, ""},
	{"steps", "oGTa/e", 18, "unclear", "", 3, ""},
	{"steps", "EwA", 15, "unclear", "Accepted and Approved sound the same to me.", 5, ""},
	{"steps", "BD", 17, "unclear", "", 6, ""},
	{"steps", "ER", 31, "idea", "Show one real timeline in weeks.", 7, "Good idea. We are asking oGV for one."},
	{"booth", "oGV", 14, "idea", "Add an example for students who walk in a group.", 9, "Added to the next version."},
	{"funnel", "FGL", 12, "unclear", "Why do we not compare with last year?", 4, ""},
}

type decision struct {
	skill, function, cause, leaf, problem, action, owner string
	before, after                                        float64
	made, due, closed                                    int // days ago, days ahead, days ago
}

var decisions = []decision{
	{"kpi", "TIM", "fades", "remember", "TIM was forgetting “Choose KPIs that measure output”", "Bring its 9 cards back before the PDP review.", "TIM lead", 0.33, 1, 21, 0, 12},
	{"route", "BD", "start", "understand", "Most of BD had not opened “Explain the exchange route”", "Send the lesson with one date to finish it.", "BD lead", 0.17, 0.67, 18, 0, 9},
	{"narrow", "ER", "practice", "apply", "ER knew “Find the narrowest step” but had not used it", "Use the first 10 minutes of the weekly meeting for the field task.", "ER lead", 0.17, 0.17, 16, 0, 6},
}
