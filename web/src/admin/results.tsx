import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { PlusIcon } from "lucide-react"
import { useState } from "react"

import { useSave } from "@/admin/parts"
import { FunctionMark } from "@/components/function-mark"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { resultsQuery } from "@/lib/api"
import { percent } from "@/lib/format"
import { useMe } from "@/lib/me"

type Kind = "plan" | "actual"

/** Done against plan, for each function and stage. This is how the site knows that a problem is not about training. */
export function Results() {
  const me = useMe()
  const { data } = useSuspenseQuery(resultsQuery)
  const [month, setMonth] = useState(data.month.slice(0, 7))
  const [edits, setEdits] = useState<{ [cell: string]: number }>({})
  const [all, setAll] = useState(false)
  const save = useSave({ done: "Results saved", onDone: () => setEdits({}) })
  const at = (fn: string, stage: string, kind: Kind) =>
    edits[`${fn}/${stage}/${kind}`] ?? data.rows.find((row) => row.function_id === fn && row.stage_id === stage)?.[kind] ?? 0
  const rows = me.functions.flatMap((f) =>
    me.stages.map((stage) => ({ function_id: f.id, stage_id: stage.id, plan: at(f.id, stage.id, "plan"), actual: at(f.id, stage.id, "actual") }))
  )
  const used = me.functions.filter((f) => data.rows.some((row) => row.function_id === f.id && (row.plan || row.actual)))
  const shown = all || used.length === 0 ? me.functions : used
  const field = (fn: string, stage: string, code: string, name: string, kind: Kind) => (
    <Input
      type="number"
      min={0}
      inputMode="numeric"
      placeholder="0"
      aria-label={`${code}, ${name}, ${kind === "plan" ? "plan" : "done"}`}
      className={cn(
        "h-9 w-12 [appearance:textfield] border-transparent bg-transparent px-1 tabular-nums placeholder:opacity-40 hover:border-input [&::-webkit-inner-spin-button]:appearance-none",
        kind === "plan" ? "text-muted-foreground" : "text-right font-bold"
      )}
      value={at(fn, stage, kind) || ""}
      onChange={(event) => setEdits({ ...edits, [`${fn}/${stage}/${kind}`]: Math.max(0, Math.round(Number(event.target.value))) })}
    />
  )
  return (
    <section className="flex flex-col gap-4 rounded-3xl bg-card p-5 shadow-sm ring-1 ring-foreground/6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl">Done / plan</h2>
        <Input type="month" aria-label="Month" className="h-11 w-44" value={month} onChange={(event) => setMonth(event.target.value)} />
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="sr-only">Function</TableHead>
            {me.stages.map((stage) => (
              <TableHead key={stage.id} title={stage.about} className="text-center font-bold">
                {stage.name}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((f) => (
            <TableRow key={f.id}>
              <TableCell>
                <FunctionMark id={f.id} className="text-base" />
              </TableCell>
              {me.stages.map((stage) => {
                const plan = at(f.id, stage.id, "plan")
                const share = plan > 0 ? at(f.id, stage.id, "actual") / plan : 0
                const isLow = plan > 0 && share < 0.7
                return (
                  <TableCell key={stage.id}>
                    <span className={cn("mx-auto flex w-fit flex-col rounded-xl px-1 pb-1.5", isLow && "bg-wait-soft")}>
                      <span className="flex items-center">
                        {field(f.id, stage.id, f.code, stage.name, "actual")}/{field(f.id, stage.id, f.code, stage.name, "plan")}
                      </span>
                      <span className="mx-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                        <span
                          className={cn("block h-full rounded-full", isLow ? "bg-wait-line" : "bg-primary")}
                          style={{ width: `${Math.min(100, percent(share))}%` }}
                        />
                      </span>
                    </span>
                  </TableCell>
                )
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="flex flex-wrap gap-2">
        <Button
          size="xl"
          disabled={save.isPending || !month}
          onClick={() =>
            save.mutate({ path: "/results", method: "PUT", body: { month: `${month}-01`, rows: rows.filter((row) => row.plan || row.actual) } })
          }
        >
          {save.isPending && <Spinner data-icon="inline-start" />}Save the results
        </Button>
        {shown.length < me.functions.length && (
          <Button size="xl" variant="ghost" onClick={() => setAll(true)}>
            <PlusIcon data-icon="inline-start" /> Other functions
          </Button>
        )}
      </div>
    </section>
  )
}
