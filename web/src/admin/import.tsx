import { useMutation, useQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { DownloadIcon, FileSpreadsheetIcon } from "lucide-react"
import { useState } from "react"

import { SkillSelect } from "@/admin/form"
import { ButtonAnchor } from "@/components/button-link"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { api, ApiError, contentQuery, refresh, type RowProblem } from "@/lib/api"
import { clock, count } from "@/lib/format"
import { readFile, readGrids, readText, type Grid } from "@/lib/sheet"

type Rows = ReturnType<typeof readGrids>

function Preview({ rows, problems }: { rows: Rows; problems: RowProblem[] }) {
  const problem = (sheet: RowProblem["sheet"], i: number) => problems.find((item) => item.sheet === sheet && item.row === i + 1)?.message
  return (
    <div className="flex max-h-72 flex-col gap-4 overflow-y-auto rounded-lg border p-3 text-sm">
      {rows.questions.length > 0 && (
        <section>
          <h3 className="pb-1 font-sans text-sm font-bold tracking-normal">{count(rows.questions.length, "question")}</h3>
          <ol className="flex flex-col divide-y">
            {rows.questions.map((row, i) => (
              <li key={i} className={cn("py-1.5", problem("questions", i) && "bg-wait-soft px-2")}>
                <span className="font-bold">{row.prompt || "Empty question"}</span>
                <span className="block text-muted-foreground">
                  {count(row.options.length, "option")}, right: {row.answer || "missing"}
                  {row.stop_at !== null && `, stops at ${clock(row.stop_at)}`}
                </span>
                {problem("questions", i) && <span className="font-bold text-wait">{problem("questions", i)}</span>}
              </li>
            ))}
          </ol>
        </section>
      )}
      {rows.cards.length > 0 && (
        <section>
          <h3 className="pb-1 font-sans text-sm font-bold tracking-normal">{count(rows.cards.length, "card")}</h3>
          <ol className="flex flex-col divide-y">
            {rows.cards.map((row, i) => (
              <li key={i} className={cn("grid grid-cols-2 gap-3 py-1.5", problem("cards", i) && "bg-wait-soft px-2")}>
                <span className="font-bold">{row.front || "Empty front"}</span>
                <span className="text-muted-foreground">{row.back || "Empty back"}</span>
                {problem("cards", i) && <span className="col-span-2 font-bold text-wait">{problem("cards", i)}</span>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  )
}

export function ImportDialog({ lessonId, open, onOpenChange }: { lessonId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">{open && <ImportForm lessonId={lessonId} onDone={() => onOpenChange(false)} />}</DialogContent>
    </Dialog>
  )
}

function ImportForm({ lessonId, onDone }: { lessonId: string; onDone: () => void }) {
  const { data: content } = useQuery(contentQuery)
  const [rows, setRows] = useState<Rows | null>(null)
  const [skill, setSkill] = useState<string | null>(null)
  const [message, setMessage] = useState("")
  const [over, setOver] = useState(false)

  function show(grids: Grid[]) {
    const found = readGrids(grids)
    const isEmpty = found.questions.length + found.cards.length === 0
    setMessage(
      isEmpty
        ? "No questions or cards found. The first row needs the column names, for example: question id, question, option A, option B, correct option."
        : ""
    )
    setRows(isEmpty ? null : found)
    send.reset()
  }
  async function open(file?: File) {
    if (!file) return
    try {
      show(await readFile(file))
    } catch {
      setMessage("This file could not be read. Save it as .xlsx or .csv and try again.")
    }
  }
  const skillId = (name: string) => content?.skills.find((item) => item.name.toLowerCase() === name.toLowerCase())?.id ?? skill
  const send = useMutation({
    mutationFn: () =>
      api<{ questions: number; cards: number }>(`/admin/lessons/${lessonId}/import`, "POST", {
        questions: rows!.questions.map(({ skill: name, ...row }) => ({ ...row, skill_id: skillId(name) })),
        // A card that is linked to a question takes the skill of that question.
        cards: rows!.cards.map(({ skill: name, ...row }) => ({ ...row, skill_id: name || !row.ref ? skillId(name) : null })),
      }),
    onSuccess: async (made) => {
      toast.add({ title: `Added ${count(made.questions, "question")} and ${count(made.cards, "card")}`, type: "success" })
      onDone()
      await refresh()
    },
  })
  const problems = send.error instanceof ApiError ? (send.error.body.rows ?? []) : []

  return (
    <>
      <DialogHeader>
        <DialogTitle>Import questions and cards</DialogTitle>
        <DialogDescription>
          Use the same columns as the HR tools sheet: question id, question, option A to E, correct option, explanation. For cards: front, back,
          linked question. A column “stop at” is optional.
        </DialogDescription>
      </DialogHeader>
      {rows ? (
        <>
          <Preview rows={rows} problems={problems} />
          <SkillSelect id="import-skill" value={skill} onChange={setSkill} />
        </>
      ) : (
        <div className="flex flex-col gap-4">
          <label
            onDragOver={(event) => {
              event.preventDefault()
              setOver(true)
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(event) => {
              event.preventDefault()
              setOver(false)
              void open(event.dataTransfer.files[0])
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-7 text-center transition-colors has-focus-visible:border-ring",
              over ? "border-primary bg-accent" : "hover:border-ring"
            )}
          >
            <FileSpreadsheetIcon className="size-8 text-primary" />
            <span className="font-bold">Drop an Excel or CSV file here, or choose one</span>
            <input type="file" accept=".xlsx,.csv,.tsv" className="sr-only" onChange={(event) => void open(event.target.files?.[0])} />
          </label>
          <Field>
            <FieldLabel htmlFor="import-text">Or copy the cells in Google Sheets and paste them here</FieldLabel>
            <Textarea
              id="import-text"
              rows={3}
              className="max-h-40 font-mono text-xs"
              onChange={(event) => event.target.value.includes("\n") && show([readText(event.target.value)])}
            />
          </Field>
          <ButtonAnchor href="/example-sheet.csv" download variant="outline" className="w-fit">
            <DownloadIcon data-icon="inline-start" /> Download an example sheet
          </ButtonAnchor>
        </div>
      )}
      {message && <FieldError>{message}</FieldError>}
      {send.error && <FieldError>{send.error.message}</FieldError>}
      {rows && (
        <DialogFooter>
          <Button variant="outline" size="lg" onClick={() => setRows(null)}>
            Choose another file
          </Button>
          <Button size="lg" disabled={send.isPending} onClick={() => send.mutate()}>
            {send.isPending && <Spinner data-icon="inline-start" />}
            Import{" "}
            {[rows.questions.length && count(rows.questions.length, "question"), rows.cards.length && count(rows.cards.length, "card")]
              .filter(Boolean)
              .join(" and ")}
          </Button>
        </DialogFooter>
      )}
    </>
  )
}
