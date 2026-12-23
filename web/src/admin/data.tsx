import { ButtonAnchor } from "@/components/button-link"
import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { CopyIcon, DownloadIcon, Undo2Icon } from "lucide-react"
import { useState } from "react"

import { PageHead, undo, useSave } from "@/admin/parts"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { changesQuery, resultsQuery, type Change } from "@/lib/api"
import { ago } from "@/lib/format"
import { useMe } from "@/lib/me"

const files = [
  { name: "progress", title: "Progress", about: "Who started and finished each lesson, with scores" },
  { name: "skills", title: "Skills", about: "The four leaves of every person" },
  { name: "answers", title: "Answers", about: "Every answer, also the wrong ones" },
  { name: "questions", title: "Questions", about: "How hard each question turned out to be" },
  { name: "checks", title: "Field checks", about: "Proof that was sent and who confirmed it" },
  { name: "feedback", title: "Feedback", about: "Notes from members, without names" },
  { name: "decisions", title: "Decisions", about: "What was decided and if it moved" },
]

/** A number for each function and stage, like the plan sheet people already know. */
function Results() {
  const me = useMe()
  const { data } = useSuspenseQuery(resultsQuery)
  const [month, setMonth] = useState(data.month.slice(0, 7))
  const [edits, setEdits] = useState<{ [cell: string]: number }>({})
  const save = useSave({ done: "Results saved", onDone: () => setEdits({}) })
  const at = (fn: string, stage: string, field: "plan" | "actual") =>
    edits[`${fn}/${stage}/${field}`] ?? data.rows.find((row) => row.function_id === fn && row.stage_id === stage)?.[field] ?? 0
  const rows = me.functions.flatMap((f) =>
    me.stages.map((stage) => ({ function_id: f.id, stage_id: stage.id, plan: at(f.id, stage.id, "plan"), actual: at(f.id, stage.id, "actual") }))
  )
  const field = (fn: string, stage: string, code: string, name: string, kind: "plan" | "actual") => (
    <Input
      type="number"
      min={0}
      inputMode="numeric"
      placeholder="0"
      aria-label={`${code}, ${name}, ${kind === "plan" ? "plan" : "done"}`}
      className={cn(
        "h-8 w-13 [appearance:textfield] px-1.5 text-right tabular-nums placeholder:opacity-50 [&::-webkit-inner-spin-button]:appearance-none",
        kind === "plan" && "border-transparent text-muted-foreground"
      )}
      value={at(fn, stage, kind) || ""}
      onChange={(event) => setEdits({ ...edits, [`${fn}/${stage}/${kind}`]: Math.max(0, Math.round(Number(event.target.value))) })}
    />
  )
  return (
    <Card>
      <CardHeader className="max-sm:flex max-sm:flex-col">
        <CardTitle>Results against plan</CardTitle>
        <CardDescription>
          With these numbers the site can say “this is not a training problem”: people are proven in a skill, but its result is still behind. Below
          70% of plan is amber.
        </CardDescription>
        <CardAction>
          <Input type="month" aria-label="Month" value={month} onChange={(event) => setMonth(event.target.value)} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Function</TableHead>
              {me.stages.map((stage) => (
                <TableHead key={stage.id} title={stage.about}>
                  {stage.name}
                  <span className="block pb-1 text-xs font-normal text-muted-foreground">done / plan</span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {me.functions.map((f) => (
              <TableRow key={f.id}>
                <TableCell className="font-bold">{f.code}</TableCell>
                {me.stages.map((stage) => {
                  const plan = at(f.id, stage.id, "plan")
                  const low = plan > 0 && at(f.id, stage.id, "actual") / plan < 0.7
                  return (
                    <TableCell key={stage.id}>
                      <span className={cn("flex w-fit items-center gap-1 rounded-lg p-1", low && "bg-wait-soft")}>
                        {field(f.id, stage.id, f.code, stage.name, "actual")}/{field(f.id, stage.id, f.code, stage.name, "plan")}
                      </span>
                    </TableCell>
                  )
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Button
          size="lg"
          className="w-fit"
          disabled={save.isPending || !month}
          onClick={() =>
            save.mutate({ path: "/results", method: "PUT", body: { month: `${month}-01`, rows: rows.filter((row) => row.plan || row.actual) } })
          }
        >
          {save.isPending && <Spinner data-icon="inline-start" />}Save the results
        </Button>
      </CardContent>
    </Card>
  )
}

function SheetsFeed() {
  const { workspace } = useMe()
  const renew = useSave({ done: "New code. Formulas with the old one stop working." })
  const formula = (name: string) => `=IMPORTDATA("${location.origin}/api/feed/${workspace.feed_code}/${name}.csv")`
  return (
    <Card>
      <CardHeader>
        <CardTitle>Live in Google Sheets</CardTitle>
        <CardDescription>
          Paste one of these in cell A1. Google loads the new numbers about every hour, so nobody copies data by hand.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {["Progress", "Skills"].map((title) => {
          const name = title.toLowerCase()
          return (
            <div key={name} className="flex items-center gap-3 rounded-lg border bg-background p-2 pl-3">
              <b className="w-16 text-sm">{title}</b>
              <code className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{formula(name)}</code>
              <Button
                variant="outline"
                aria-label={`Copy the formula for ${name}`}
                onClick={() => void navigator.clipboard.writeText(formula(name)).then(() => toast.add({ title: "Formula copied", type: "success" }))}
              >
                <CopyIcon data-icon="inline-start" /> Copy
              </Button>
            </div>
          )
        })}
        <p className="text-sm text-muted-foreground">
          Anyone with the formula can read these two files, so share it only with people who may see names.{" "}
          <button type="button" className="font-bold text-primary underline underline-offset-4" onClick={() => renew.mutate({ path: "/codes/feed" })}>
            Make a new code
          </button>
        </p>
      </CardContent>
    </Card>
  )
}

const what: { [entity: string]: string } = {
  courses: "course",
  topics: "topic",
  lessons: "lesson",
  questions: "question",
  cards: "card",
  tasks: "field task",
  skills: "skill",
  peaks: "event",
  functions: "function",
  stages: "result",
  people: "person",
  settings: "site settings",
}
const did: { [action in Change["action"]]: string } = { create: "added", update: "changed", remove: "removed" }

function History() {
  const { data } = useSuspenseQuery(changesQuery)
  const [most, setMost] = useState(8)
  return (
    <Card>
      <CardHeader>
        <CardTitle>History</CardTitle>
        <CardDescription>Every change to the content and the site. Undo puts the old version back.</CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 && <p className="text-muted-foreground">No changes yet.</p>}
        <ul className="divide-y">
          {data.slice(0, most).map((change) => (
            <li key={change.id} className="flex items-center gap-3 py-2">
              <span className={cn("min-w-0 flex-1 text-sm", change.undone_at && "line-through opacity-60")}>
                <b className="block truncate">{change.label}</b>
                <span className="text-muted-foreground">
                  {change.who ?? "Someone"} {did[change.action]} {change.entity === "settings" ? "the" : "this"}{" "}
                  {what[change.entity] ?? change.entity}, {ago(change.created_at)}
                </span>
              </span>
              {change.undone_at ? (
                <span className="text-sm text-muted-foreground">Undone</span>
              ) : (
                <Button variant="outline" onClick={() => void undo(change.id)}>
                  <Undo2Icon data-icon="inline-start" /> Undo
                </Button>
              )}
            </li>
          ))}
        </ul>
        {data.length > most && (
          <Button variant="ghost" className="mt-2" onClick={() => setMost(most + 20)}>
            Show more
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

export function DataPage() {
  return (
    <>
      <PageHead
        title="Data"
        action={
          <ButtonAnchor href="/api/admin/backup.json" download variant="outline" size="lg">
            <DownloadIcon data-icon="inline-start" /> Backup of everything
          </ButtonAnchor>
        }
      >
        Take the numbers out, put the results in, and undo what went wrong.
      </PageHead>
      <Results />
      <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Download as CSV</CardTitle>
            <CardDescription>Opens in Excel and Google Sheets.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {files.map((file) => (
                <li key={file.name} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 text-sm">
                    <b className="block">{file.title}</b>
                    <span className="text-muted-foreground">{file.about}</span>
                  </span>
                  <ButtonAnchor
                    href={`/api/admin/export/${file.name}.csv`}
                    download
                    variant="outline"
                    size="icon-lg"
                    aria-label={`Download ${file.title}`}
                  >
                    <DownloadIcon />
                  </ButtonAnchor>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <div className="flex flex-col gap-5">
          <SheetsFeed />
          <History />
        </div>
      </div>
    </>
  )
}
