# Nirvana Learning

A learning site for a local committee: short lessons, cards that come back in time, field tasks, and an admin side that says what to do next.

Live: https://nirvana-lms.vercel.app

Made by Muhammad Bintang Jalaluddin Rumy for the MB/TL 2027 LMS challenge. It is an applicant's work, not an official AIESEC in Surabaya site. The people and numbers in the sample are invented.

## The idea

Everything hangs on one thing: a **skill**. Questions, cards, field tasks, notes and events all belong to a skill, and every person grows a clover for it.

| Leaf | It grows when | If people stop here |
| --- | --- | --- |
| Understand | 70% of the questions were right at the first try | Fix the lesson, or add an example for that function |
| Remember | 60% of the cards were known again after 3 days or more | Bring the cards back before the next event |
| Use | the member sent proof from the field | Give them a moment to use it |
| Proven | a team lead saw it and confirmed | Ask the lead to answer |

When a function has all four leaves and its result is still behind plan, the site says so: this is not a training problem. Admins can change the names and the limits.

## What it does

| For | Page | What it does |
| --- | --- | --- |
| Everyone | How it works | The thinking behind the site: problem, root cause, framework, definition, proof |
| Members | Today | One thing to do now, and small pictures for the rest of the day |
| | Courses | Course, topic, lesson. Videos stop for questions and a wrong answer is explained before the next try |
| | Cards | Decks by due today, topic, function, skill or event. Works offline and sends the answers later |
| | Skills | The clover for each skill, and the member's own progress as CSV |
| Admins and team leads | Home | One decision for this week, past decisions, results against the plan, and answers as they come in |
| | Skills | Where every function stops for every skill, as a map or a table |
| | Inbox | Proof to confirm, notes to answer and questions that mislead, one at a time |
| | Courses | Lessons, questions, cards and tasks. Import from Excel, CSV or Google Sheets |
| | People | Roles, and a way back in for a lost phone |
| | Calendar | Events that bring cards back |
| | Sheet | A live link with a Google Sheet, in both directions. Admins only |
| | Settings | Look, rules, teams, files, history with undo, and the join code |

Visitors open their own copy of the sample, so a public link stays safe to play with. A copy is deleted after three days.

## Run it

You need Go 1.27 and Node 24. Postgres is downloaded and started for you.

```
cd api && go run ./cmd/dev
cd web && npm install && npm run dev
```

Open http://localhost:5173.

## Test it

```
cd api && go test ./...
cd web && npm test && npm run lint && npm run e2e
```

The browser tests need `npx playwright install chromium` once.

## The Google Sheet

An admin can link one Google Sheet. New numbers arrive there a few seconds after someone learns something, and nobody on the site waits for it. In the sheet an admin can confirm proof, answer notes, type results and assign the decision of the week. The site takes that over at once.

- `web/src/admin/sheet-script.gs` is the script inside the sheet. The **Sheet** page copies it and shows how to deploy it. It can only reach the sheet it lives in.
- `sheet/build.py` makes the ready-made dashboard with sample numbers: `pip install xlsxwriter`, then `python build.py sample.json nirvana-sheet.xlsx`. Upload the file to Google Drive and save it as a Google Sheet.
- Only what changed is sent. Both sides share a random key, and only one sender works at a time.
- Everyone who can edit the sheet can confirm proof, so share it with others as Viewer.

## How it is built

| Part | Choice | Why |
| --- | --- | --- |
| `web/` | React, TypeScript, Vite, Tailwind, shadcn/ui, Recharts | The admin side is a separate bundle, so members on a phone do not download it |
| `api/` | Go, chi, pgx | Marks answers on the server, imports sheets and works out the decisions |
| Database | Postgres | One schema, `lms`. It works with any Postgres |

The answer key never reaches the browser before someone answers. Sessions are random, stored as hashes, and sent in an HttpOnly cookie. Every query is limited to the visitor's workspace.

## Put it online

`vercel.json` runs both parts on one address.

1. Create a Postgres database in Singapore. On Supabase, copy the address of the **transaction pooler** (port 6543).
2. Import this repository in Vercel and set the variables below.
3. Deploy. The tables and the sample are created at the first start.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | The address of the database. `POSTGRES_URL` works too, which is the name the Supabase integration of Vercel uses |
| `OWNER_CODE` | Optional, 20 characters or more. Turns a sample copy into a workspace that stays |

A free Supabase project pauses after a week without use, so `vercel.json` asks for `/api/health` once a day.

It also runs as one program on a server of your own. `WEB_DIR` lets the API serve the built pages:

```
cd web && npm run build
cd ../api && go build -o nirvana ./cmd/server
DATABASE_URL=... WEB_DIR=../web/dist PORT=8080 ./nirvana
```

Put it behind a proxy that sets `X-Real-Ip` and `X-Forwarded-Proto`.

## Limits

- Files up to 4 MB are kept in the database. Put longer videos on YouTube as unlisted. They still stop for questions.
- Videos from Google Drive play, but cannot stop for a question.
- Members join with a code and have no password. A lost phone needs a new link from an admin.

## Credits

Lato and Raleway are under the Open Font License. Icons are from Lucide (ISC).
